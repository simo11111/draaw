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

    a.send({ t: 'join', code: 'TEST01', playerId: 'player_A', name: 'Alice', avatar: 'fox', settings: { name: 'Integration room', pointsGoal: 300, roundSeconds: 60, language: 'en', maxPlayers: 8 } });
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
    expect(drawerState.room.wordChoices).toHaveLength(2);

    drawerClient.send({ t: 'choose', word });
    const drawingState = await drawerClient.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing');
    if (drawingState.t !== 'state') throw new Error('expected state');
    expect(drawingState.room.word).toBe(word);
    await guesserClient.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing');
    // Consume the empty reset sent when the word was chosen so later waits
    // cannot match it by accident.
    await guesserClient.waitFor((m) => m.t === 'stroke' && m.event.op === 'reset');

    drawerClient.send({ t: 'stroke', event: { op: 'start', stroke: { id: 'stroke_abcdef', playerId: 'ignored', tool: 'pen', color: '#E54858', width: 8, points: [0.2, 0.2] } } });
    const strokeStart = await guesserClient.waitFor((m) => m.t === 'stroke' && m.event.op === 'start');
    if (strokeStart.t !== 'stroke' || strokeStart.event.op !== 'start') throw new Error('expected stroke');
    expect(strokeStart.event.stroke.points).toEqual([0.2, 0.2]);

    drawerClient.send({ t: 'stroke', event: { op: 'points', strokeId: 'stroke_abcdef', points: [0.3, 0.3, 0.45, 0.4] } });
    const strokePoints = await guesserClient.waitFor((m) => m.t === 'stroke' && m.event.op === 'points');
    if (strokePoints.t !== 'stroke' || strokePoints.event.op !== 'points') throw new Error('expected points');
    expect(strokePoints.event.points).toEqual([0.3, 0.3, 0.45, 0.4]);

    drawerClient.send({ t: 'stroke', event: { op: 'start', stroke: { id: 'fill_abcdef', playerId: 'ignored', tool: 'fill', color: '#2B5FD9', width: 0, points: [0.5, 0.5] } } });
    const fillStart = await guesserClient.waitFor((m) => m.t === 'stroke' && m.event.op === 'start' && m.event.stroke.tool === 'fill');
    if (fillStart.t !== 'stroke' || fillStart.event.op !== 'start') throw new Error('expected fill');
    expect(fillStart.event.stroke.color).toBe('#2B5FD9');

    drawerClient.send({ t: 'stroke', event: { op: 'undo' } });
    // Match the undo reset (it still holds the pen stroke), not the earlier
    // empty reset sent when the word was chosen.
    const undone = await guesserClient.waitFor((m) => m.t === 'stroke' && m.event.op === 'reset' && m.event.strokes.some((stroke) => stroke.id === 'stroke_abcdef'));
    if (undone.t !== 'stroke' || undone.event.op !== 'reset') throw new Error('expected reset');
    expect(undone.event.strokes.some((stroke) => stroke.tool === 'fill')).toBe(false);
    expect(undone.event.strokes).toHaveLength(1);

    drawerClient.send({ t: 'stroke', event: { op: 'clear' } });
    const cleared = await guesserClient.waitFor((m) => m.t === 'stroke' && m.event.op === 'reset' && m.event.strokes.length === 0);
    if (cleared.t !== 'stroke' || cleared.event.op !== 'reset') throw new Error('expected clear reset');
    expect(cleared.event.strokes).toEqual([]);

    guesserClient.send({ t: 'guess', text: String(word) });
    const correct = await guesserClient.waitFor((m) => m.t === 'chat' && m.message.kind === 'correct');
    if (correct.t !== 'chat') throw new Error('expected chat');
    expect(correct.message.text).toContain('+');

    const roundEnd = await drawerClient.waitFor((m) => m.t === 'roundEnd');
    if (roundEnd.t !== 'roundEnd') throw new Error('expected round end');
    expect(roundEnd.result.word).toBe(word);
    expect(roundEnd.result.guesses.length).toBe(1);
    // Drawer: +15 per correct guesser +30 all-guessed bonus (1 guesser) = 45.
    expect(roundEnd.result.drawerPoints).toBe(45);

    a.close();
    b.close();
  }, 15_000);

  it('masks the secret word when the drawer chats it over the socket', async () => {
    const code = 'CHAT01';
    const a = await TestClient.connect(server.port, code);
    const b = await TestClient.connect(server.port, code);

    a.send({ t: 'join', code, playerId: 'player_A', name: 'Alice', avatar: 'fox', settings: { name: 'Chat guard', pointsGoal: 300, roundSeconds: 60, language: 'en', maxPlayers: 8 } });
    await a.waitFor((m) => m.t === 'welcome');
    b.send({ t: 'join', code, playerId: 'player_B', name: 'Bob', avatar: 'owl' });
    await b.waitFor((m) => m.t === 'welcome');

    a.send({ t: 'start' });
    const choosingA = await a.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing');
    const choosingB = await b.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing');
    if (choosingA.t !== 'state' || choosingB.t !== 'state') throw new Error('expected choosing state');
    const drawerIsA = choosingA.room.drawerId === 'player_A';
    const drawer = drawerIsA ? a : b;
    const watcher = drawerIsA ? b : a;
    const word = String((drawerIsA ? choosingA : choosingB).room.wordChoices?.[0] ?? '');
    expect(word.length).toBeGreaterThan(0);

    drawer.send({ t: 'choose', word });
    await drawer.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing');
    await watcher.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing');

    drawer.send({ t: 'chat', text: `the answer is ${word}` });
    const masked = await watcher.waitFor((m) => m.t === 'chat' && m.message.kind === 'chat');
    if (masked.t !== 'chat') throw new Error('expected chat');
    expect(masked.message.text.toLowerCase()).not.toContain(word.toLowerCase());
    expect(masked.message.text).toContain('•');

    a.close();
    b.close();
  }, 15_000);

  it('rotates turns and finishes a two-client match', async () => {
    const a = await TestClient.connect(server.port, 'FULL01');
    const b = await TestClient.connect(server.port, 'FULL01');

    a.send({ t: 'join', code: 'FULL01', playerId: 'player_A', name: 'Alice', avatar: 'fox', settings: { name: 'Full match', pointsGoal: 20, roundSeconds: 30, language: 'en', maxPlayers: 8 } });
    await a.waitFor((m) => m.t === 'welcome');
    b.send({ t: 'join', code: 'FULL01', playerId: 'player_B', name: 'Bob', avatar: 'owl' });
    await b.waitFor((m) => m.t === 'welcome');

    a.send({ t: 'start' });
    let choosingA = await a.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing', 8000);
    let choosingB = await b.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing', 8000);
    if (choosingA.t !== 'state' || choosingB.t !== 'state') throw new Error('expected choosing state');

    for (let turn = 0; turn < 6; turn++) {
      const drawerIsA = choosingA.room.drawerId === 'player_A';
      const drawer = drawerIsA ? a : b;
      const guesser = drawerIsA ? b : a;
      const drawerState = drawerIsA ? choosingA : choosingB;
      const word = drawerState.room.wordChoices?.[0];
      expect(word).toBeTruthy();

      drawer.send({ t: 'choose', word });
      await drawer.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing', 5000);
      await guesser.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing', 5000);

      guesser.send({ t: 'guess', text: String(word) });
      await drawer.waitFor((m) => m.t === 'roundEnd', 5000);
      await guesser.waitFor((m) => m.t === 'roundEnd', 5000);

      const nextA = await a.waitFor((m) => m.t === 'gameEnd' || (m.t === 'state' && m.room.phase === 'choosing'), 12_000);
      const nextB = await b.waitFor((m) => m.t === 'gameEnd' || (m.t === 'state' && m.room.phase === 'choosing'), 12_000);
      if (nextA.t === 'gameEnd' || nextB.t === 'gameEnd') break;
      if (nextA.t !== 'state' || nextB.t !== 'state') throw new Error('expected the next turn');
      choosingA = nextA;
      choosingB = nextB;
    }

    const final = await a.waitFor((m) => m.t === 'state' && m.room.phase === 'gameEnd', 8000);
    if (final.t !== 'state') throw new Error('expected the final state');
    expect(final.room.ranking.length).toBe(2);
    expect(final.room.ranking[0].score).toBeGreaterThan(0);

    a.close();
    b.close();
  }, 45_000);;

  it('restores the in-progress drawing when the drawer reconnects', async () => {
    const code = 'RECON1';
    const a = await TestClient.connect(server.port, code);
    const b = await TestClient.connect(server.port, code);

    a.send({ t: 'join', code, playerId: 'player_A', name: 'Alice', avatar: 'fox', settings: { name: 'Reconnect room', pointsGoal: 300, roundSeconds: 60, language: 'en', maxPlayers: 8 } });
    const welcomeA = await a.waitFor((m) => m.t === 'welcome');
    b.send({ t: 'join', code, playerId: 'player_B', name: 'Bob', avatar: 'owl' });
    const welcomeB = await b.waitFor((m) => m.t === 'welcome');

    a.send({ t: 'start' });
    const choosingA = await a.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing');
    const choosingB = await b.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing');
    if (choosingA.t !== 'state' || choosingB.t !== 'state') throw new Error('expected choosing state');
    const drawerIsA = choosingA.room.drawerId === 'player_A';
    const drawer = drawerIsA ? a : b;
    const drawerWelcome = drawerIsA ? welcomeA : welcomeB;
    if (drawerWelcome.t !== 'welcome') throw new Error('expected welcome');
    const word = (drawerIsA ? choosingA : choosingB).room.wordChoices?.[0];
    drawer.send({ t: 'choose', word });
    await drawer.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing');

    drawer.send({ t: 'stroke', event: { op: 'start', stroke: { id: 'stroke_recon1', playerId: 'ignored', tool: 'pen', color: '#E54858', width: 8, points: [0.2, 0.2] } } });
    drawer.send({ t: 'stroke', event: { op: 'points', strokeId: 'stroke_recon1', points: [0.3, 0.3, 0.4, 0.4] } });
    drawer.send({ t: 'stroke', event: { op: 'start', stroke: { id: 'fill_recon1', playerId: 'ignored', tool: 'fill', color: '#4FD1A1', width: 0, points: [0.6, 0.6] } } });
    const other = drawerIsA ? b : a;
    await other.waitFor((m) => m.t === 'stroke' && m.event.op === 'start' && m.event.stroke.tool === 'fill');

    drawer.close();
    const again = await TestClient.connect(server.port, code);
    again.send({ t: 'join', code, playerId: drawerIsA ? 'player_A' : 'player_B', name: 'Alice', avatar: 'fox', reconnectToken: drawerWelcome.reconnectToken });
    const welcomeAgain = await again.waitFor((m) => m.t === 'welcome');
    if (welcomeAgain.t !== 'welcome') throw new Error('expected welcome after reconnect');
    expect(welcomeAgain.room.strokes).toHaveLength(2);
    expect(welcomeAgain.room.strokes[0].id).toBe('stroke_recon1');
    expect(welcomeAgain.room.strokes[0].points).toEqual([0.2, 0.2, 0.3, 0.3, 0.4, 0.4]);
    expect(welcomeAgain.room.strokes[1]).toMatchObject({ id: 'fill_recon1', tool: 'fill', color: '#4FD1A1', points: [0.6, 0.6] });

    again.close();
    other.close();
  }, 20_000);

  it('deletes an empty room as soon as its last player leaves', async () => {
    const code = 'EMPTY1';
    const a = await TestClient.connect(server.port, code);
    a.send({ t: 'join', code, playerId: 'player_A', name: 'Alice', avatar: 'fox', settings: { name: 'Empty room', roundSeconds: 60, language: 'en', maxPlayers: 8 } });
    await a.waitFor((m) => m.t === 'welcome');
    expect(server.roomCodes()).toContain(code);

    a.send({ t: 'leave' });
    const deadline = Date.now() + 3000;
    while (server.roomCodes().includes(code) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(server.roomCodes()).not.toContain(code);
  }, 10_000);

  it('lets the drawer skip a turn for everyone', async () => {
    const code = 'SKIP01';
    const a = await TestClient.connect(server.port, code);
    const b = await TestClient.connect(server.port, code);
    a.send({ t: 'join', code, playerId: 'player_A', name: 'Alice', avatar: 'fox', settings: { name: 'Skip room', pointsGoal: 300, roundSeconds: 60, language: 'en', maxPlayers: 8 } });
    await a.waitFor((m) => m.t === 'welcome');
    b.send({ t: 'join', code, playerId: 'player_B', name: 'Bob', avatar: 'owl' });
    await b.waitFor((m) => m.t === 'welcome');

    a.send({ t: 'start' });
    const choosingA = await a.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing');
    const choosingB = await b.waitFor((m) => m.t === 'state' && m.room.phase === 'choosing');
    if (choosingA.t !== 'state' || choosingB.t !== 'state') throw new Error('expected choosing state');
    const drawerIsA = choosingA.room.drawerId === 'player_A';
    const drawer = drawerIsA ? a : b;
    const word = (drawerIsA ? choosingA : choosingB).room.wordChoices?.[0];
    drawer.send({ t: 'choose', word });
    await drawer.waitFor((m) => m.t === 'state' && m.room.phase === 'drawing');

    drawer.send({ t: 'skip' });
    const endedA = await a.waitFor((m) => m.t === 'roundEnd');
    const endedB = await b.waitFor((m) => m.t === 'roundEnd');
    if (endedA.t !== 'roundEnd' || endedB.t !== 'roundEnd') throw new Error('expected roundEnd');
    expect(endedA.result.reason).toBe('skipped');
    expect(endedB.result.reason).toBe('skipped');

    a.close();
    b.close();
  }, 15_000);

  it('removes a closed room from every lobby viewer immediately', async () => {
    interface LobbyFrame { t?: string; rooms?: { code: string }[] }
    const frames: LobbyFrame[] = [];
    const lobby = new WebSocket(`ws://127.0.0.1:${server.port}/lobby/ws`);
    lobby.on('message', (data) => {
      try {
        frames.push(JSON.parse(data.toString()) as LobbyFrame);
      } catch {
        /* ignore */
      }
    });
    await new Promise<void>((resolve, reject) => {
      lobby.once('open', () => resolve());
      lobby.once('error', reject);
    });

    const code = 'LOBBY1';
    const a = await TestClient.connect(server.port, code);
    a.send({ t: 'join', code, playerId: 'player_A', name: 'Alice', avatar: 'fox', settings: { name: 'Lobby room', maxPlayers: 8 } });
    await a.waitFor((m) => m.t === 'welcome');

    const waitForRoom = async (present: boolean) => {
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        const latest = frames[frames.length - 1];
        const has = Boolean(latest?.rooms?.some((room) => room.code === code));
        if (has === present) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error(`room never ${present ? 'appeared in' : 'disappeared from'} the lobby feed`);
    };

    await waitForRoom(true);
    a.send({ t: 'leave' });
    await waitForRoom(false);
    lobby.close();
  }, 10_000);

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

  it('keeps a kicked player out and lets the host allow them back', async () => {
    const code = 'KICK01';
    const host = await TestClient.connect(server.port, code);
    const guest = await TestClient.connect(server.port, code);
    host.send({ t: 'join', code, playerId: 'player_host', name: 'Host', avatar: 'cat', settings: { name: 'Kick room', maxPlayers: 8 } });
    await host.waitFor((m) => m.t === 'welcome');
    guest.send({ t: 'join', code, playerId: 'player_guest', name: 'Guest', avatar: 'owl' });
    const guestWelcome = await guest.waitFor((m) => m.t === 'welcome');
    if (guestWelcome.t !== 'welcome') throw new Error('expected welcome');

    const closed = new Promise<number>((resolve) => guest.ws.once('close', (closeCode) => resolve(closeCode)));
    host.send({ t: 'kick', playerId: 'player_guest' });
    expect(await closed).toBe(4003);

    const retry = await TestClient.connect(server.port, code);
    retry.send({ t: 'join', code, playerId: 'player_guest', name: 'Guest', avatar: 'owl', reconnectToken: guestWelcome.reconnectToken });
    const refused = await retry.waitFor((m) => m.t === 'error');
    if (refused.t !== 'error') throw new Error('expected error');
    expect(refused.code).toBe('kicked');
    expect(refused.message).toContain('removed');

    host.send({ t: 'unkick', playerId: 'player_guest' });
    const back = await TestClient.connect(server.port, code);
    back.send({ t: 'join', code, playerId: 'player_guest', name: 'Guest', avatar: 'owl' });
    const welcomeBack = await back.waitFor((m) => m.t === 'welcome');
    if (welcomeBack.t !== 'welcome') throw new Error('expected welcome after unkick');
    expect(welcomeBack.room.players.length).toBe(2);

    host.close();
    retry.close();
    back.close();
  }, 15_000);

  it('applies room settings changes for every client and the lobby card', async () => {
    interface LobbyFrame { rooms?: { code: string; pointsGoal: number; maxPlayers: number; language: string; hasPassword: boolean }[] }
    const frames: LobbyFrame[] = [];
    const lobby = new WebSocket(`ws://127.0.0.1:${server.port}/lobby/ws`);
    lobby.on('message', (data) => {
      try {
        frames.push(JSON.parse(data.toString()) as LobbyFrame);
      } catch {
        /* ignore */
      }
    });
    await new Promise<void>((resolve, reject) => {
      lobby.once('open', () => resolve());
      lobby.once('error', reject);
    });

    const code = 'SETT01';
    const host = await TestClient.connect(server.port, code);
    const guest = await TestClient.connect(server.port, code);
    host.send({ t: 'join', code, playerId: 'player_host', name: 'Host', avatar: 'cat', settings: { name: 'Settings room', pointsGoal: 300, roundSeconds: 80, language: 'en', maxPlayers: 8 } });
    await host.waitFor((m) => m.t === 'welcome');
    guest.send({ t: 'join', code, playerId: 'player_guest', name: 'Guest', avatar: 'owl' });
    await guest.waitFor((m) => m.t === 'welcome');

    host.send({ t: 'settings', settings: { pointsGoal: 500, roundSeconds: 45, maxPlayers: 6, language: 'fr', password: 'lock42' } });
    const hostState = await host.waitFor((m) => m.t === 'state' && m.room.settings.pointsGoal === 500);
    const guestState = await guest.waitFor((m) => m.t === 'state' && m.room.settings.pointsGoal === 500 && m.room.hasPassword);
    if (hostState.t !== 'state' || guestState.t !== 'state') throw new Error('expected state');
    expect(guestState.room.settings.roundSeconds).toBe(45);
    expect(guestState.room.settings.maxPlayers).toBe(6);
    expect(guestState.room.settings.language).toBe('fr');
    expect(JSON.stringify(guestState.room)).not.toContain('lock42');

    const waitForSummary = async (check: (room: NonNullable<LobbyFrame['rooms']>[number]) => boolean) => {
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        const found = frames[frames.length - 1]?.rooms?.find((room) => room.code === code);
        if (found && check(found)) return found;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error('the lobby card never showed the new settings');
    };
    const summary = await waitForSummary((room) => room.pointsGoal === 500 && room.maxPlayers === 6 && room.language === 'fr' && room.hasPassword);
    expect(summary.pointsGoal).toBe(500);

    // The new password is enforced, then cleared.
    const locked = await TestClient.connect(server.port, code);
    locked.send({ t: 'join', code, playerId: 'player_locked', name: 'Locked', avatar: 'ghost' });
    const refused = await locked.waitFor((m) => m.t === 'error');
    if (refused.t !== 'error') throw new Error('expected error');
    expect(refused.code).toBe('bad_password');

    host.send({ t: 'settings', settings: { password: '' } });
    await guest.waitFor((m) => m.t === 'state' && !m.room.hasPassword);
    const unlocked = await TestClient.connect(server.port, code);
    unlocked.send({ t: 'join', code, playerId: 'player_locked', name: 'Locked', avatar: 'ghost' });
    const welcome = await unlocked.waitFor((m) => m.t === 'welcome');
    if (welcome.t !== 'welcome') throw new Error('expected welcome once the password is cleared');

    host.close();
    guest.close();
    locked.close();
    unlocked.close();
    lobby.close();
  }, 20_000);
});
