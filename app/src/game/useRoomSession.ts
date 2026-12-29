import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../store';
import { PracticeRoom } from './practice';
import type { EngineEvent, Language, RoomSettings, RoomView, ServerMessage, Stroke, WordCategory } from './types';
import { applyStroke, consumeOptimisticEcho, isRoomView, shouldClearStrokes } from './roomState';
import { RoomSocket, type ConnStatus } from '../net/wsClient';
import { config, isRealtimeConfigured } from '../config';
import { supabase } from '../lib/supabase';
import { readGuestToken } from '../lib/social';
import type { StrokeStart } from '../components/DrawingCanvas';

export type SessionStatus = ConnStatus | 'local';

export interface JoinError {
  code: string;
  message: string;
}

function mergeMessages<T extends { id: string; ts: number }>(a: T[], b: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of [...a, ...b]) map.set(item.id, item);
  return [...map.values()].sort((x, y) => x.ts - y.ts).slice(-70);
}

function buildWsUrl(code: string): string {
  const base = (config.websocketUrl ?? '').replace(/\/+$/, '');
  return `${base}/room/${encodeURIComponent(code)}`;
}

const RECONNECT_PREFIX = 'mimo-reconnect:';

function loadReconnect(code: string): { playerId?: string; token?: string } | null {
  try {
    const raw = sessionStorage.getItem(RECONNECT_PREFIX + code);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveReconnect(code: string, playerId: string, token: string): void {
  try {
    sessionStorage.setItem(RECONNECT_PREFIX + code, JSON.stringify({ playerId, token }));
  } catch {
    /* ignore */
  }
}

/** MD-40: only https avatar URLs are sent to / accepted from the room. */
export function safeAvatarUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).protocol === 'https:' ? value : undefined;
  } catch {
    return undefined;
  }
}

export interface RoomSession {
  mode: 'practice' | 'online';
  status: SessionStatus;
  room: RoomView | null;
  strokes: Stroke[];
  myId: string;
  isHost: boolean;
  isDrawer: boolean;
  joinError: JoinError | null;
  retryJoin: (password?: string) => void;
  leave: () => void;
  switchToPractice: () => void;
  start: () => void;
  playAgain: () => void;
  chooseWord: (word: string) => void;
  skipTurn: () => void;
  guess: (text: string) => void;
  chat: (text: string) => void;
  reaction: (emoji: string) => void;
  kick: (playerId: string) => void;
  unkick: (playerId: string) => void;
  updateRoomSettings: (patch: Partial<RoomSettings>) => void;
  beginStroke: (stroke: StrokeStart) => void;
  addPoints: (strokeId: string, points: number[]) => void;
  endStroke: (strokeId: string) => void;
  undo: () => void;
  clear: () => void;
}

