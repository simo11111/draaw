import type { RoomSettings, ServerMessage, StrokeEvent } from '../game/types';

export type ConnStatus = 'connecting' | 'open' | 'reconnecting' | 'closed' | 'error';

/** MD-12: exponential backoff with jitter, capped. Attempt starts at 1. */
export function reconnectDelay(attempt: number, rand: () => number = Math.random): number {
  const base = Math.min(15_000, 500 * 2 ** Math.min(Math.max(attempt, 1), 5));
  return Math.round(base * (0.5 + rand() / 2));
}

export interface QueuedMessage {
  text: string;
  at: number;
  /** chat/guess/reaction are expendable; stroke starts are protected. */
  kind: 'expendable' | 'stroke-start' | 'other';
}

export const QUEUE_CAP = 60;
export const QUEUE_TTL_MS = 10_000;

/**
 * MD-12: bounded, expiring outbound queue. Stale actions (>10s) are dropped
 * instead of replaying into a later turn; at the cap, expendable messages
 * go first and a stroke `start` is only dropped when nothing else can be.
 */
export function enqueueQueued(queue: QueuedMessage[], item: QueuedMessage): QueuedMessage[] {
  const fresh = queue.filter((entry) => item.at - entry.at <= QUEUE_TTL_MS);
  fresh.push(item);
  while (fresh.length > QUEUE_CAP) {
    let index = fresh.findIndex((entry) => entry.kind === 'expendable');
    if (index === -1) index = fresh.findIndex((entry) => entry.kind !== 'stroke-start');
    if (index === -1) index = 0;
    fresh.splice(index, 1);
  }
  return fresh;
}

export function freshQueued(queue: QueuedMessage[], now: number): QueuedMessage[] {
  return queue.filter((entry) => now - entry.at <= QUEUE_TTL_MS);
}

interface JoinInfo {
  code: string;
  playerId: string;
  name: string;
  avatar: string;
  avatarUrl?: string;
  avatarConfig?: { color: string; eyes: string; mouth: string; accessory: string };
  password?: string;
  intent?: 'create' | 'join';
  settings?: Partial<RoomSettings>;
  reconnectToken?: string;
  /** A Supabase access token, or a provider returning the current one. */
  accessToken?: string | (() => string | undefined | Promise<string | undefined>);
  /** Persistent guest credential proving ownership of a guest profile. */
  guestToken?: string | (() => string | undefined);
}

interface Handlers {
  onMessage: (message: ServerMessage) => void;
  onStatus: (status: ConnStatus) => void;
  onToken: (token: string, playerId: string) => void;
  onPlayerId?: (playerId: string) => void;
  /** Fired for server refusals such as a wrong room password or a full room. */
  onJoinError?: (code: string, message: string) => void;
}

/**
 * A small reconnecting WebSocket client for the authoritative room server.
 * Every outgoing message carries a unique id so the server can drop duplicates.
 */
export class RoomSocket {
  private ws: WebSocket | null = null;
  private url: string;
  private join: JoinInfo;
  private handlers: Handlers;
  private attempts = 0;
  private closedByUser = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private joined = false;
  private queue: QueuedMessage[] = [];
  private socketGen = 0;
  private msgSeq = 0;
  private token?: string;
  private lastPong = Date.now();

  constructor(url: string, join: JoinInfo, handlers: Handlers) {
    this.url = url;
    this.join = join;
    this.handlers = handlers;
    this.token = join.reconnectToken;
  }

