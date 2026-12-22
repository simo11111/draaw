import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startRoomServer, type RoomServer } from './dev-server';
import type { ServerMessage } from '../src/game/types';

class TestClient {
  ws: WebSocket;
  private messages: ServerMessage[] = [];
  private waiters: { pred: (message: ServerMessage) => boolean; resolve: (message: ServerMessage) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }[] = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (data) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(data.toString()) as ServerMessage;
      } catch {
        return;
      }
      const index = this.waiters.findIndex((waiter) => waiter.pred(message));
      if (index >= 0) {
        const [waiter] = this.waiters.splice(index, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message);
      } else {
        this.messages.push(message);
      }
    });
  }

  static async connect(port: number, code = 'TEST01'): Promise<TestClient> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/room/${code}`);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    return new TestClient(ws);
  }

  send(payload: Record<string, unknown>): void {
    this.ws.send(JSON.stringify({ msgId: crypto.randomUUID(), ...payload }));
  }

  waitFor(pred: (message: ServerMessage) => boolean, timeout = 5000): Promise<ServerMessage> {
    const existing = this.messages.findIndex(pred);
    if (existing >= 0) {
      const [message] = this.messages.splice(existing, 1);
      return Promise.resolve(message);
    }
    return new Promise<ServerMessage>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((waiter) => waiter.timer !== timer);
        reject(new Error('Timed out waiting for a server message'));
      }, timeout);
      this.waiters.push({ pred, resolve, reject, timer });
    });
  }

  close(): void {
    this.ws.close();
  }
}

describe('multiplayer room over WebSockets', () => {
  let server: RoomServer;

  beforeAll(async () => {
    server = await startRoomServer(0);
  });

  afterAll(async () => {
    await server.close();
  });

  it('lets two independent clients join, draw, and score a correct guess', async () => {
    const a = await TestClient.connect(server.port);
    const b = await TestClient.connect(server.port);

    a.send({ t: 'join', code: 'TEST01', playerId: 'player_A', name: 'Alice', avatar: 'fox', settings: { name: 'Integration room', rounds: 2, roundSeconds: 60, language: 'en', maxPlayers: 8 } });
    const welcomeA = await a.waitFor((m) => m.t === 'welcome');
    expect(welcomeA.t).toBe('welcome');

    b.send({ t: 'join', code: 'TEST01', playerId: 'player_B', name: 'Bob', avatar: 'owl' });
    const welcomeB = await b.waitFor((m) => m.t === 'welcome');
    if (welcomeB.t !== 'welcome') throw new Error('expected welcome');
    expect(welcomeB.room.players.length).toBe(2);
    await a.waitFor((m) => m.t === 'state' && m.room.players.length === 2);

    a.send({ t: 'start' });
    const chooserA = await a.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing');
    const chooserB = await b.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing');
    if (chooserA.t !== 'state' || chooserB.t !== 'state') throw new Error('expected state');
    const drawerClient = chooserA.room.drawerId === 'player_A' ? a : b;
    const guesserClient = drawerClient === a ? b : a;
    const drawerState = drawerClient === a ? chooserA : chooserB;
    const word = drawerState.room.wordChoices?.[0];
    expect(word).toBeTruthy();

    drawerClient.send({ t: 'choose', word });
    const drawingState = await drawerClient.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing');
    if (drawingState.t !== 'state') throw new Error('expected state');
    expect(drawingState.room.word).toBe(word);
    await guesserClient.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing');

    drawerClient.send({ t: 'stroke', event: { op: 'start', stroke: { id: 'stroke_abcdef', playerId: 'ignored', tool: 'pen', color: '#E54858', width: 8, points: [0.2, 0.2] } } });
    const strokeStart = await guesserClient.waitFor((m) => m.t === 'stroke' && m.event.op === 'start');
    if (strokeStart.t !== 'stroke' || strokeStart.event.op !== 'start') throw new Error('expected stroke');
    expect(strokeStart.event.stroke.points).toEqual([0.2, 0.2]);

    drawerClient.send({ t: 'stroke', event: { op: 'points', strokeId: 'stroke_abcdef', points: [0.3, 0.3, 0.45, 0.4] } });
    const strokePoints = await guesserClient.waitFor((m) => m.t === 'stroke' && m.event.op === 'points');
    if (strokePoints.t !== 'stroke' || strokePoints.event.op !== 'points') throw new Error('expected points');
    expect(strokePoints.event.points).toEqual([0.3, 0.3, 0.45, 0.4]);

    guesserClient.send({ t: 'guess', text: String(word) });
    const correct = await guesserClient.waitFor((m) => m.t === 'chat' && m.message.kind === 'correct');
    if (correct.t !== 'chat') throw new Error('expected chat');
    expect(correct.message.text).toContain('+');

    const roundEnd = await drawerClient.waitFor((m) => m.t === 'roundEnd');
    if (roundEnd.t !== 'roundEnd') throw new Error('expected round end');
    expect(roundEnd.result.word).toBe(word);
    expect(roundEnd.result.guesses.length).toBe(1);
    expect(roundEnd.result.drawerPoints).toBeGreaterThan(0);

    a.close();
    b.close();
  }, 15_000);

  it('keeps a password room closed to the wrong password', async () => {
    const host = await TestClient.connect(server.port, 'LOCKED');
    host.send({ t: 'join', code: 'LOCKED', playerId: 'player_host', name: 'Host', avatar: 'cat', settings: { name: 'Secret room', password: 'crimson42', maxPlayers: 8 } });
    await host.waitFor((m) => m.t === 'welcome');

    const intruder = await TestClient.connect(server.port, 'LOCKED');
    intruder.send({ t: 'join', code: 'LOCKED', playerId: 'player_x', name: 'Intruder', avatar: 'ghost', password: 'wrong' });
    const error = await intruder.waitFor((m) => m.t === 'error');
    if (error.t !== 'error') throw new Error('expected error');
    expect(error.code).toBe('bad_password');

    const friend = await TestClient.connect(server.port, 'LOCKED');
    friend.send({ t: 'join', code: 'LOCKED', playerId: 'player_y', name: 'Friend', avatar: 'owl', password: 'crimson42' });
    const welcome = await friend.waitFor((m) => m.t === 'welcome');
    if (welcome.t !== 'welcome') throw new Error('expected welcome');
    expect(welcome.room.players.length).toBe(2);

    host.close();
    intruder.close();
    friend.close();
  }, 15_000);
});
