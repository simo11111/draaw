/**
 * Local development room server.
 *
 * A lightweight stand-in for the production Cloudflare Durable Object so two
 * browsers (or two test clients) can play over a real WebSocket connection on
 * one machine. It uses exactly the same authoritative RoomEngine.
 *
 *   npm run server        # ws://localhost:8787/room/CODE
 */
import { pathToFileURL } from 'node:url';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, WebSocket } from 'ws';
import { RoomEngine, MAX_PLAYERS } from '../src/game/engine';
import type { ClientMessage, EngineEvent, RoomSettings, ServerMessage, StrokeEvent } from '../src/game/types';
import { cleanText } from '../src/lib/text';

interface Peer {
  ws: WebSocket;
  room: Room;
  playerId: string;
  name: string;
  token: string;
  seen: string[];
  events: number[];
}

interface Room {
  code: string;
  engine: RoomEngine;
  peers: Set<Peer>;
  tokens: Map<string, string>;
  timer: ReturnType<typeof setInterval> | null;
  cleanup: ReturnType<typeof setTimeout> | null;
  lastStrokeCount: number;
}

export interface RoomServer {
  port: number;
  /** Room codes currently held in memory (useful for lifecycle tests). */
  roomCodes: () => string[];
  close: () => Promise<void>;
}

const LANGUAGES = new Set(['en', 'fr', 'ar', 'ary']);
/** How long a disconnected player keeps their seat before an empty room is deleted. */
const RECONNECT_GRACE_MS = 20_000;

function sanitizeSettings(input: unknown): Partial<RoomSettings> | undefined {
  if (!input || typeof input !== 'object') return undefined;
  const raw = input as Record<string, unknown>;
  const out: Partial<RoomSettings> = {};
  if (typeof raw.name === 'string') out.name = cleanText(raw.name, 40).trim() || 'MIMO Room';
  if (typeof raw.isPublic === 'boolean') out.isPublic = raw.isPublic;
  if (typeof raw.maxPlayers === 'number') out.maxPlayers = Math.min(MAX_PLAYERS, Math.max(2, Math.floor(raw.maxPlayers)));
  if (typeof raw.roundSeconds === 'number') out.roundSeconds = Math.min(180, Math.max(30, Math.floor(raw.roundSeconds)));
  if (typeof raw.pointsGoal === 'number') out.pointsGoal = Math.min(5000, Math.max(0, Math.floor(raw.pointsGoal)));
  if (typeof raw.language === 'string' && LANGUAGES.has(raw.language)) out.language = raw.language as RoomSettings['language'];
  if (Array.isArray(raw.categories)) out.categories = raw.categories.filter((c): c is RoomSettings['categories'][number] => typeof c === 'string') as RoomSettings['categories'];
  // An empty string clears the room lock; the engine turns '' into "no password".
  if (typeof raw.password === 'string') out.password = cleanText(raw.password, 40).trim();
  if (Array.isArray(raw.customWords)) out.customWords = raw.customWords.filter((w): w is string => typeof w === 'string').slice(0, 100);
  if (Array.isArray(raw.guessPoints)) {
    const points = raw.guessPoints
      .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
      .map((n) => Math.min(5000, Math.max(0, Math.floor(n))))
      .slice(0, 8);
    if (points.length) out.guessPoints = points;
  }
  if (typeof raw.drawerPerGuess === 'number') out.drawerPerGuess = Math.min(500, Math.max(0, Math.floor(raw.drawerPerGuess)));
  if (typeof raw.drawerAllBonus === 'number') out.drawerAllBonus = Math.min(1000, Math.max(0, Math.floor(raw.drawerAllBonus)));
  if (typeof raw.choosingSeconds === 'number') out.choosingSeconds = Math.min(60, Math.max(3, Math.floor(raw.choosingSeconds)));
  if (typeof raw.roundEndSeconds === 'number') out.roundEndSeconds = Math.min(30, Math.max(1, Math.floor(raw.roundEndSeconds)));
  if (typeof raw.hostGraceSeconds === 'number') out.hostGraceSeconds = Math.min(300, Math.max(0, Math.floor(raw.hostGraceSeconds)));
  if (typeof raw.chatEnabled === 'boolean') out.chatEnabled = raw.chatEnabled;
  return out;
}