export function useRoomSession(code: string, opts?: { enabled?: boolean }): RoomSession {
  const { profile, pendingRoom, recordMatch, toast, cloudUser, refreshCloudProfile } = useApp();
  const initialProfile = useRef(profile).current;
  const initialPending = useRef(pendingRoom).current;
  // Without a room server the practice engine is the honest local mode.
  const [mode, setMode] = useState<'practice' | 'online'>(isRealtimeConfigured ? 'online' : 'practice');
  const [status, setStatus] = useState<SessionStatus>(isRealtimeConfigured ? 'connecting' : 'error');
  const [room, setRoomState] = useState<RoomView | null>(null);
  const roomRef = useRef<RoomView | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [serverPlayerId, setServerPlayerId] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<JoinError | null>(null);
  const practiceRef = useRef<PracticeRoom | null>(null);
  const socketRef = useRef<RoomSocket | null>(null);
  const pendingEchoRef = useRef<Map<string, number>>(new Map());
  const accessTokenRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) accessTokenRef.current = data.session?.access_token;
    }).catch(() => {});
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      accessTokenRef.current = session?.access_token;
    });
    return () => {
      cancelled = true;
      listener.subscription.unsubscribe();
    };
  }, []);
  const recordedRef = useRef(false);

  const commitRoom = useCallback((next: RoomView) => { roomRef.current = next; setRoomState(next); }, []);

  const applyPracticeEvents = useCallback((events: EngineEvent[]) => {
    const practice = practiceRef.current;
    if (!practice) return;
    for (const event of events) {
      if (event.type === 'stroke') {
        setStrokes((prev) => applyStroke(prev, event.event));
      }
    }
    if (events.some((event) => event.type !== 'stroke')) {
      const snapshot = practice.engine.snapshot(initialProfile.id);
      commitRoom(snapshot);
      setStrokes(snapshot.strokes);
    }
  }, [commitRoom, initialProfile.id]);

  // ------------------------------------------------------------ practice room
  useEffect(() => {
    if (mode !== 'practice') return;
    const practice = new PracticeRoom({
      playerId: initialProfile.id,
      playerName: initialProfile.displayName,
      avatar: initialProfile.avatarUrl ?? initialProfile.avatar,
      roundSeconds: initialPending?.roundSeconds ?? 80,
      pointsGoal: initialPending?.pointsGoal ?? 300,
      language: (initialPending?.language ?? 'en') as Language,
      categories: (initialPending?.categories ?? []) as WordCategory[],
    });
    practice.engine.settings.name = initialPending?.name ?? 'Practice sketchpad';
    practice.engine.settings.maxPlayers = initialPending?.maxPlayers ?? 8;
    practice.engine.settings.customWords = initialPending?.customWords;
    practiceRef.current = practice;
    setStatus('local');
    commitRoom(practice.engine.snapshot(initialProfile.id));
    setStrokes(practice.engine.strokes);
    if (initialPending?.autoStart) applyPracticeEvents(practice.start());
    const timer = window.setInterval(() => {
      const events = practice.tick();
      if (events.length) applyPracticeEvents(events);
    }, 450);
    return () => {
      window.clearInterval(timer);
      practiceRef.current = null;
    };
  }, [mode, commitRoom, applyPracticeEvents, initialProfile.id, initialPending]);

  // ------------------------------------------------------------ online room
  const handleServerMessage = useCallback((message: ServerMessage) => {
    // MD-31: ignore malformed/version-skewed payloads instead of crashing.
    if (!message || typeof message.t !== 'string') return;
    switch (message.t) {
      case 'welcome':
        if (!isRoomView(message.room)) return;
        pendingEchoRef.current.clear();
        setJoinError(null);
        commitRoom(message.room);
        setStrokes(Array.isArray(message.room.strokes) ? message.room.strokes : []);
        break;
      case 'state':
        if (!isRoomView(message.room)) return;
        {
          const previous = roomRef.current;
          const next = previous
            ? { ...message.room, messages: mergeMessages(previous.messages, message.room.messages) }
            : message.room;
          roomRef.current = next;
          setRoomState(next);
          // Room snapshots intentionally omit the large stroke payload. Keep the
          // live canvas on ordinary timer/chat/guess updates, and clear only at a turn boundary.
          if (shouldClearStrokes(previous ?? null, next)) {
            pendingEchoRef.current.clear();
            setStrokes([]);
          }
        }

        break;
      case 'stroke': {
        if (!message.event || typeof message.event.op !== 'string') return;
        const event = consumeOptimisticEcho(pendingEchoRef.current, message.event);
        if (event) setStrokes((prev) => applyStroke(prev, event));
        break;
      }
      case 'chat': {
        if (!message.message || typeof message.message.id !== 'string') return;
        const previous = roomRef.current;
        if (previous) {
          const next = { ...previous, messages: mergeMessages(previous.messages, [message.message]) };
          roomRef.current = next;
          setRoomState(next);
        }
        break;
      }
      case 'error':
        // A kicked player gets a full explanation on the room screen.
        if (message.code !== 'kicked') toast(message.message, 'error');
        break;
      case 'roundEnd':
      case 'gameEnd':
      case 'pong':
        break;
    }
  }, [commitRoom, toast]);

  const enabled = opts?.enabled !== false;
  useEffect(() => {
    if (!enabled) {
      setStatus('closed');
      return;
    }
    if (mode !== 'online') return;
    if (!isRealtimeConfigured) {
      setStatus('error');
      setJoinError({ code: 'server_unconfigured', message: 'The live room service is temporarily unavailable.' });
      return;
    }
    const saved = loadReconnect(code);
    const socket = new RoomSocket(
      buildWsUrl(code),
      {
        code,
        playerId: saved?.playerId ?? initialProfile.id,
        name: initialProfile.displayName,
        avatar: initialProfile.avatar,
        avatarUrl: safeAvatarUrl(initialProfile.avatarUrl),
        avatarConfig: initialProfile.avatarConfig,
        password: initialPending?.password,
        intent: initialPending?.intent ?? 'join',
        settings: initialPending && initialPending.intent !== 'join'
          ? {
              name: initialPending.name,
              isPublic: initialPending.isPublic,
              maxPlayers: initialPending.maxPlayers,
              roundSeconds: initialPending.roundSeconds,
              pointsGoal: initialPending.pointsGoal,
              language: initialPending.language,
              categories: initialPending.categories as WordCategory[],
              password: initialPending.password,
              customWords: initialPending.customWords,
              roomTheme: initialPending.roomTheme,
            }
          : undefined,
        reconnectToken: saved?.token,
        accessToken: async () => {
          if (accessTokenRef.current) return accessTokenRef.current;
          if (!supabase) return undefined;
          const { data } = await supabase.auth.getSession();
          accessTokenRef.current = data.session?.access_token;
          return accessTokenRef.current;
        },
        guestToken: () => readGuestToken() ?? undefined,
      },
      {
        onMessage: handleServerMessage,
        onStatus: setStatus,
        onPlayerId: setServerPlayerId,
        onToken: (token, playerId) => saveReconnect(code, playerId, token),
        onJoinError: (errorCode, message) => {
          setJoinError({ code: errorCode, message });
          if (errorCode === 'kicked') {
            // Drop the stale room so the "removed from this room" screen shows
            // instead of the last snapshot with a dead connection.
            roomRef.current = null;
            setRoomState(null);
            setStrokes([]);
          }
        },
      },
    );
    socketRef.current = socket;
    socket.connect();
    return () => {
      socket.close();
      socketRef.current = null;
    };
  }, [mode, code, handleServerMessage, initialProfile, initialPending, enabled]);

  // ------------------------------------------------------------ match persistence
  const isPractice = mode === 'practice';
  const myId = isPractice ? initialProfile.id : (serverPlayerId ?? initialProfile.id);

  useEffect(() => {
    if (!room || room.phase !== 'gameEnd') {
      recordedRef.current = false;
      return;
    }
    // Opening a finished room from Recent rooms is for viewing only: it
    // must never record the match again (matches/wins/XP inflated on every
    // re-entry). The sessionStorage key also stops a remount re-recording.
    if (initialPending?.viewResults && (initialPending.code ?? '').toUpperCase() === code.toUpperCase()) return;
    const recordKey = `mimo-match-recorded:${code}:${room.turnsPlayed}:${room.ranking.map((p) => `${p.id}:${p.score}`).join(',')}`;
    try {
      if (sessionStorage.getItem(recordKey)) return;
      sessionStorage.setItem(recordKey, '1');
    } catch { /* storage unavailable: recordedRef still guards this mount */ }
    if (recordedRef.current) return;
    recordedRef.current = true;
    if (mode === 'online' && cloudUser) {
      // The room server persists signed-in results; re-read them instead of
      // awarding XP a second time in the browser.
      const timer = window.setTimeout(refreshCloudProfile, 2000);
      return () => window.clearTimeout(timer);
    }
    const me = room.players.find((player) => player.id === myId);
    const place = room.ranking.findIndex((player) => player.id === myId) + 1;
    const guessers = room.players.filter((player) => player.id !== room.drawerId && player.connected).length;
    recordMatch(
      {
        room: room.settings.name,
        mode: mode === 'practice' ? 'practice' : 'multiplayer',
        players: room.players.length,
        points: me?.score ?? 0,
        place: Math.max(1, place),
        won: place === 1,
        turns: room.turnsPlayed,
      },
      {
        perfect: guessers > 0 && (room.lastRound?.guesses.length ?? 0) >= guessers,
        drawerPoints: room.lastRound?.drawerPoints ?? 0,
        correctGuesses: me?.correctGuesses ?? 0,
      },
    );
  }, [room, mode, recordMatch, myId, cloudUser, refreshCloudProfile]);

  const isHost = room?.hostId === myId;
  const isDrawer = room?.drawerId === myId;

  const start = useCallback(() => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.start());
    } else {
      socketRef.current?.start();
    }
  }, [isPractice, applyPracticeEvents]);

  const playAgain = useCallback(() => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) {
        applyPracticeEvents(practice.engine.playAgain(myId));
        applyPracticeEvents(practice.start());
      }
    } else {
      socketRef.current?.again();
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const chooseWord = useCallback((word: string) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.chooseWord(myId, word));
    } else {
      socketRef.current?.choose(word);
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const skipTurn = useCallback(() => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.skipTurn(myId));
    } else {
      socketRef.current?.skip();
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const guess = useCallback((text: string) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.guess(myId, text));
    } else {
      socketRef.current?.guess(text);
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const chat = useCallback((text: string) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.chat(myId, text));
    } else {
      socketRef.current?.chat(text);
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const reaction = useCallback((emoji: string) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.reaction(myId, emoji));
    } else {
      socketRef.current?.reaction(emoji);
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const kick = useCallback((playerId: string) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.kick(myId, playerId));
    } else {
      socketRef.current?.kick(playerId);
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const unkick = useCallback((playerId: string) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.unkick(myId, playerId));
    } else {
      socketRef.current?.unkick(playerId);
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const updateRoomSettings = useCallback((patch: Partial<RoomSettings>) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.setSettings(myId, patch));
    } else {
      socketRef.current?.updateSettings(patch);
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const beginStroke = useCallback((stroke: StrokeStart) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.beginStroke(myId, stroke));
    } else {
      const { point, ...rest } = stroke;
      // MD-11: draw locally at once; the server echo is de-duplicated.
      pendingEchoRef.current.set(stroke.id, 0);
      setStrokes((prev) => applyStroke(prev, { op: 'start', stroke: { ...rest, playerId: myId, points: [...point] } }));
      socketRef.current?.sendStroke({ op: 'start', stroke: { ...rest, playerId: myId, points: point } });
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const addPoints = useCallback((strokeId: string, points: number[]) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.addStrokePoints(myId, strokeId, points));
    } else {
      const pairs = Math.floor(points.length / 2);
      if (pairs > 0 && pendingEchoRef.current.has(strokeId)) {
        pendingEchoRef.current.set(strokeId, (pendingEchoRef.current.get(strokeId) ?? 0) + pairs);
        setStrokes((prev) => applyStroke(prev, { op: 'points', strokeId, points }));
      }
      socketRef.current?.sendStroke({ op: 'points', strokeId, points });
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const endStroke = useCallback((strokeId: string) => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.endStroke(myId, strokeId));
    } else {
      socketRef.current?.sendStroke({ op: 'end', strokeId });
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const undo = useCallback(() => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.undoStroke(myId));
    } else {
      pendingEchoRef.current.clear();
      setStrokes((prev) => applyStroke(prev, { op: 'undo' }));
      socketRef.current?.sendStroke({ op: 'undo' });
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const clear = useCallback(() => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.clearCanvas(myId));
    } else {
      pendingEchoRef.current.clear();
      setStrokes([]);
      socketRef.current?.sendStroke({ op: 'clear' });
    }
  }, [isPractice, applyPracticeEvents, myId]);

  /** Explicit Leave: tell the server now so the player is removed for good. */
  const leave = useCallback(() => {
    if (isPractice) {
      const practice = practiceRef.current;
      if (practice) applyPracticeEvents(practice.engine.leavePlayer(myId));
    } else {
      socketRef.current?.leave();
    }
  }, [isPractice, applyPracticeEvents, myId]);

  const retryJoin = useCallback((password?: string) => {
    setJoinError(null);
    socketRef.current?.retryJoin(password);
  }, []);

  const switchToPractice = useCallback(() => {
    socketRef.current?.close();
    socketRef.current = null;
    setMode('practice');
    setStatus('local');
  }, []);

  return {
    mode,
    status,
    room,
    strokes,
    myId,
    isHost,
    isDrawer,
    joinError,
    retryJoin,
    leave,
    switchToPractice,
    start,
    playAgain,
    chooseWord,
    skipTurn,
    guess,
    chat,
    reaction,
    kick,
    unkick,
    updateRoomSettings,
    beginStroke,
    addPoints,
    endStroke,
    undo,
    clear,
  };
}
