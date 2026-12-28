import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startRoomServer, type RoomServer } from './dev-server';
import type { ServerMessage } from '../src/game/types';

class C {
  ws: WebSocket;
  messages: ServerMessage[] = [];
  waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void; timer: ReturnType<typeof setTimeout> }[] = [];
  constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (data) => {
      let msg: ServerMessage;
      try { msg = JSON.parse(data.toString()) as ServerMessage; } catch { return; }
      const i = this.waiters.findIndex((w) => w.pred(msg));
      if (i >= 0) { const [w] = this.waiters.splice(i, 1); clearTimeout(w.timer); w.resolve(msg); }
      else this.messages.push(msg);
    });
  }
  static async connect(port: number, code = 'CHAT01'): Promise<C> {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/room/${code}`);
    await new Promise<void>((res, rej) => { ws.once('open', () => res()); ws.once('error', rej); });
    return new C(ws);
  }
  send(payload: Record<string, unknown>): void {
    this.ws.send(JSON.stringify({ msgId: crypto.randomUUID(), ...payload }));
  }
  waitFor(pred: (m: ServerMessage) => boolean, timeout = 5000): Promise<ServerMessage> {
    const i = this.messages.findIndex(pred);
    if (i >= 0) return Promise.resolve(this.messages.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout waiting for message')), timeout);
      this.waiters.push({ pred, resolve, timer });
    });
  }
  close() { this.ws.close(); }
}

const isChatFrom = (text: string) => (m: ServerMessage) => m.t === 'chat' && (m as { message: { text: string } }).message.text === text;

describe('lobby chat repro', () => {
  let server: RoomServer;
  beforeAll(async () => { server = await startRoomServer(0); });
  afterAll(async () => { await server.close(); });

  it('delivers lobby chat between two clients', async () => {
    const a = await C.connect(server.port);
    const b = await C.connect(server.port);
    a.send({ t: 'join', code: 'CHAT01', playerId: 'player_A', name: 'Alice', avatar: 'fox', settings: { name: 'Chat room', language: 'en' } });
    await a.waitFor((m) => m.t === 'welcome');
    b.send({ t: 'join', code: 'CHAT01', playerId: 'player_B', name: 'Bob', avatar: 'owl' });
    await b.waitFor((m) => m.t === 'welcome');

    a.send({ t: 'chat', text: 'hello lobby' });
    const got = await b.waitFor(isChatFrom('hello lobby'));
    expect(got.t).toBe('chat');
    a.close(); b.close();
  });

  it('delivers chat sent immediately after join (before welcome)', async () => {
    const a = await C.connect(server.port, 'CHAT02');
    const b = await C.connect(server.port, 'CHAT02');
    b.send({ t: 'join', code: 'CHAT02', playerId: 'player_B', name: 'Bob', avatar: 'owl', settings: { name: 'Chat room 2', language: 'en' } });
    await b.waitFor((m) => m.t === 'welcome');
    a.send({ t: 'join', code: 'CHAT02', playerId: 'player_A', name: 'Alice', avatar: 'fox' });
    a.send({ t: 'chat', text: 'early bird' });
    const got = await b.waitFor(isChatFrom('early bird'));
    expect(got.t).toBe('chat');
    a.close(); b.close();
  });
});