function send(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
}

export async function startRoomServer(port = 8787): Promise<RoomServer> {
  const wss = new WebSocketServer({ port });
  const rooms = new Map<string, Room>();
  const lobbyClients = new Set<WebSocket>();

  const roomSummaries = () =>
    [...rooms.values()]
      .filter((room) => room.engine && [...room.engine.players.values()].some((player) => player.connected))
      .map((room) => {
        const engine = room.engine;
        const host = engine.players.get(engine.hostId);
        return {
          code: room.code,
          name: engine.settings.name,
          host: host?.name ?? 'Host',
          hostAvatar: host?.avatar ?? 'fox',
          language: engine.settings.language,
          players: [...engine.players.values()].filter((player) => player.connected).length,
          maxPlayers: engine.settings.maxPlayers,
          pointsGoal: engine.settings.pointsGoal,
          roundSeconds: engine.settings.roundSeconds,
          tags: engine.settings.categories,
          hasPassword: Boolean(engine.settings.password),
          phase: engine.phase,
        };
      });

  /** Pushes the current directory to every lobby viewer (same shape as the Worker). */
  const broadcastLobby = () => {
    const payload = JSON.stringify({ t: 'rooms', rooms: roomSummaries() });
    for (const client of lobbyClients) {
      if (client.readyState === WebSocket.OPEN) client.send(payload);
    }
  };

  const broadcastState = (room: Room) => {
    for (const peer of room.peers) {
      const snapshot = room.engine.snapshot(peer.playerId);
      send(peer.ws, { t: 'state', room: { ...snapshot, strokes: [] } });
    }
  };

  const broadcast = (room: Room, message: ServerMessage) => {
    for (const peer of room.peers) send(peer.ws, message);
  };

  const dispatch = (room: Room, events: EngineEvent[]) => {
    for (const event of events) {
      if (event.type === 'stroke') broadcast(room, { t: 'stroke', event: event.event });
      else if (event.type === 'chat') broadcast(room, { t: 'chat', message: event.message });
      else if (event.type === 'state') broadcastState(room);
      else if (event.type === 'roundEnd') broadcast(room, { t: 'roundEnd', result: event.result });
      else if (event.type === 'gameEnd') broadcast(room, { t: 'gameEnd', winnerId: event.winnerId });
    }
  };

  const stopTimer = (room: Room) => {
    if (room.timer) clearInterval(room.timer);
    room.timer = null;
  };

  const ensureTimer = (room: Room) => {
    if (room.timer) return;
    room.timer = setInterval(() => {
      const events = room.engine.tick();
      dispatch(room, events);
      if (!room.engine.phase || room.engine.phase === 'lobby' || room.engine.phase === 'gameEnd') {
        // keep the timer for the next game, but it can idle
      }
    }, 1000);
  };

  wss.on('connection', (ws, request) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname === '/lobby/ws') {
      lobbyClients.add(ws);
      ws.send(JSON.stringify({ t: 'rooms', rooms: roomSummaries() }));
      ws.on('close', () => lobbyClients.delete(ws));
      ws.on('message', (data) => {
        if (data.toString() === 'ping' && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'pong' }));
      });
      return;
    }
    const match = url.pathname.match(/^\/room\/([A-Za-z0-9]{3,12})\/?$/);
    if (!match) {
      ws.close(1008, 'room code required');
      return;
    }
    const code = match[1].toUpperCase();
    let room = rooms.get(code);
    if (!room) {
      // the engine is created on the first join, when the host's settings arrive
      room = { code, engine: null as unknown as RoomEngine, peers: new Set(), tokens: new Map(), timer: null, cleanup: null, lastStrokeCount: 0 };
      rooms.set(code, room);
    }
    const peer: Peer = { ws, room, playerId: '', name: '', token: '', seen: [], events: [] };
    room.peers.add(peer);

    ws.on('message', (data) => {
      let message: ClientMessage;
      try {
        message = JSON.parse(data.toString()) as ClientMessage;
      } catch {
        send(ws, { t: 'error', code: 'bad_json', message: 'Malformed message.' });
        return;
      }
      if (!message || typeof message.t !== 'string') return;
      const msgId = typeof message.msgId === 'string' ? message.msgId : '';
      if (msgId && peer.seen.includes(msgId)) return;
      if (msgId) peer.seen = [...peer.seen, msgId].slice(-80);

      if (message.t === 'join') {
        if (peer.playerId) {
          send(ws, { t: 'error', code: 'already_joined', message: 'Already joined.' });
          return;
        }
        if (!room.engine && (message as { intent?: string }).intent === 'join') {
          send(ws, { t: 'error', code: 'room_not_found', message: 'That room code does not exist. Check the code and try again.' });
          ws.close(4004, 'room_not_found');
          return;
        }
        if (!room.engine) {
          const settings = sanitizeSettings(message.settings) ?? {};
          room.engine = new RoomEngine(code, {
            name: settings.name ?? `Room ${code}`,
            isPublic: settings.isPublic ?? true,
            maxPlayers: settings.maxPlayers ?? 20,
            roundSeconds: settings.roundSeconds ?? 80,
            pointsGoal: settings.pointsGoal ?? 300,
            language: settings.language ?? 'en',
            categories: settings.categories ?? [],
            password: settings.password,
            customWords: settings.customWords,
          });
        }
        const engine = room.engine;
        const playerId = String(message.playerId ?? '').slice(0, 64);
        const name = cleanText(message.name, 24).trim();
        const avatar = String(message.avatar ?? 'fox').slice(0, 20);
        if (!playerId || !name) {
          send(ws, { t: 'error', code: 'bad_identity', message: 'Choose a name first.' });
          return;
        }
        // A player removed by the host cannot come back while the room lives.
        if (engine.isKicked(playerId)) {
          send(ws, { t: 'error', code: 'kicked', message: 'You were removed from this room.' });
          ws.close(4003, 'kicked');
          return;
        }
        const existing = engine.players.get(playerId);
        const token = String(message.reconnectToken ?? '');
        const canReconnect = Boolean(existing && token && room.tokens.get(token) === playerId);
        if (existing?.connected && !canReconnect) {
          send(ws, { t: 'error', code: 'already_connected', message: 'This player is already connected.' });
          return;
        }
        if (engine.players.size > 0 && engine.settings.password && !canReconnect && message.password !== engine.settings.password) {
          send(ws, { t: 'error', code: 'bad_password', message: 'Wrong room password.' });
          return;
        }
        if (!existing && engine.players.size >= engine.settings.maxPlayers) {
          send(ws, { t: 'error', code: 'room_full', message: 'Room is full.' });
          return;
        }
        if (room.cleanup) {
          clearTimeout(room.cleanup);
          room.cleanup = null;
        }
        engine.addPlayer(playerId, name, avatar, { isHost: engine.players.size === 0, isVip: (message as { isVip?: boolean }).isVip === true, vipBanner: (message as { vipBanner?: string }).vipBanner });
        const newToken = crypto.randomUUID();
        room.tokens.set(newToken, playerId);
        peer.playerId = playerId;
        peer.name = name;
        peer.token = newToken;
        send(ws, { t: 'welcome', playerId, reconnectToken: newToken, room: engine.snapshot(playerId), sync: true });
        broadcastState(room);
        ensureTimer(room);
        broadcastLobby();
        return;
      }

      if (!peer.playerId || !room.engine) return;
      const engine = room.engine;
      const now = Date.now();
      peer.events = peer.events.filter((time) => now - time < 10_000);
      if (peer.events.length > 300) {
        send(ws, { t: 'error', code: 'rate_limited', message: 'Slow down.' });
        return;
      }
      peer.events.push(now);

      let events: EngineEvent[] = [];
      switch (message.t) {
        case 'start': events = engine.startGame(peer.playerId); break;
        case 'again': events = engine.playAgain(peer.playerId); break;
        case 'choose': events = engine.chooseWord(peer.playerId, String(message.word ?? '')); break;
        case 'skip': events = engine.skipTurn(peer.playerId); break;
        case 'guess': events = engine.guess(peer.playerId, String(message.text ?? '')); break;
        case 'chat': events = engine.chat(peer.playerId, String(message.text ?? '')); break;
        case 'reaction': events = engine.reaction(peer.playerId, String(message.emoji ?? '')); break;
        case 'kick': events = engine.kick(peer.playerId, String(message.playerId ?? '')); break;
        case 'unkick': events = engine.unkick(peer.playerId, String(message.playerId ?? '')); break;
        case 'settings': {
          if (peer.playerId !== engine.hostId) {
            send(ws, { t: 'error', code: 'settings_rejected', message: 'Only the host can change room settings.' });
          } else if (engine.phase !== 'lobby' && engine.phase !== 'gameEnd') {
            send(ws, { t: 'error', code: 'settings_rejected', message: 'Settings can only change between rounds.' });
          } else {
            events = engine.setSettings(peer.playerId, sanitizeSettings(message.settings) ?? {});
          }
          break;
        }
        case 'ping': send(ws, { t: 'pong', ts: Date.now() }); break;
        case 'leave': events = engine.removePlayer(peer.playerId); ws.close(1000, 'left'); break;
        case 'stroke': {
          const event = message.event as StrokeEvent;
          if (!event || typeof event !== 'object') break;
          if (event.op === 'start') {
            events = engine.beginStroke(peer.playerId, {
              id: event.stroke.id,
              tool: event.stroke.tool,
              color: event.stroke.color,
              width: event.stroke.width,
              point: [event.stroke.points[0], event.stroke.points[1]],
            });
          } else if (event.op === 'points') events = engine.addStrokePoints(peer.playerId, event.strokeId, event.points);
          else if (event.op === 'end') events = engine.endStroke(peer.playerId, event.strokeId);
          else if (event.op === 'undo') events = engine.undoStroke(peer.playerId);
          else if (event.op === 'clear') events = engine.clearCanvas(peer.playerId);
          break;
        }
        default: break;
      }
      dispatch(room, events);
      // The removed player's socket is told why and closed; they stay out
      // until the host undoes it (the engine keeps the kicked list).
      if (message.t === 'kick') {
        const targetId = String(message.playerId ?? '');
        for (const other of room.peers) {
          if (other !== peer && other.playerId === targetId) other.ws.close(4003, 'kicked');
        }
      }
      if (events.length) broadcastLobby();
    });

    ws.on('close', () => {
      room.peers.delete(peer);
      if (peer.playerId && room.engine) {
        room.engine.removePlayer(peer.playerId);
        broadcastState(room);
      }
      if (room.peers.size === 0) {
        stopTimer(room);
        const drop = () => {
          if (room.peers.size === 0) {
            rooms.delete(code);
            broadcastLobby();
          }
        };
        if (!room.engine || room.engine.players.size === 0) {
          drop();
        } else {
          if (room.cleanup) clearTimeout(room.cleanup);
          // Seats survive a reload or a short network drop, then the room goes.
          room.cleanup = setTimeout(drop, RECONNECT_GRACE_MS);
          room.cleanup.unref?.();
        }
      }
      broadcastLobby();
    });
  });

  await new Promise<void>((resolve) => wss.once('listening', resolve));
  const address = wss.address() as AddressInfo;

  return {
    port: address.port,
    roomCodes: () => [...rooms.keys()],
    close: async () => {
      for (const room of rooms.values()) {
        stopTimer(room);
        if (room.cleanup) clearTimeout(room.cleanup);
        for (const peer of room.peers) peer.ws.terminate();
      }
      rooms.clear();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    },
  };
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  const port = Number(process.env.ROOM_PORT ?? 8787);
  startRoomServer(port).then((server) => {
    console.log(`MIMO DRAW local room server listening on ws://localhost:${server.port}/room/CODE`);
  });
}