  connect(): void {
    if (this.ws) return;
    this.handlers.onStatus(this.attempts ? 'reconnecting' : 'connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.handlers.onStatus('error');
      return;
    }
    this.ws = ws;
    const gen = ++this.socketGen;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      // MD-12: attempts reset on `welcome` (join success), not on open —
      // a server that accepts then rejects must still back off.
      this.joined = false;
      this.lastPong = Date.now();
      void this.sendJoin(gen, ws);
      this.startPing();
    };
    ws.onmessage = (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      if (!message || typeof message.t !== 'string') return;
      if (message.t === 'welcome') {
        this.attempts = 0;
        this.joined = true;
        this.token = message.reconnectToken;
        this.handlers.onPlayerId?.(message.playerId);
        this.handlers.onToken(message.reconnectToken, message.playerId);
        this.handlers.onStatus('open');
        this.flush();
      }
      if (message.t === 'error') {
        this.handlers.onJoinError?.(message.code, message.message);
        // A kicked player must not be reconnected silently.
        if (message.code === 'kicked') {
          this.closedByUser = true;
          this.ws?.close(4003, 'kicked');
        }
        if (message.code === 'room_not_found') {
          this.closedByUser = true;
          this.ws?.close(4004, 'room_not_found');
        }
      }
      if (message.t === 'pong') this.lastPong = Date.now();
      this.handlers.onMessage(message);
    };
    ws.onclose = (event) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.joined = false;
      this.stopPing();
      if (event.code === 4003) this.handlers.onJoinError?.('kicked', 'You were removed from this room.');
      if (this.closedByUser || event.code === 4003) {
        this.handlers.onStatus('closed');
        return;
      }
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      this.handlers.onStatus('error');
    };
  }

  private async sendJoin(gen = this.socketGen, socket: WebSocket | null = this.ws): Promise<void> {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    let accessToken: string | undefined;
    try {
      const provider = this.join.accessToken;
      if (typeof provider === 'function') {
        // Loading the session can stall (cross-tab token locks, a refresh in
        // flight). The join must go out immediately regardless — messages
        // sent in the meantime sit in the client queue until 'welcome', so a
        // hung token fetch used to swallow lobby chat until a refresh.
        accessToken = await Promise.race([
          Promise.resolve(provider()),
          new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), 2000)),
        ]);
      } else {
        accessToken = provider;
      }
    } catch {
      accessToken = undefined;
    }
    // MD-12: the token fetch is async — only send on the same socket
    // generation that started this join, never a replacement socket.
    if (gen !== this.socketGen || this.ws !== socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(
      JSON.stringify({
        t: 'join',
        msgId: this.msgId(),
        code: this.join.code,
        playerId: this.join.playerId,
        name: this.join.name,
        avatar: this.join.avatar,
        avatarUrl: this.join.avatarUrl,
        avatarConfig: this.join.avatarConfig,
        password: this.join.password,
        intent: this.join.intent,
        settings: this.join.settings,
        reconnectToken: this.token,
        accessToken,
        // Only guests send the guest credential; a signed-in join is proven
        // by its JWT and must not also claim a guest profile.
        guestToken: accessToken
          ? undefined
          : typeof this.join.guestToken === 'function'
            ? this.join.guestToken()
            : this.join.guestToken,
      }),
    );
  }

  private scheduleReconnect(): void {
    if (this.closedByUser) return;
    this.attempts++;
    this.handlers.onStatus('reconnecting');
    const delay = reconnectDelay(this.attempts);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      if (Date.now() - this.lastPong > 90_000) {
        this.ws?.close();
        return;
      }
      this.raw({ t: 'ping', ts: Date.now() });
    }, 20_000);
    // Mobile browsers throttle/suspend timers in background tabs: on return
    // the pong clock looks ancient and the socket used to close itself.
    // Viewing the tab again proves the player is back — reset the clock.
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        this.lastPong = Date.now();
        if (this.ws && this.ws.readyState === WebSocket.OPEN) this.raw({ t: 'ping', ts: Date.now() });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    this.pingVisibilityHandler = onVisible;
  }

  private pingVisibilityHandler: (() => void) | null = null;

  private stopPing(): void {
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
    if (this.pingVisibilityHandler) {
      document.removeEventListener('visibilitychange', this.pingVisibilityHandler);
      this.pingVisibilityHandler = null;
    }
  }

  private msgId(): string {
    return `${Date.now().toString(36)}-${++this.msgSeq}`;
  }

  private raw(payload: Record<string, unknown>): void {
    const text = JSON.stringify({ ...payload, msgId: payload.msgId ?? this.msgId() });
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.joined) {
      this.ws.send(text);
      return;
    }
    if (payload.t === 'ping') return; // pings are never queued
    const event = payload.event as { op?: string } | undefined;
    const kind: QueuedMessage['kind'] =
      payload.t === 'chat' || payload.t === 'guess' || payload.t === 'reaction'
        ? 'expendable'
        : payload.t === 'stroke' && event?.op === 'start'
          ? 'stroke-start'
          : 'other';
    this.queue = enqueueQueued(this.queue, { text, at: Date.now(), kind });
  }

  private flush(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const pending = freshQueued(this.queue, Date.now());
    this.queue = [];
    for (const entry of pending) this.ws.send(entry.text);
  }

  start(): void { this.raw({ t: 'start' }); }
  again(): void { this.raw({ t: 'again' }); }
  choose(word: string): void { this.raw({ t: 'choose', word }); }
  skip(): void { this.raw({ t: 'skip' }); }
  sendStroke(event: StrokeEvent): void { this.raw({ t: 'stroke', event }); }
  guess(text: string): void { this.raw({ t: 'guess', text }); }
  chat(text: string): void { this.raw({ t: 'chat', text }); }
  reaction(emoji: string): void { this.raw({ t: 'reaction', emoji }); }
  kick(playerId: string): void { this.raw({ t: 'kick', playerId }); }
  unkick(playerId: string): void { this.raw({ t: 'unkick', playerId }); }
  updateSettings(settings: Partial<RoomSettings>): void { this.raw({ t: 'settings', settings }); }
  /** Retries the join handshake, for example with the password the player just typed. */
  retryJoin(password?: string): void {
    if (password !== undefined) this.join = { ...this.join, password };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      void this.sendJoin();
      return;
    }
    // MD-12: retrying on a dead socket must actually reconnect.
    this.closedByUser = false;
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.ws = null;
    this.connect();
  }
  leave(): void {
    this.raw({ t: 'leave' });
    this.close();
  }

  close(): void {
    this.closedByUser = true;
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.stopPing();
    this.queue = [];
    this.ws?.close(1000, 'left');
    this.ws = null;
    this.handlers.onStatus('closed');
  }
}
