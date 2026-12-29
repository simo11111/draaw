export type Language = 'en' | 'fr' | 'ar' | 'ary';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type WordCategory =
  | 'animals'
  | 'food'
  | 'objects'
  | 'places'
  | 'nature'
  | 'actions'
  | 'culture'
  | 'sports'
  | 'custom';

export interface WordEntry {
  word: string;
  language: Language;
  category: WordCategory;
  difficulty: Difficulty;
}

export type Phase = 'lobby' | 'choosing' | 'drawing' | 'roundEnd' | 'gameEnd';

export interface RoomSettings {
  name: string;
  isPublic: boolean;
  maxPlayers: number;
  roundSeconds: number;
  /** The match ends when a player reaches this score. 0 means no limit. */
  pointsGoal: number;
  language: Language;
  categories: WordCategory[];
  password?: string;
  customWords?: string[];
  /** Admin system overrides snapshot at room creation (all optional). */
  guessPoints?: number[];
  drawerPerGuess?: number;
  drawerAllBonus?: number;
  choosingSeconds?: number;
  roundEndSeconds?: number;
  hostGraceSeconds?: number;
  chatEnabled?: boolean;
  roomTheme?: string;
}

export interface AvatarConfig {
  color: string;
  eyes: string;
  mouth: string;
  accessory: string;
}

export interface PlayerState {
  id: string;
  name: string;
  avatar: string;
  avatarUrl?: string;
  avatarConfig?: AvatarConfig;
  isVip?: boolean;
  isAdmin?: boolean;
  vipFrame?: string;
  vipBanner?: string;
  vipEntrySound?: string;
  score: number;
  roundPoints: number;
  isHost: boolean;
  connected: boolean;
  guessed: boolean;
  isBot: boolean;
  joinedAt: number;
  correctGuesses: number;
  drawerPoints: number;
}

export type AvatarSeed = string;

export interface Stroke {
  id: string;
  playerId: string;
  /**
   * `fill` is a paint-bucket operation: its two points are the normalized seed
   * position and the region is recomputed deterministically by every client
   * from the fixed logical raster (see DrawingCanvas).
   */
  tool: 'pen' | 'eraser' | 'fill';
  color: string;
  width: number;
  /** Flat [x0, y0, x1, y1, ...] in normalized 0..1 canvas coordinates. */
  points: number[];
}

export type ChatKind = 'chat' | 'system' | 'correct' | 'close' | 'join' | 'leave' | 'reaction';

export interface ChatMessage {
  id: string;
  kind: ChatKind;
  playerId?: string;
  name?: string;
  avatar?: string;
  avatarUrl?: string;
  avatarConfig?: AvatarConfig;
  vip?: boolean;
  vipBanner?: string;
  vipEntrySound?: string;
  color?: string;
  text: string;
  ts: number;
}

export interface GuessResult {
  playerId: string;
  name: string;
  points: number;
  order: number;
}

export interface RoundResult {
  word: string;
  drawerId: string;
  drawerName: string;
  drawerPoints: number;
  guesses: GuessResult[];
  reason: 'all-guessed' | 'time' | 'drawer-left' | 'skipped';
}

export interface PlayerView {
  id: string;
  name: string;
  avatar: string;
  avatarUrl?: string;
  avatarConfig?: AvatarConfig;
  isVip?: boolean;
  isAdmin?: boolean;
  correctGuesses?: number;
  vipFrame?: string;
  vipBanner?: string;
  vipEntrySound?: string;
  score: number;
  roundPoints: number;
  isHost: boolean;
  connected: boolean;
  guessed: boolean;
  isBot: boolean;
}

export interface RoomView {
  code: string;
  settings: Omit<RoomSettings, 'password'>;
  /** Whether the room has a password (the password itself never leaves the server). */
  hasPassword: boolean;
  /** Players removed by the host; only sent to the host so they can undo it. */
  kickedPlayers?: { id: string; name: string }[];
  phase: Phase;
  hostId: string;
  /** How many turns have started in this match (a statistic, not a limit). */
  turnsPlayed: number;
  drawerId: string | null;
  players: PlayerView[];
  ranking: PlayerView[];
  hint: string;
  wordLength: number;
  timeLeft: number;
  roundSeconds: number;
  messages: ChatMessage[];
  lastRound: RoundResult | null;
  matchAchievements?: Record<string, string[]>;
  word?: string;
  wordChoices?: string[];
  strokes: Stroke[];
  serverNow: number;
  deadline: number;
  version: number;
}

export type StrokeEvent =
  | { op: 'start'; stroke: Stroke }
  | { op: 'points'; strokeId: string; points: number[] }
  | { op: 'end'; strokeId: string }
  | { op: 'reset'; strokes: Stroke[] }
  | { op: 'undo' }
  | { op: 'clear' };

export type EngineEvent =
  | { type: 'state' }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'stroke'; event: StrokeEvent }
  | { type: 'roundEnd'; result: RoundResult }
  | { type: 'gameEnd'; winnerId: string | null };

/** Messages a browser sends to a room. */
export type ClientMessage =
  | { t: 'join'; code: string; playerId: string; name: string; avatar: string; avatarUrl?: string; avatarConfig?: AvatarConfig; password?: string; reconnectToken?: string; settings?: Partial<RoomSettings>; intent?: 'create' | 'join'; accessToken?: string; guestToken?: string; msgId: string }
  | { t: 'start'; msgId: string }
  | { t: 'again'; msgId: string }
  | { t: 'choose'; word: string; msgId: string }
  | { t: 'skip'; msgId: string }
  | { t: 'stroke'; event: StrokeEvent; msgId: string }
  | { t: 'guess'; text: string; msgId: string }
  | { t: 'chat'; text: string; msgId: string }
  | { t: 'reaction'; emoji: string; msgId: string }
  | { t: 'kick'; playerId: string; msgId: string }
  | { t: 'unkick'; playerId: string; msgId: string }
  | { t: 'settings'; settings: Partial<RoomSettings>; msgId: string }
  | { t: 'leave'; msgId: string }
  | { t: 'ping'; ts: number; msgId: string };

/** Messages a room sends to a browser. */
export type ServerMessage =
  | { t: 'welcome'; playerId: string; reconnectToken: string; room: RoomView; sync: true }
  | { t: 'state'; room: RoomView }
  | { t: 'stroke'; event: StrokeEvent }
  | { t: 'chat'; message: ChatMessage }
  | { t: 'roundEnd'; result: RoundResult }
  | { t: 'gameEnd'; winnerId: string | null }
  | { t: 'error'; code: string; message: string; msgId?: string }
  | { t: 'pong'; ts: number };
