import { RoomEngine, MAX_PLAYERS } from '../src/game/engine';
import type { ClientMessage, EngineEvent, PlayerState, RoomSettings, ServerMessage, StrokeEvent } from '../src/game/types';
import { verifySupabaseJwt, type AuthEnv } from './auth';
import { canTakeOverSeat, isClaimedProfileId, shouldRegisterInLobby, verifyGuestProfileId } from './identity';
import { fetchSystemSettings, type SystemSettings } from './systemSettings';
import { cleanText } from '../src/lib/text';

export interface Env extends AuthEnv {
  ROOMS: DurableObjectNamespace;
  LOBBY?: DurableObjectNamespace;
  SUPABASE_ANON_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ADMIN_TOKEN?: string;
  ENVIRONMENT?: string;
}

interface Attachment {
  playerId: string;
  name: string;
  token: string;
  joined: boolean;
  seen: string[];
  authId?: string;
}

const MAX_FRAME = 32_000;
const LANGUAGES = new Set(['en', 'fr', 'ar', 'ary']);
const CATEGORIES = new Set(['animals', 'food', 'objects', 'places', 'nature', 'actions', 'culture', 'sports', 'custom']);

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeSettings(input: unknown): Partial<RoomSettings> | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const raw = input as Record<string, unknown>;
  const out: Partial<RoomSettings> = {};
  if (typeof raw.name === 'string') out.name = cleanText(raw.name, 40).trim() || 'MIMO Room';
  if (typeof raw.roomTheme === 'string') out.roomTheme = cleanText(raw.roomTheme, 24).trim();
  if (typeof raw.isPublic === 'boolean') out.isPublic = raw.isPublic;
  if (typeof raw.maxPlayers === 'number') out.maxPlayers = clamp(Math.floor(raw.maxPlayers), 2, MAX_PLAYERS);
  if (typeof raw.roundSeconds === 'number') out.roundSeconds = clamp(Math.floor(raw.roundSeconds), 30, 180);
  if (typeof raw.pointsGoal === 'number') out.pointsGoal = clamp(Math.floor(raw.pointsGoal), 0, 7000);
  if (typeof raw.language === 'string' && LANGUAGES.has(raw.language)) out.language = raw.language as RoomSettings['language'];
  if (Array.isArray(raw.categories)) out.categories = raw.categories.filter((c): c is RoomSettings['categories'][number] => typeof c === 'string' && CATEGORIES.has(c));
  // An empty string clears the room lock; the engine turns '' into "no password".
  if (typeof raw.password === 'string') out.password = cleanText(raw.password, 40).trim();
  if (Array.isArray(raw.customWords)) out.customWords = raw.customWords.filter((w): w is string => typeof w === 'string').map((w) => cleanText(w, 30).trim()).filter(Boolean).slice(0, 100);
  if (Array.isArray(raw.guessPoints)) {
    const points = raw.guessPoints
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      .map((n) => clamp(Math.floor(n), 0, 5000))
      .slice(0, 8);
    if (points.length) out.guessPoints = points;
  }
  if (typeof raw.drawerPerGuess === 'number') out.drawerPerGuess = clamp(Math.floor(raw.drawerPerGuess), 0, 500);
  if (typeof raw.drawerAllBonus === 'number') out.drawerAllBonus = clamp(Math.floor(raw.drawerAllBonus), 0, 1000);
  if (typeof raw.choosingSeconds === 'number') out.choosingSeconds = clamp(Math.floor(raw.choosingSeconds), 3, 60);
  if (typeof raw.roundEndSeconds === 'number') out.roundEndSeconds = clamp(Math.floor(raw.roundEndSeconds), 1, 30);
  if (typeof raw.hostGraceSeconds === 'number') out.hostGraceSeconds = clamp(Math.floor(raw.hostGraceSeconds), 0, 300);
  if (typeof raw.chatEnabled === 'boolean') out.chatEnabled = raw.chatEnabled;
  return out;
}

function isStrokeEvent(input: unknown): input is StrokeEvent {
  if (!input || typeof input !== 'object') return false;
  const op = (input as { op?: unknown }).op;
  return op === 'start' || op === 'points' || op === 'end' || op === 'undo' || op === 'clear' || op === 'reset';
}

/**
 * One Durable Object per room code. It is the single authority for the game:
 * words, guesses, scores, turn rotation, drawing state and membership all live
 * here. Browsers only send intents and render the state they are given.
 */
export class RoomDO {
  private ctx: DurableObjectState;
  private env: Env;
  private engine: RoomEngine | null = null;
  private loaded = false;
  private tokens = new Map<string, string>();
  private identities = new Map<string, string>();
  private persistedMatches = new Set<string>();
  private matchStartedAt: number | null = null;
  private code = 'ROOM';
  private queue: Promise<void> = Promise.resolve();
  private loadPromise: Promise<RoomEngine | null> | null = null;
  private lastLobbySyncAt = 0;
  private rate = new Map<WebSocket, { at: number; kind: string }[]>();
  private persistDirty = false;
  private lastPersistAt = 0;

