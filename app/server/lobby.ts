/**
 * A tiny public-room directory. One LobbyDO instance ('global') holds the
 * summaries that public rooms register while they are alive. It stores no
 * game state and no secrets - just enough for the room browser.
 */
export interface RoomSummary {
  code: string;
  name: string;
  host: string;
  hostAvatar: string;
  language: 'en' | 'fr' | 'ar' | 'ary';
  players: number;
  maxPlayers: number;
  pointsGoal: number;
  roundSeconds: number;
  tags: string[];
  hasPassword: boolean;
  phase: string;
  updatedAt: number;
}

const MAX_ROOMS = 500;
export const ROOM_STALE_MS = 2 * 60 * 1000;
const LANGUAGES = new Set(['en', 'fr', 'ar', 'ary']);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

export function sanitizeSummary(input: unknown, now = Date.now()): RoomSummary | null {
  if (!input || typeof input !== 'object') return null;
  const raw = input as Record<string, unknown>;
  const code = clean(raw.code, 12).toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) return null;
  const name = clean(raw.name, 40) || `Room ${code}`;
  const language = typeof raw.language === 'string' && LANGUAGES.has(raw.language) ? (raw.language as RoomSummary['language']) : 'en';
  return {
    code,
    name,
    host: clean(raw.host, 24) || 'Host',
    hostAvatar: clean(raw.hostAvatar, 20) || 'fox',
    language,
    players: clamp(Number(raw.players) || 0, 0, 100),
    maxPlayers: clamp(Number(raw.maxPlayers) || 20, 2, 100),
    pointsGoal: clamp(Number(raw.pointsGoal) || 300, 0, 7000),
    roundSeconds: clamp(Number(raw.roundSeconds) || 80, 10, 300),
    tags: Array.isArray(raw.tags)
      ? raw.tags.filter((tag): tag is string => typeof tag === 'string').map((tag) => tag.slice(0, 20)).slice(0, 6)
      : [],
    hasPassword: raw.hasPassword === true,
    phase: clean(raw.phase, 20) || 'lobby',
    updatedAt: now,
  };
}

export function liveRooms(rooms: Record<string, RoomSummary>, now = Date.now()): RoomSummary[] {
  return Object.values(rooms)
    .filter((room) => room.players > 0 && now - room.updatedAt < ROOM_STALE_MS)
    .sort((a, b) => b.players - a.players || a.code.localeCompare(b.code));
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export class LobbyDO {
  private ctx: DurableObjectState;
  // MD-18: register/unregister are serialized so concurrent rooms cannot
  // lose each other's directory updates (single-key read-modify-write).
  private queue: Promise<unknown> = Promise.resolve();

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  constructor(ctx: DurableObjectState) {
    this.ctx = ctx;
  }

  private async rooms(): Promise<Record<string, RoomSummary>> {
    return (await this.ctx.storage.get<Record<string, RoomSummary>>('rooms')) ?? {};
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    // Live room browser: every connected client gets the whole directory
    // pushed whenever a room registers, changes or disappears.
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      const rooms = await this.rooms();
      server.send(JSON.stringify({ t: 'rooms', rooms: liveRooms(rooms) }));
      return new Response(null, { status: 101, webSocket: client });
    }

    if (request.method === 'GET' && url.pathname === '/rooms') {
      return json({ rooms: liveRooms(await this.rooms()) });
    }

    if (request.method === 'POST' && (url.pathname === '/register' || url.pathname === '/unregister')) {
      return this.enqueue(() => this.mutate(request, url));
    }

    return json({ error: 'not_found' }, 404);
  }

  private async mutate(request: Request, url: URL): Promise<Response> {
    const rooms = await this.rooms();

    if (request.method === 'POST' && url.pathname === '/register') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'bad_json' }, 400);
      }
      const summary = sanitizeSummary(body);
      if (!summary) return json({ error: 'bad_room' }, 400);
      if (!rooms[summary.code] && Object.keys(rooms).length >= MAX_ROOMS) {
        return json({ error: 'registry_full' }, 429);
      }
      rooms[summary.code] = summary;
      // One person, one listed room with the same name: a second room by the
      // same host with the same name replaces the older listing (the older
      // room stays joinable by code, it just leaves the directory).
      const hostKey = summary.host.trim().toLowerCase();
      const nameKey = summary.name.trim().toLowerCase();
      for (const [code, room] of Object.entries(rooms)) {
        if (code !== summary.code && room.host.trim().toLowerCase() === hostKey && room.name.trim().toLowerCase() === nameKey) {
          delete rooms[code];
        }
      }
      for (const [code, room] of Object.entries(rooms)) {
        if (Date.now() - room.updatedAt >= ROOM_STALE_MS * 5) delete rooms[code];
      }
      await this.ctx.storage.put('rooms', rooms);
      this.broadcast(rooms);
      return json({ ok: true });
    }

    if (request.method === 'POST' && url.pathname === '/unregister') {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'bad_json' }, 400);
      }
      const code = clean((body as { code?: unknown })?.code, 12).toUpperCase();
      if (rooms[code]) {
        delete rooms[code];
        await this.ctx.storage.put('rooms', rooms);
        this.broadcast(rooms);
      }
      return json({ ok: true });
    }

    return json({ error: 'not_found' }, 404);
  }

  private broadcast(rooms: Record<string, RoomSummary>): void {
    const payload = JSON.stringify({ t: 'rooms', rooms: liveRooms(rooms) });
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(payload);
      } catch {
        /* a dead socket is cleaned up by the runtime */
      }
    }
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (message === 'ping') {
      try {
        ws.send(JSON.stringify({ t: 'pong' }));
      } catch {
        /* ignore */
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      /* already gone */
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try {
      ws.close();
    } catch {
      /* already gone */
    }
  }
}