  /**
   * MD-08: every state-mutating entry point (message, close, alarm) runs
   * through this one queue, so a close/alarm can never race an in-flight
   * join. Internal helpers must call each other directly, never re-enqueue.
   */
  private enqueue(task: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(task).catch((error: unknown) => {
      console.error('room operation failed', error);
    });
    return this.queue;
  }

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  // -------------------------------------------------------------- transport

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    this.code = (url.pathname.split('/').filter(Boolean).pop() ?? 'ROOM').toUpperCase().slice(0, 12);

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }

    const engine = await this.loadEngine();
    if (!engine) {
      return json({ code: this.code, exists: false, players: 0 });
    }
    return json({
      code: this.code,
      exists: true,
      name: engine.settings.name,
      phase: engine.phase,
      players: engine.players.size,
      maxPlayers: engine.settings.maxPlayers,
      pointsGoal: engine.settings.pointsGoal,
      roundSeconds: engine.settings.roundSeconds,
      language: engine.settings.language,
      hasPassword: Boolean(engine.settings.password),
      isPublic: engine.settings.isPublic,
    });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    await this.enqueue(async () => {
      try {
        await this.process(ws, raw);
      } catch (error) {
        console.error('room message failed', error);
        this.send(ws, { t: 'error', code: 'server_error', message: 'Something went wrong. Try again.' });
      }
    });
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.enqueue(() => this.handleSocketClose(ws));
  }

  private async handleSocketClose(ws: WebSocket): Promise<void> {
    const att = this.attachment(ws);
    this.rate.delete(ws);
    if (att?.joined) {
      const engine = await this.loadEngine();
      // A reconnect from another tab closes this socket after the new one has
      // already joined. Only mark the player away when no other live socket
      // represents them, otherwise the fresh connection looks offline.
      const superseded = this.ctx
        .getWebSockets()
        .some((other) => other !== ws && this.attachment(other)?.playerId === att.playerId && this.attachment(other)?.joined);
      if (!superseded && engine && engine.players.get(att.playerId)?.connected) {
        engine.removePlayer(att.playerId);
        await this.persist();
        this.broadcastState();
      }
    }
    await this.afterSocketClosed();
  }

  /**
   * Runs whenever a socket goes away. The public directory entry is removed at
   * once. An empty room is deleted immediately; a room whose players just lost
   * their connection keeps their seats for a short grace period so a reload or
   * network blip can reconnect, then its storage is deleted too.
   */
  private async afterSocketClosed(): Promise<void> {
    if (this.ctx.getWebSockets().length > 0) {
      await this.syncLobby();
      // MD-07: wake at host-grace expiry even in the lobby.
      await this.scheduleAlarm();
      return;
    }
    await this.syncLobby(true);
    const engine = await this.loadEngine();
    if (!engine || engine.players.size === 0) {
      await this.teardown();
      return;
    }
    await this.ctx.storage.setAlarm(Date.now() + (await this.systemSettings()).emptyRoomGraceSeconds * 1000);
  }

  /** Removes the room from the directory and erases all of its storage. */
  private async teardown(): Promise<void> {
    await this.syncLobby(true);
    await this.ctx.storage.deleteAll();
    this.engine = null;
    this.loaded = true;
    this.loadPromise = null;
    this.tokens.clear();
    this.identities.clear();
    this.persistedMatches.clear();
    this.matchStartedAt = null;
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  private alarmTick = 0;

  async alarm(): Promise<void> {
    await this.enqueue(() => this.handleAlarm());
  }

  private async handleAlarm(): Promise<void> {
    const sockets = this.ctx.getWebSockets();
    if (sockets.length === 0) {
      // The reconnect grace period is over: nobody came back.
      await this.teardown();
      return;
    }
    const engine = await this.loadEngine();
    if (!engine) return;
    const phaseBefore = engine.phase;
    const hostBefore = engine.hostId;
    const events = engine.tick(Date.now());
    const gameEnded = events.some((event) => event.type === 'gameEnd');
    this.dispatch(events);
    // MD-07: tick() may migrate the host after grace expiry without events.
    if (engine.hostId !== hostBefore) {
      this.broadcastState();
      await this.persist();
      await this.syncLobby();
    }
    if (gameEnded) await this.persistMatch(engine);
    if (events.length && engine.phase !== phaseBefore) await this.syncLobby();
    // MD-18: heartbeat re-register so occupied public rooms never go stale
    // in the directory during long/idle phases (stale window is 2 minutes).
    const connected = [...engine.players.values()].filter((player) => player.connected).length;
    if (engine.settings.isPublic && connected > 0 && Date.now() - this.lastLobbySyncAt >= 45_000) {
      await this.syncLobby();
    }
    // Persisting the whole engine every second is the hot path: deadlines
    // are absolute, so a few seconds of lag is recovered by tick() on wake.
    // Persist on any event, otherwise every 5th tick.
    this.alarmTick += 1;
    if (events.length || this.persistDirty || this.alarmTick % 5 === 0) await this.persist();
    await this.scheduleAlarm();
  }

  // -------------------------------------------------------------- storage

  private loadEngine(): Promise<RoomEngine | null> {
    if (this.loaded) return Promise.resolve(this.engine);
    // MD-08: concurrent callers share one load; nobody sees a half-loaded
    // engine=null and mistakes it for "room does not exist".
    if (!this.loadPromise) {
      this.loadPromise = this.doLoadEngine().finally(() => {
        this.loaded = true;
      });
    }
    return this.loadPromise;
  }

  private async doLoadEngine(): Promise<RoomEngine | null> {
    const raw = await this.ctx.storage.get<string>('engine');
    if (raw) {
      try {
        this.engine = RoomEngine.deserialize(raw);
      } catch {
        this.engine = null;
      }
    }
    const tokens = await this.ctx.storage.get<Record<string, string>>('tokens');
    if (tokens) this.tokens = new Map(Object.entries(tokens));
    const identities = await this.ctx.storage.get<Record<string, string>>('identities');
    if (identities) this.identities = new Map(Object.entries(identities));
    const persisted = await this.ctx.storage.get<string[]>('persistedMatches');
    if (persisted) this.persistedMatches = new Set(persisted);
    const startedAt = await this.ctx.storage.get<number>('matchStartedAt');
    if (typeof startedAt === 'number') this.matchStartedAt = startedAt;
    return this.engine;
  }

  /** MD-17: coalesce high-frequency stroke/chat persistence; the 1s alarm
   * (and any structural event) flushes the dirty state. Deadlines are
   * absolute, so a couple of seconds of lag is recovered by tick() on wake. */
  private async persistSoon(): Promise<void> {
    if (Date.now() - this.lastPersistAt >= 2000) return this.persist();
    this.persistDirty = true;
  }

  private async persist(): Promise<void> {
    this.persistDirty = false;
    this.lastPersistAt = Date.now();
    if (this.engine) await this.ctx.storage.put('engine', this.engine.serialize());
    await this.ctx.storage.put('tokens', Object.fromEntries(this.tokens));
    await this.ctx.storage.put('identities', Object.fromEntries(this.identities));
    await this.ctx.storage.put('persistedMatches', [...this.persistedMatches]);
    await this.ctx.storage.put('matchStartedAt', this.matchStartedAt);
  }

  private sysCache: { at: number; settings: SystemSettings } | null = null;

  /** System settings cached for a minute (rate limits, grace, maintenance). */
  private async systemSettings(): Promise<SystemSettings> {
    if (this.sysCache && Date.now() - this.sysCache.at < 60_000) return this.sysCache.settings;
    const settings = await fetchSystemSettings(this.env);
    this.sysCache = { at: Date.now(), settings };
    return settings;
  }

  private async scheduleAlarm(): Promise<void> {
    const hasSockets = this.ctx.getWebSockets().length > 0;
    if (!hasSockets) {
      if (!this.engine || this.engine.players.size === 0) {
        await this.teardown();
      } else {
        await this.ctx.storage.setAlarm(Date.now() + (await this.systemSettings()).emptyRoomGraceSeconds * 1000);
      }
      return;
    }
    if (!this.engine) return;
    const now = Date.now();
    const wakes: number[] = [];
    const active = this.engine.phase === 'choosing' || this.engine.phase === 'drawing' || this.engine.phase === 'roundEnd';
    if (active) wakes.push(now + 1000);
    // MD-07: host grace expiry must wake the room in every phase (incl.
    // lobby), otherwise a disconnected host deadlocks the room.
    if (this.engine.formerHostId && this.engine.hostGraceUntil > now) {
      wakes.push(this.engine.hostGraceUntil + 50);
    }
    // MD-18: directory heartbeat while occupied and public.
    const connected = [...this.engine.players.values()].filter((player) => player.connected).length;
    if (this.engine.settings.isPublic && connected > 0) {
      wakes.push(this.lastLobbySyncAt ? Math.max(now + 1000, this.lastLobbySyncAt + 45_000) : now + 45_000);
    }
    if (wakes.length) await this.ctx.storage.setAlarm(Math.min(...wakes));
  }

  // -------------------------------------------------------------- helpers

  private attachment(ws: WebSocket): Attachment | null {
    try {
      return (ws.deserializeAttachment() as Attachment | null) ?? null;
    } catch {
      return null;
    }
  }

  private send(ws: WebSocket, message: ServerMessage): void {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      /* socket already closed */
    }
  }

  private broadcastState(): void {
    if (!this.engine) return;
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.attachment(ws);
      if (!att?.joined) continue;
      const room = this.engine.snapshot(att.playerId);
      // Strokes travel as separate, compact events; a fresh join gets them in `welcome`.
      this.send(ws, { t: 'state', room: { ...room, strokes: [] } });
    }
  }

  private broadcastStroke(event: StrokeEvent): void {
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.attachment(ws);
      if (att?.joined) this.send(ws, { t: 'stroke', event });
    }
  }

  private broadcastChat(message: ServerMessage & { t: 'chat' }): void {
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.attachment(ws);
      if (att?.joined) this.send(ws, message);
    }
  }

  private dispatch(events: EngineEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'stroke':
          this.broadcastStroke(event.event);
          break;
        case 'chat':
          this.broadcastChat({ t: 'chat', message: event.message });
          break;
        case 'roundEnd':
          for (const ws of this.ctx.getWebSockets()) {
            if (this.attachment(ws)?.joined) this.send(ws, { t: 'roundEnd', result: event.result });
          }
          break;
        case 'gameEnd':
          for (const ws of this.ctx.getWebSockets()) {
            if (this.attachment(ws)?.joined) this.send(ws, { t: 'gameEnd', winnerId: event.winnerId });
          }
          break;
        case 'state':
          this.broadcastState();
          break;
      }
    }
  }

  /**
   * Persists a finished match through the service-role-only SQL function
   * `apply_match_result`. The Durable Object is the authority for the final
   * scores, so the browser never submits results. The external id makes the
   * write idempotent even if a retry happens.
   */
  private async persistMatch(engine: RoomEngine): Promise<void> {
    const url = this.env.SUPABASE_URL?.replace(/\/+$/, '');
    const key = this.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return;
    const startedAt = this.matchStartedAt ?? Date.now();
    const externalId = `${this.code}:${startedAt}`;
    if (this.persistedMatches.has(externalId)) return;

    const participants = [...engine.players.values()]
      .map((player) => ({ player, userId: this.identities.get(player.id) }))
      .filter((entry): entry is { player: PlayerState; userId: string } => Boolean(entry.userId));
    if (!participants.length) {
      this.persistedMatches.add(externalId);
      await this.persist();
      return;
    }

    const ranked = [...participants].sort((a, b) => b.player.score - a.player.score);
    const payload = {
      p_external_id: externalId,
      p_room_code: this.code,
      p_host_id: this.identities.get(engine.hostId) ?? null,
      p_language: engine.settings.language,
      p_settings: {
        name: engine.settings.name,
        roundSeconds: engine.settings.roundSeconds,
        pointsGoal: engine.settings.pointsGoal,
        categories: engine.settings.categories,
        maxPlayers: engine.settings.maxPlayers,
      },
      p_total_rounds: engine.turnsPlayed,
      p_winner_id: ranked[0]?.userId ?? null,
      p_started_at: new Date(startedAt).toISOString(),
      p_finished_at: new Date().toISOString(),
      p_players: ranked.map((entry, index) => ({
        user_id: entry.userId,
        name: entry.player.name,
        score: entry.player.score,
        place: index + 1,
        correct_guesses: entry.player.correctGuesses,
        drawer_points: entry.player.drawerPoints,
      })),
    };

    try {
      const response = await fetch(`${url}/rest/v1/rpc/apply_match_result`, {
        method: 'POST',
        headers: {
          apikey: key,
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        console.error('match persistence failed', response.status, await response.text());
        return;
      }
      this.persistedMatches.add(externalId);
      await this.persist();
    } catch (error) {
      console.error('match persistence failed', error);
    }
  }

  private allowed(ws: WebSocket, kind: string, limit: number, windowMs: number): boolean {
    const now = Date.now();
    const entries = (this.rate.get(ws) ?? []).filter((entry) => now - entry.at < windowMs);
    const count = entries.filter((entry) => entry.kind === kind).length;
    if (count >= limit) {
      this.rate.set(ws, entries);
      return false;
    }
    entries.push({ at: now, kind });
    this.rate.set(ws, entries.slice(-200));
    return true;
  }

  // -------------------------------------------------------------- messages

  private async process(ws: WebSocket, raw: string): Promise<void> {
    if (raw.length > MAX_FRAME) {
      ws.close(1009, 'Message too large');
      return;
    }
    let message: ClientMessage;
    try {
      message = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(ws, { t: 'error', code: 'bad_json', message: 'Malformed message.' });
      return;
    }
    if (!message || typeof message !== 'object' || typeof message.t !== 'string') {
      this.send(ws, { t: 'error', code: 'bad_message', message: 'Malformed message.' });
      return;
    }
    const msgId = typeof message.msgId === 'string' ? message.msgId : '';
    if (msgId && !/^[a-zA-Z0-9-]{4,80}$/.test(msgId)) {
      this.send(ws, { t: 'error', code: 'bad_id', message: 'Malformed message id.' });
      return;
    }

    let att = this.attachment(ws);
    if (att && msgId) {
      if (att.seen.includes(msgId)) return; // duplicate delivery
      att = { ...att, seen: [...att.seen, msgId].slice(-80) };
      ws.serializeAttachment(att);
    }

    if (message.t === 'join') {
      await this.handleJoin(ws, message);
      return;
    }

    if (!att?.joined) {
      this.send(ws, { t: 'error', code: 'not_joined', message: 'Join a room first.' });
      return;
    }

    const engine = this.engine;
    if (!engine) return;

    if (message.t === 'ping') {
      // MD-09: ping is rate-limited too; excess pings are dropped silently.
      if (this.allowed(ws, 'ping', 30, 10_000)) {
        this.send(ws, { t: 'pong', ts: Number(message.ts) || Date.now() });
      }
      return;
    }

    const sys = await this.systemSettings();
    if (!this.allowed(ws, message.t === 'stroke' ? 'stroke' : 'chat', message.t === 'stroke' ? sys.strokeRatePer10s : sys.chatRatePer10s, 10_000)) {
      this.send(ws, { t: 'error', code: 'rate_limited', message: 'Slow down a little.' });
      return;
    }

    let events: EngineEvent[] = [];
    const phaseBefore = engine.phase;
    switch (message.t) {
      case 'start':
        events = engine.startGame(att.playerId);
        break;
      case 'again':
        events = engine.playAgain(att.playerId);
        break;
      case 'choose':
        events = engine.chooseWord(att.playerId, cleanText(message.word, 40));
        break;
      case 'skip':
        events = engine.skipTurn(att.playerId);
        break;
      case 'guess':
        events = engine.guess(att.playerId, cleanText(message.text, 120));
        break;
      case 'chat':
        events = engine.chat(att.playerId, cleanText(message.text, sys.maxChatLength));
        break;
      case 'reaction':
        events = engine.reaction(att.playerId, cleanText(message.emoji, 16));
        break;
      case 'kick':
        events = engine.kick(att.playerId, String(message.playerId ?? '').slice(0, 64));
        break;
      case 'unkick':
        events = engine.unkick(att.playerId, String(message.playerId ?? '').slice(0, 64));
        break;
      case 'settings': {
        if (att.playerId !== engine.hostId) {
          this.send(ws, { t: 'error', code: 'settings_rejected', message: 'Only the host can change room settings.' });
        } else if (engine.phase !== 'lobby' && engine.phase !== 'gameEnd') {
          this.send(ws, { t: 'error', code: 'settings_rejected', message: 'Settings can only change between rounds.' });
        } else {
          events = engine.setSettings(att.playerId, sanitizeSettings(message.settings) ?? {});
        }
        break;
      }
      case 'leave': {
        // Explicit Leave is permanent: delete the player now (not the
        // disconnect grace path) and drop their reconnect tokens so the
        // saved reconnect credential cannot resurrect a ghost entry.
        events = engine.leavePlayer(att.playerId);
        for (const [token, pid] of [...this.tokens.entries()]) {
          if (pid === att.playerId) this.tokens.delete(token);
        }
        ws.close(1000, 'left');
        break;
      }
      case 'stroke': {
        if (!isStrokeEvent(message.event)) break;
        const event = message.event;
        if (event.op === 'start') {
          const stroke = event.stroke;
          if (!stroke || typeof stroke.id !== 'string' || !Array.isArray(stroke.points) || stroke.points.length < 2) break;
          events = engine.beginStroke(att.playerId, {
            id: stroke.id,
            tool: stroke.tool === 'eraser' ? 'eraser' : stroke.tool === 'fill' ? 'fill' : 'pen',
            color: String(stroke.color ?? '#F8F2F3'),
            width: Number(stroke.width) || (stroke.tool === 'fill' ? 0 : 6),
            point: [Number(stroke.points[0]) || 0, Number(stroke.points[1]) || 0],
          });
        } else if (event.op === 'points') {
          events = engine.addStrokePoints(att.playerId, String(event.strokeId ?? ''), Array.isArray(event.points) ? event.points.map(Number) : []);
        } else if (event.op === 'end') {
          events = engine.endStroke(att.playerId, String(event.strokeId ?? ''));
        } else if (event.op === 'undo') {
          events = engine.undoStroke(att.playerId);
        } else if (event.op === 'clear') {
          events = engine.clearCanvas(att.playerId);
        }
        break;
      }
      default:
        this.send(ws, { t: 'error', code: 'unknown_type', message: 'Unknown action.' });
        return;
    }

    this.dispatch(events);
    // A kicked player's live sockets are closed with an explicit reason; the
    // engine's kicked list keeps them out of future joins.
    if (message.t === 'kick') {
      const targetId = String(message.playerId ?? '');
      for (const socket of this.ctx.getWebSockets()) {
        if (this.attachment(socket)?.playerId === targetId) {
          try {
            socket.close(4003, 'kicked');
          } catch {
            /* already closed */
          }
        }
      }
    }
    if (events.length) {
      if (phaseBefore === 'lobby' && engine.phase !== 'lobby') this.matchStartedAt = Date.now();
      if (engine.phase === 'lobby' && phaseBefore !== 'lobby') this.matchStartedAt = null;
      if (events.some((event) => event.type === 'gameEnd')) await this.persistMatch(engine);
      if (message.t === 'stroke' || message.t === 'chat' || message.t === 'reaction') await this.persistSoon();
      else await this.persist();
      await this.scheduleAlarm();
      // The directory entry only changes when membership/phase changes.
      // Chat/guesses/reactions must not wait on a lobby round-trip — that
      // stall is what made lobby messages hang until someone refreshed.
      const syncTypes = new Set(['start', 'again', 'choose', 'skip', 'settings', 'kick', 'unkick', 'leave']);
      if (syncTypes.has(message.t)) void this.syncLobby();
    }
  }

  private async handleJoin(ws: WebSocket, message: Extract<ClientMessage, { t: 'join' }>): Promise<void> {
    const att = this.attachment(ws);
    if (att?.joined) {
      this.send(ws, { t: 'error', code: 'already_joined', message: 'You are already in this room.' });
      return;
    }
    const sys = await this.systemSettings();
    if (!this.allowed(ws, 'join', sys.joinRatePerMin, 60_000)) {
      this.send(ws, { t: 'error', code: 'rate_limited', message: 'Too many join attempts.' });
      return;
    }
    if (String(message.code ?? '').toUpperCase() !== this.code) {
      this.send(ws, { t: 'error', code: 'wrong_room', message: 'This room code does not match the connection.' });
      return;
    }
    const accessToken = typeof message.accessToken === 'string' ? message.accessToken.slice(0, 4096) : '';
    let authId: string | undefined;
    if (accessToken) {
      const auth = await verifySupabaseJwt(accessToken, this.env);
      if (!auth.ok) {
        this.send(ws, { t: 'error', code: auth.code, message: auth.message });
        return;
      }
      authId = auth.user.id;
    }
    let playerId = String(message.playerId ?? '').slice(0, 64);
    let verifiedGuestId: string | undefined;
    if (authId) {
      // Signed-in identity is assigned by the server, never chosen by the client.
      playerId = `u_${authId}`;
    } else if (typeof message.guestToken === 'string' && message.guestToken) {
      // MD-03: a guest profile identity is only honoured when the persistent
      // guest token resolves to it server-side. The claimed playerId is ignored.
      const resolved = await verifyGuestProfileId(this.env, message.guestToken.slice(0, 128));
      if (!resolved) {
        this.send(ws, { t: 'error', code: 'bad_identity', message: 'That guest credential is not recognized. Sign in or start a guest profile first.' });
        return;
      }
      verifiedGuestId = resolved;
      playerId = resolved;
    } else if (isClaimedProfileId(playerId)) {
      // Profile UUIDs are public identifiers (broadcast in snapshots), not
      // credentials. Without a JWT or guest token they claim nothing: no
      // seat, no VIP/admin attributes, no moderation-status inheritance.
      this.send(ws, { t: 'error', code: 'bad_identity', message: 'That player id belongs to a profile. Sign in or use your guest profile to claim it.' });
      return;
    }
    const name = cleanText(message.name, 24).trim();
    const avatar = String(message.avatar ?? 'fox').slice(0, 20);
    const avatarUrl = typeof message.avatarUrl === 'string' ? message.avatarUrl.slice(0, 500) : undefined;
    const rawCfg = (message as any).avatarConfig;
    const avatarConfig = rawCfg && typeof rawCfg === 'object'
      ? {
          color: String(rawCfg.color ?? '').slice(0, 20),
          eyes: String(rawCfg.eyes ?? '').slice(0, 30),
          mouth: String(rawCfg.mouth ?? '').slice(0, 30),
          accessory: String(rawCfg.accessory ?? '').slice(0, 30),
        }
      : undefined;
    if (!/^[a-zA-Z0-9_-]{3,64}$/.test(playerId) || name.length < 1) {
      this.send(ws, { t: 'error', code: 'bad_identity', message: 'Choose a name and try again.' });
      return;
    }
    // Moderation enforcement: banned/suspended/deleted accounts cannot join rooms.
    let requesterIsAdmin = false;
    let requesterIsVip = false;
    let requesterVipBanner = 'royal';
    let requesterVipFrame = 'ring';
    let requesterVipEntrySound = 'chime';
    let requesterRoomTheme = 'royal';
    // Privileged attributes (VIP/admin/cosmetics) and ban status are only
    // ever read for a verified identity, never for a claimed profile id.
    const statusId = authId ?? verifiedGuestId ?? null;
    if (statusId && this.env.SUPABASE_URL && this.env.SUPABASE_SERVICE_ROLE_KEY) {
      let lookupOk = false;
      try {
        const profBase = this.env.SUPABASE_URL.replace(/\/+$/, '');
        const profHeaders = {
          apikey: this.env.SUPABASE_SERVICE_ROLE_KEY,
          authorization: `Bearer ${this.env.SUPABASE_SERVICE_ROLE_KEY}`,
          accept: 'application/json',
        };
        let res = await fetch(
          `${profBase}/rest/v1/profiles?id=eq.${statusId}&select=status,role,is_vip,vip_until,vip_banner,vip_frame,vip_room_theme,vip_entry_sound&limit=1`,
          { headers: profHeaders, signal: AbortSignal.timeout(4000) },
        );
        if (!res.ok) {
          // Migration 0024 not applied yet: retry without the new column so
          // moderation/VIP lookup keeps working.
          res = await fetch(
            `${profBase}/rest/v1/profiles?id=eq.${statusId}&select=status,role,is_vip,vip_until,vip_banner,vip_frame,vip_room_theme&limit=1`,
            { headers: profHeaders, signal: AbortSignal.timeout(4000) },
          );
        }
        if (res.ok) {
          lookupOk = true;
          const rows = (await res.json()) as { status: string; role?: string; is_vip?: boolean; vip_until?: string | null; vip_banner?: string | null; vip_frame?: string | null; vip_room_theme?: string | null; vip_entry_sound?: string | null }[];
          const status = rows?.[0]?.status;
          requesterIsAdmin = rows?.[0]?.role === 'admin';
          requesterIsVip = Boolean(rows?.[0]?.is_vip && (!rows[0].vip_until || Date.parse(rows[0].vip_until) > Date.now()));
          requesterVipBanner = rows?.[0]?.vip_banner || 'royal';
          requesterVipFrame = rows?.[0]?.vip_frame || 'ring';
          requesterVipEntrySound = rows?.[0]?.vip_entry_sound || 'chime';
          requesterRoomTheme = rows?.[0]?.vip_room_theme || 'royal';
          if (status === 'banned' || status === 'suspended' || status === 'deleted') {
            this.send(ws, {
              t: 'error',
              code: 'account_blocked',
              message: status === 'suspended' ? 'This account is suspended by a moderator.' : 'This account has been banned by a moderator.',
            });
            try {
              ws.close(4003, 'account_blocked');
            } catch {
              /* already closed */
            }
            return;
          }
        }
      } catch {
        lookupOk = false;
      }
      if (!lookupOk) {
        // MD-20: moderation/VIP status is unknown while the service is
        // configured — fail closed with a retryable error instead of
        // admitting a possibly banned account.
        this.send(ws, { t: 'error', code: 'temporarily_unavailable', message: 'Account check is temporarily unavailable. Try again in a moment.' });
        return;
      }
    }
    if (sys.maintenanceMode && !requesterIsAdmin) {
      this.send(ws, { t: 'error', code: 'maintenance', message: sys.maintenanceText?.trim() || 'MIMO DRAW is under maintenance. Please come back soon.' });
      try {
        ws.close(4003, 'maintenance');
      } catch {
        /* already closed */
      }
      return;
    }

    await this.loadEngine();
    let engine = this.engine;
    if (!engine && (message as { intent?: string }).intent === 'join') {
      this.send(ws, { t: 'error', code: 'room_not_found', message: 'That room code does not exist. Check the code and try again.' });
      try {
        ws.close(4004, 'room_not_found');
      } catch {
        /* already closed */
      }
      return;
    }
    if (!engine) {
      const settings = sanitizeSettings(message.settings) ?? {};
      engine = new RoomEngine(this.code, {
        name: settings.name ?? `Room ${this.code}`,
        isPublic: settings.isPublic ?? true,
        maxPlayers: settings.maxPlayers ?? sys.defaultMaxPlayers,
        roundSeconds: settings.roundSeconds ?? sys.defaultRoundSeconds,
        pointsGoal: settings.pointsGoal ?? sys.defaultPointsGoal,
        language: settings.language ?? 'en',
        categories: settings.categories ?? [],
        password: settings.password,
        customWords: settings.customWords,
        guessPoints: settings.guessPoints ?? sys.guessPoints,
        drawerPerGuess: settings.drawerPerGuess ?? sys.drawerPerGuess,
        drawerAllBonus: settings.drawerAllBonus ?? sys.drawerAllBonus,
        choosingSeconds: sys.choosingSeconds,
        roundEndSeconds: sys.roundEndSeconds,
        hostGraceSeconds: sys.hostGraceSeconds,
        chatEnabled: sys.chatEnabled === false ? false : settings.chatEnabled,
        roomTheme:
          requesterIsVip && sys.vipEnabled && sys.vipRoomThemeEnabled && settings.roomTheme && sys.vipRoomThemesAllowed.includes(settings.roomTheme)
            ? settings.roomTheme
            : requesterIsVip && sys.vipEnabled && sys.vipRoomThemeEnabled && sys.vipRoomThemesAllowed.includes(requesterRoomTheme)
              ? requesterRoomTheme
              : 'crimson',
      });
      this.engine = engine;
    }

    // A player removed by the host cannot come back while the room lives.
    if (engine.isKicked(playerId)) {
      this.send(ws, { t: 'error', code: 'kicked', message: 'You were removed from this room.' });
      try {
        ws.close(4003, 'kicked');
      } catch {
        /* already closed */
      }
      return;
    }
    const existing = engine.players.get(playerId);
    const token = String(message.reconnectToken ?? '');
    const canReconnect = Boolean(existing && token && this.tokens.get(token) === playerId);
    const verifiedOwner = Boolean(authId || verifiedGuestId);
    if (!canTakeOverSeat({ existing: Boolean(existing), connected: Boolean(existing?.connected), canReconnect, verifiedOwner })) {
      this.send(ws, {
        t: 'error',
        code: existing?.connected ? 'already_connected' : 'identity_in_use',
        message: existing?.connected
          ? 'This player is already connected in another tab.'
          : 'That seat is reserved for its owner. Rejoin from the same browser or sign in.',
      });
      return;
    }
    if (engine.settings.password && engine.players.size > 0 && !canReconnect && !(verifiedOwner && existing) && message.password !== engine.settings.password) {
      this.send(ws, { t: 'error', code: 'bad_password', message: 'That room password is not right.' });
      return;
    }
    if (!existing && engine.players.size >= engine.settings.maxPlayers) {
      this.send(ws, { t: 'error', code: 'room_full', message: 'This room is full.' });
      return;
    }

    if (canReconnect) {
      for (const other of this.ctx.getWebSockets()) {
        if (other !== ws && this.attachment(other)?.playerId === playerId) {
          try { other.close(4001, 'reconnected elsewhere'); } catch { /* ignore */ }
        }
      }
      engine.addPlayer(playerId, name || existing?.name || 'Player', avatar, { isHost: existing?.isHost, avatarUrl, avatarConfig, isVip: requesterIsVip, isAdmin: requesterIsAdmin, vipBanner: requesterVipBanner, vipFrame: requesterVipFrame, vipEntrySound: requesterVipEntrySound });
    } else {
      engine.addPlayer(playerId, name, avatar, { isHost: engine.players.size === 0, avatarUrl, avatarConfig, isVip: requesterIsVip, isAdmin: requesterIsAdmin, vipBanner: requesterVipBanner, vipFrame: requesterVipFrame, vipEntrySound: requesterVipEntrySound });
    }

    const freshToken = crypto.randomUUID();
    this.tokens.set(freshToken, playerId);
    if (authId) this.identities.set(playerId, authId);
    const next: Attachment = { playerId, name, token: freshToken, joined: true, seen: [], authId };
    ws.serializeAttachment(next);
    const room = engine.snapshot(playerId);
    this.send(ws, { t: 'welcome', playerId, reconnectToken: freshToken, room, sync: true });
    this.broadcastState();
    await this.persist();
    await this.scheduleAlarm();
    void this.syncLobby();
  }

  /** Publishes a safe room summary to the public directory (never the password or game state). */
  private async syncLobby(remove = false): Promise<void> {
    const lobby = this.env.LOBBY;
    if (!lobby) return;
    try {
      const stub = lobby.get(lobby.idFromName('global'));
      if (remove) {
        await stub.fetch('https://lobby/unregister', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ code: this.code }),
          signal: AbortSignal.timeout(3000),
        });
        return;
      }
      const engine = this.engine;
      if (!engine) return;
      const connectedPlayers = [...engine.players.values()].filter((player) => player.connected).length;
      if (!shouldRegisterInLobby({ isPublic: engine.settings.isPublic, phase: engine.phase, connectedPlayers })) {
        // MD-01: private rooms never enter the public directory, and a room
        // switched public -> private (or finished/emptied) is unregistered.
        await this.syncLobby(true);
        return;
      }
      const host = engine.players.get(engine.hostId);
      this.lastLobbySyncAt = Date.now();
      await stub.fetch('https://lobby/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code: this.code,
          name: engine.settings.name,
          host: host?.name ?? 'Host',
          hostAvatar: host?.avatar ?? 'fox',
          language: engine.settings.language,
          players: connectedPlayers,
          maxPlayers: engine.settings.maxPlayers,
          pointsGoal: engine.settings.pointsGoal,
          roundSeconds: engine.settings.roundSeconds,
          tags: engine.settings.categories,
          hasPassword: Boolean(engine.settings.password),
          phase: engine.phase,
        }),
      });
    } catch (error) {
      console.error('lobby sync failed', error);
    }
  }
}
