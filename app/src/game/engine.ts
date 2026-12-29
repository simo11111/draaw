import type {
  AvatarConfig,
  ChatMessage,
  EngineEvent,
  GuessResult,
  Language,
  Phase,
  PlayerState,
  PlayerView,
  RoomSettings,
  RoomView,
  RoundResult,
  Stroke,
  WordCategory,
  WordEntry,
} from './types';
import { wordPool } from './words';
import { cleanText } from '../lib/text';

export const DEFAULT_SETTINGS: RoomSettings = {
  name: 'Crimson Canvas',
  isPublic: true,
  maxPlayers: 20,
  roundSeconds: 80,
  pointsGoal: 300,
  language: 'en',
  categories: [],
};

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 50;

// MD-17: hard per-turn drawing budgets. A normal 80s turn uses far less;
// these only stop runaway/hostile clients bloating snapshots, persistence
// and every other player's render loop.
export const MAX_STROKES_PER_TURN = 600;
export const MAX_POINTS_PER_STROKE = 4000;
export const MAX_POINTS_PER_TURN = 20000;

// MD-22: ranked scoring caps. Defaults are 300/200/150/100/50, +15, +30;
// hosts/admins may tune within these bounds but cannot inflate a persisted
// match into a farming exercise.
export const MAX_GUESS_POINTS = 500;
export const MAX_DRAWER_PER_GUESS = 50;
export const MAX_DRAWER_ALL_BONUS = 100;

export function clampScoringSettings(settings: RoomSettings): RoomSettings {
  const out = { ...settings };
  if (Array.isArray(out.guessPoints)) {
    out.guessPoints = out.guessPoints
      .filter((n) => typeof n === 'number' && Number.isFinite(n))
      .map((n) => Math.min(MAX_GUESS_POINTS, Math.max(0, Math.floor(n))))
      .slice(0, 8);
    if (!out.guessPoints.length) delete out.guessPoints;
  }
  if (typeof out.drawerPerGuess === 'number' && Number.isFinite(out.drawerPerGuess)) {
    out.drawerPerGuess = Math.min(MAX_DRAWER_PER_GUESS, Math.max(0, Math.floor(out.drawerPerGuess)));
  }
  if (typeof out.drawerAllBonus === 'number' && Number.isFinite(out.drawerAllBonus)) {
    out.drawerAllBonus = Math.min(MAX_DRAWER_ALL_BONUS, Math.max(0, Math.floor(out.drawerAllBonus)));
  }
  return out;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return code;
}

export function makeId(rng: () => number = Math.random, size = 12): string {
  let out = '';
  for (let i = 0; i < size; i++) out += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  return out;
}

export function normalizeAnswer(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0640/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^\p{L}\p{N}'\s-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Masks the secret word (and any token containing it) in a chat line.
 * Accents, Arabic letter forms, spacing and punctuation are ignored, so a
 * drawer cannot leak the answer as "c-a-t" or "café" when the word is "cafe".
 */
export function maskSecret(text: string, word: string): string {
  const compact = (value: string) => normalizeAnswer(value).replace(/[\s-]+/g, '');
  const answer = compact(word);
  if (!answer) return text;
  if (!compact(text).includes(answer)) return text;
  let changed = false;
  const masked = text.replace(/\S+/g, (token) => {
    const piece = compact(token);
    if (!piece) return token;
    const sharesAnswer = piece.includes(answer) || (answer.includes(piece) && piece.length >= Math.min(3, answer.length));
    if (!sharesAnswer) return token;
    changed = true;
    return '•'.repeat(Math.max(3, Math.min(10, token.length)));
  });
  return changed ? masked : '•'.repeat(Math.max(4, Math.min(12, answer.length)));
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

export function maskWord(word: string, revealed: Set<number>): string {
  const chars = Array.from(word);
  const tokens = chars.map((char, index) => {
    if (/\s/.test(char)) return '  ';
    if (revealed.has(index)) return char;
    if (/[\p{L}\p{N}]/u.test(char)) return '＿';
    return char;
  });
  return tokens.join('\u2009');
}

export function shuffle<T>(items: T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const AVATAR_SEEDS = ['fox', 'cat', 'owl', 'ghost', 'robot', 'blob', 'frog', 'lion'];

export function randomAvatar(rng: () => number = Math.random): string {
  return AVATAR_SEEDS[Math.floor(rng() * AVATAR_SEEDS.length)];
}

interface JoinOptions {
  isHost?: boolean;
  isBot?: boolean;
  avatarUrl?: string;
  avatarConfig?: AvatarConfig;
  isVip?: boolean;
  isAdmin?: boolean;
  vipBanner?: string;
  vipFrame?: string;
  vipEntrySound?: string;
}

interface EngineSerialized {
  code: string;
  settings: RoomSettings;
  players: PlayerState[];
  hostId: string;
  phase: Phase;
  round: number;
  turnsPlayed?: number;
  turnOrder: string[];
  turnIndex: number;
  drawerId: string | null;
  word: string;
  wordChoices: string[];
  revealed: number[];
  strokes: Stroke[];
  messages: ChatMessage[];
  lastRound: RoundResult | null;
  deadline: number;
  timeLeft: number;
  roundStartedAt: number;
  version: number;
  usedWords: string[];
  guessOrder: number;
  seq: number;
  drawerDisconnectedAt: number | null;
  /** Players the host removed from this room: they cannot rejoin while it lives. */
  kicked?: [string, string][];
  wordPickTimeouts?: number;
}

export class RoomEngine {
  readonly code: string;
  settings: RoomSettings;
  players = new Map<string, PlayerState>();
  hostId = '';
  phase: Phase = 'lobby';
  /** Internal turn-cycle counter. It is not a match limit any more. */
  round = 1;
  turnsPlayed = 0;
  turnOrder: string[] = [];
  turnIndex = -1;
  drawerId: string | null = null;
  word = '';
  wordChoices: string[] = [];
  revealed = new Set<number>();
  strokes: Stroke[] = [];
  private strokeIds = new Set<string>();
  messages: ChatMessage[] = [];
  lastRound: RoundResult | null = null;
  /** Achievements earned in the just-finished match, by player id. */
  matchAchievements: Record<string, string[]> = {};
  deadline = 0;
  timeLeft = 0;
  roundStartedAt = 0;
  version = 0;
  usedWords = new Set<string>();
  guessOrder = 0;
  seq = 0;
  drawerDisconnectedAt: number | null = null;
  /** Host disconnected recently: reclaimable for a short grace window. */
  formerHostId = '';
  hostGraceUntil = 0;
  /** When the room first dropped below two connected players. */
  loneSince: number | null = null;
  /** player id -> name for players the host removed; kept until the room dies. */
  kicked = new Map<string, string>();
  /** Consecutive word-choice timeouts, used to auto-pick after a full cycle. */
  wordPickTimeouts = 0;

  private rng: () => number;

  constructor(code: string, settings: RoomSettings = DEFAULT_SETTINGS, rng: () => number = Math.random) {
    this.code = code;
    this.settings = clampScoringSettings({ ...DEFAULT_SETTINGS, ...settings });
    this.rng = rng;
  }

  // ---------------------------------------------------------------- players

  addPlayer(id: string, name: string, avatar: string, opts: JoinOptions = {}): EngineEvent[] {
    // A kicked player stays out while the room lives. The host can undo it.
    if (this.kicked.has(id)) return [];
    const existing = this.players.get(id);
    if (existing) {
      if (id === this.formerHostId && Date.now() < this.hostGraceUntil) {
        this.hostId = id;
        this.formerHostId = '';
        this.hostGraceUntil = 0;
      }
      existing.connected = true;
      existing.name = cleanText(name, 24).trim() || existing.name;
      existing.avatar = avatar || existing.avatar;
      if (opts.avatarUrl !== undefined) existing.avatarUrl = opts.avatarUrl || undefined;
      if (opts.avatarConfig !== undefined) existing.avatarConfig = opts.avatarConfig;
      if (opts.isVip !== undefined) existing.isVip = opts.isVip;
      if (opts.isAdmin !== undefined) existing.isAdmin = opts.isAdmin;
      if (opts.vipBanner !== undefined) existing.vipBanner = opts.vipBanner;
      if (opts.vipFrame !== undefined) existing.vipFrame = opts.vipFrame;
      if (opts.vipEntrySound !== undefined) existing.vipEntrySound = opts.vipEntrySound;
      if (opts.isHost) existing.isHost = true;
      this.drawerDisconnectedAt = existing.id === this.drawerId ? null : this.drawerDisconnectedAt;
      return this.state();
    }
    const clean = cleanText(name, 24).trim() || 'Player';
    const player: PlayerState = {
      id,
      name: clean,
      avatar: avatar || randomAvatar(this.rng),
      avatarUrl: opts.avatarUrl || undefined,
      avatarConfig: opts.avatarConfig,
      isVip: opts.isVip ?? false,
      isAdmin: opts.isAdmin ?? false,
      vipBanner: opts.vipBanner,
      vipFrame: opts.vipFrame,
      vipEntrySound: opts.vipEntrySound,
      score: 0,
      roundPoints: 0,
      isHost: opts.isHost ?? this.players.size === 0,
      connected: true,
      guessed: false,
      isBot: opts.isBot ?? false,
      joinedAt: Date.now(),
      correctGuesses: 0,
      drawerPoints: 0,
    };
    this.players.set(id, player);
    if (id === this.formerHostId && Date.now() < this.hostGraceUntil) {
      this.hostId = id;
      this.formerHostId = '';
      this.hostGraceUntil = 0;
    } else if (!this.hostId || !this.players.get(this.hostId)?.connected) {
      if (!(this.formerHostId && Date.now() < this.hostGraceUntil)) this.hostId = id;
    }
    this.pushMessage({ kind: 'join', playerId: id, vip: player.isVip || undefined, vipBanner: player.vipBanner, vipEntrySound: player.vipEntrySound, text: this.loc(`${clean} joined the room`, `${clean} a rejoint le salon`, `انضم ${clean} إلى الغرفة`) });
    return this.state();
  }

  removePlayer(id: string, now = Date.now()): EngineEvent[] {
    const player = this.players.get(id);
    if (!player) return [];
    player.connected = false;
    this.system(this.loc(`${player.name} left`, `${player.name} est parti`, `غادر ${player.name}`), 'leave');
    if (this.phase === 'lobby' || this.phase === 'gameEnd') {
      this.players.delete(id);
    } else if (id === this.drawerId) {
      this.drawerDisconnectedAt = now;
    }
    if (id === this.hostId) {
      this.formerHostId = id;
      this.hostGraceUntil = now + (this.settings.hostGraceSeconds ?? 30) * 1000;
    }
    this.ensureHost(now);
    return this.state();
  }

  /**
   * Permanent departure (the Leave button): the player is deleted from the
   * room immediately in every phase — no reconnect grace, no ghost entry in
   * the player list. A drawer leaving ends the round; a host leaving hands
   * the crown to the next connected player right away.
   */
  leavePlayer(id: string, now = Date.now()): EngineEvent[] {
    const player = this.players.get(id);
    if (!player) return [];
    const wasDrawer = id === this.drawerId;
    const wasHost = id === this.hostId;
    this.system(this.loc(`${player.name} left`, `${player.name} est parti`, `غادر ${player.name}`), 'leave');
    const events: EngineEvent[] = [];
    if (wasDrawer && (this.phase === 'drawing' || this.phase === 'choosing')) {
      events.push(...this.endRound(now, 'drawer-left'));
    }
    this.players.delete(id);
    const turnIdx = this.turnOrder.indexOf(id);
    if (turnIdx !== -1) {
      this.turnOrder.splice(turnIdx, 1);
      if (turnIdx < this.turnIndex) this.turnIndex -= 1;
      if (this.turnIndex >= this.turnOrder.length) this.turnIndex = this.turnOrder.length ? 0 : -1;
    }
    if (wasDrawer) this.drawerDisconnectedAt = null;
    if (wasHost) {
      this.hostId = '';
      if (this.formerHostId === id) {
        this.formerHostId = '';
        this.hostGraceUntil = 0;
      }
    }
    this.ensureHost(now);
    if (this.phase !== 'lobby' && this.phase !== 'gameEnd' && this.drawPool().length < MIN_PLAYERS) {
      this.system(this.loc('Not enough players left - ending the match', 'Pas assez de joueurs - fin de la partie', 'لا يوجد لاعبون كافون — انتهت المباراة'), 'system');
      return [...events, ...this.endGame()];
    }
    return [...events, ...this.state()];
  }

  reconnect(id: string): EngineEvent[] {
    const player = this.players.get(id);
    if (!player) return [];
    player.connected = true;
    if (id === this.drawerId) this.drawerDisconnectedAt = null;
    return this.state();
  }

  kick(byId: string, targetId: string): EngineEvent[] {
    if (byId !== this.hostId || targetId === byId) return [];
    const target = this.players.get(targetId);
    if (!target) return [];
    this.kicked.set(targetId, target.name);
    this.players.delete(targetId);
    this.turnOrder = this.turnOrder.filter((pid) => pid !== targetId);
    if (this.turnIndex >= this.turnOrder.length) this.turnIndex = 0;
    this.system(this.loc(`${target.name} was removed by the host`, `${target.name} a été retiré par l’hôte`, `أزال المضيف ${target.name}`), 'system');
    this.ensureHost();
    // A kick is deliberate: if it leaves nobody to play against, the match ends.
    if (this.phase !== 'lobby' && this.phase !== 'gameEnd' && this.drawPool().length < MIN_PLAYERS) {
      this.system(this.loc('Not enough players left - ending the match', 'Pas assez de joueurs - fin de la partie', 'لا يوجد لاعبون كافون — انتهت المباراة'), 'system');
      return this.endGame();
    }
    if (targetId === this.drawerId && (this.phase === 'drawing' || this.phase === 'choosing')) {
      return [...this.endRound(Date.now(), 'drawer-left'), ...this.state()];
    }
    return this.state();
  }

  isKicked(playerId: string): boolean {
    return this.kicked.has(playerId);
  }

  kickedPlayers(): { id: string; name: string }[] {
    return [...this.kicked.entries()].map(([id, name]) => ({ id, name }));
  }

  /** Undoes a kick from the room lobby. Only the host can do it. */
  unkick(byId: string, targetId: string): EngineEvent[] {
    if (byId !== this.hostId || this.phase !== 'lobby') return [];
    if (!this.kicked.delete(targetId)) return [];
    return this.state();
  }

  private ensureHost(now = Date.now()): void {
    const host = this.players.get(this.hostId);
    if (host?.connected) return;
    // A host who just refreshed/disconnected keeps the crown for 30s.
    if (this.formerHostId && this.formerHostId === this.hostId && now < this.hostGraceUntil) return;
    const next = [...this.players.values()].find((p) => p.connected && !p.isBot);
    this.hostId = next?.id ?? '';
    if (next) {
      this.formerHostId = '';
      this.hostGraceUntil = 0;
    }
    for (const p of this.players.values()) p.isHost = p.id === this.hostId;
  }

  // ---------------------------------------------------------------- settings

  /**
   * The one place room settings change. Every field is validated here, so the
   * engine, the snapshot and every connected client see the same values no
   * matter how a patch was built (lobby form, reconnect, dev server).
   */
  setSettings(byId: string, patch: Partial<RoomSettings>): EngineEvent[] {
    // Host may tweak settings in the lobby and on the results screen between
    // matches; mid-round changes are still rejected.
    if (byId !== this.hostId || (this.phase !== 'lobby' && this.phase !== 'gameEnd') || !patch || typeof patch !== 'object') return [];
    const next: RoomSettings = { ...this.settings };
    if (typeof patch.name === 'string') next.name = cleanText(patch.name, 40).trim() || next.name;
    if (typeof patch.isPublic === 'boolean') next.isPublic = patch.isPublic;
    if (typeof patch.maxPlayers === 'number' && Number.isFinite(patch.maxPlayers)) {
      // Never below the people already in the room.
      next.maxPlayers = Math.min(MAX_PLAYERS, Math.max(2, this.players.size, Math.floor(patch.maxPlayers)));
    }
    if (typeof patch.roundSeconds === 'number' && Number.isFinite(patch.roundSeconds)) {
      next.roundSeconds = Math.min(180, Math.max(30, Math.floor(patch.roundSeconds)));
    }
    if (typeof patch.pointsGoal === 'number' && Number.isFinite(patch.pointsGoal)) {
      next.pointsGoal = Math.min(7000, Math.max(0, Math.floor(patch.pointsGoal)));
    }
    if (patch.language && LANGUAGE_CYCLE.includes(patch.language)) next.language = patch.language;
    if (Array.isArray(patch.categories)) {
      next.categories = patch.categories.filter((category, index, all) => ALL_CATEGORY_IDS.includes(category) && all.indexOf(category) === index);
    }
    if (Array.isArray(patch.customWords)) {
      next.customWords = patch.customWords.map((word) => cleanText(word, 30).trim()).filter(Boolean).slice(0, 100);
    }
    if (Array.isArray(patch.guessPoints) || patch.drawerPerGuess !== undefined || patch.drawerAllBonus !== undefined) {
      const clamped = clampScoringSettings({
        ...next,
        guessPoints: Array.isArray(patch.guessPoints) ? patch.guessPoints : next.guessPoints,
        drawerPerGuess: patch.drawerPerGuess ?? next.drawerPerGuess,
        drawerAllBonus: patch.drawerAllBonus ?? next.drawerAllBonus,
      });
      next.guessPoints = clamped.guessPoints;
      next.drawerPerGuess = clamped.drawerPerGuess;
      next.drawerAllBonus = clamped.drawerAllBonus;
    }
    // An empty password clears the lock instead of silently keeping the old one.
    if (patch.password !== undefined) {
      const password = cleanText(patch.password, 40).trim();
      if (password) next.password = password;
      else delete next.password;
    }
    this.settings = next;
    return this.state();
  }

  // ---------------------------------------------------------------- game flow

  startGame(byId: string, now = Date.now()): EngineEvent[] {
    if (byId !== this.hostId || this.phase !== 'lobby') return [];
    const pool = this.drawPool();
    const present = [...this.players.values()].filter((p) => p.connected).length;
    if (pool.length < 1 || present < MIN_PLAYERS) return [];
    this.phase = 'choosing';
    this.round = 1;
    this.turnsPlayed = 0;
    this.wordPickTimeouts = 0;
    this.turnOrder = shuffle(pool.map((p) => p.id), this.rng);
    this.turnIndex = -1;
    this.lastRound = null;
    for (const p of this.players.values()) {
      p.score = 0;
      p.roundPoints = 0;
      p.guessed = false;
    }
    this.system(this.loc('The game is starting. Get your pencils ready!', 'La partie commence. Préparez vos crayons !', 'المباراة تبدأ. جهّزوا أقلامكم!'), 'system');
    return this.startTurn(now);
  }

  private drawPool(): PlayerState[] {
    return [...this.players.values()].filter((p) => p.connected && !p.isBot);
  }

  private startTurn(now: number): EngineEvent[] {
    const pool = this.drawPool();
    if (!pool.length) return this.endGame();
    // The round's turn list stays fixed while it runs: filtering it by who is
    // connected used to shift the indices and could skip one player while
    // giving another two turns. Disconnected players are stepped over below.
    if (!this.turnOrder.length) this.turnOrder = pool.map((p) => p.id);
    if (this.turnIndex < 0 || this.turnIndex >= this.turnOrder.length) this.turnIndex = 0;
    let guard = 0;
    while (guard++ < this.turnOrder.length && !this.players.get(this.turnOrder[this.turnIndex])?.connected) {
      this.turnIndex = (this.turnIndex + 1) % this.turnOrder.length;
    }
    const drawerId = this.turnOrder[this.turnIndex];
    if (!this.players.get(drawerId)?.connected) return this.endGame();
    this.drawerId = drawerId;
    this.turnsPlayed++;
    this.drawerDisconnectedAt = null;
    this.strokes = [];
    this.revealed = new Set();
    this.word = '';
    this.guessOrder = 0;
    this.roundStartedAt = now;
    for (const p of this.players.values()) {
      p.guessed = false;
      p.roundPoints = 0;
    }
    this.wordChoices = this.pickWordChoices();
    this.phase = 'choosing';
    this.timeLeft = this.settings.choosingSeconds ?? 12;
    this.deadline = now + this.timeLeft * 1000;
    // The "X is choosing a word" status is shown on the canvas, not in chat:
    // chat keeps only real events (joins, leaves, kicks, guesses, results).
    // Every client clears its canvas on an explicit reset, never as a side
    // effect of an unrelated state update.
    return [{ type: 'stroke', event: { op: 'reset', strokes: [] } }, ...this.state()];
  }

  private pickWordChoices(): string[] {
    let pool = wordPool(this.settings.language, this.settings.categories, this.settings.customWords);
    let fresh = pool.filter((w) => !this.usedWords.has(w.word));
    if (fresh.length < 2) {
      this.usedWords.clear();
      fresh = pool;
    }
    const choices: string[] = [];
    const bag = shuffle(fresh, this.rng);
    for (const entry of bag) {
      if (choices.includes(entry.word)) continue;
      choices.push(entry.word);
      if (choices.length >= 2) break;
    }
    if (!choices.length) choices.push('star');
    for (const choice of choices) this.usedWords.add(choice);
    return choices;
  }

  chooseWord(playerId: string, word: string, now = Date.now()): EngineEvent[] {
    if (this.phase !== 'choosing' || playerId !== this.drawerId) return [];
    if (!this.wordChoices.includes(word)) return [];
    this.wordPickTimeouts = 0;
    this.word = word;
    this.phase = 'drawing';
    this.revealed = new Set();
    this.strokes = [];
    this.guessOrder = 0;
    this.timeLeft = this.settings.roundSeconds;
    this.deadline = now + this.settings.roundSeconds * 1000;
    this.roundStartedAt = now;
    return [{ type: 'stroke', event: { op: 'reset', strokes: [] } }, ...this.state()];
  }

  /**
   * The drawer gives up during the drawing phase. The turn ends cleanly for
   * everybody with a system message, exactly like running out of time, but
   * without a drawer bonus.
   */
  skipTurn(playerId: string, now = Date.now()): EngineEvent[] {
    if (this.phase !== 'drawing' || playerId !== this.drawerId) return [];
    const drawer = this.players.get(playerId);
    this.system(this.loc(`${drawer?.name ?? 'The drawer'} skipped the turn`, `${drawer?.name ?? 'Le dessinateur'} a passé son tour`, `تخطى ${drawer?.name ?? 'الرسام'} دوره`), 'system');
    return this.endRound(now, 'skipped');
  }

  private timeRatio(now: number): number {
    if (!this.deadline) return 0;
    return Math.max(0, Math.min(1, (this.deadline - now) / (this.settings.roundSeconds * 1000)));
  }

  guess(playerId: string, text: string, now = Date.now()): EngineEvent[] {
    const player = this.players.get(playerId);
    const clean = cleanText(text, 120).trim();
    if (!player || !clean) return [];
    if (this.phase !== 'drawing' || playerId === this.drawerId || player.guessed) {
      return this.chat(playerId, clean, now);
    }
    const answer = normalizeAnswer(this.word);
    const attempt = normalizeAnswer(clean);
    if (attempt === answer) {
      // Order-based scoring from the room's table (default 300/200/150/100/50).
      this.guessOrder++;
      const rewardTable = this.settings.guessPoints?.length ? this.settings.guessPoints : [300, 200, 150, 100, 50];
      const points = rewardTable[Math.min(this.guessOrder - 1, rewardTable.length - 1)] ?? 50;
      player.guessed = true;
      player.score += points;
      player.roundPoints += points;
      player.correctGuesses += 1;
      // Drawer earns a bonus for each correct guesser.
      const perGuess = this.settings.drawerPerGuess ?? 15;
      const drawer = this.drawerId ? this.players.get(this.drawerId) : undefined;
      if (drawer) {
        drawer.score += perGuess;
        drawer.roundPoints += perGuess;
        drawer.drawerPoints += perGuess;
      }
      const message = this.pushMessage({
        kind: 'correct',
        playerId,
        name: player.name,
        avatar: player.avatar,
        avatarUrl: player.avatarUrl,
        avatarConfig: player.avatarConfig,
        text: this.loc(`${player.name} guessed the word! +${points}`, `${player.name} a deviné le mot ! +${points}`, `${player.name} خمّن الكلمة! +${points}`),
      });
      const events: EngineEvent[] = [{ type: 'chat', message }];
      if (this.allGuessersGuessed()) {
        events.push(...this.endRound(now, 'all-guessed'));
      } else {
        events.push(...this.state());
      }
      return events;
    }
    if (this.word.length > 2 && levenshtein(attempt, answer) <= 1) {
      const message = this.pushMessage({ kind: 'close', name: player.name, text: this.loc(`${player.name} is very close!`, `${player.name} est très proche !`, `${player.name} قريب جداً!`) });
      return [{ type: 'chat', message }];
    }
    return this.chat(playerId, clean, now);
  }

  chat(playerId: string, text: string, now = Date.now()): EngineEvent[] {
    if (this.settings.chatEnabled === false) return [];
    const player = this.players.get(playerId);
    const clean = cleanText(text, 160).trim();
    if (!player || !clean) return [];
    if (this.phase === 'drawing') {
      const answer = normalizeAnswer(this.word);
      if (answer) {
        if (playerId === this.drawerId || player.guessed) {
          // MD-04: the drawer and anyone who already guessed know the word:
          // never let it reach the players still guessing.
          const masked = maskSecret(clean, this.word);
          if (masked !== clean) {
            const message = this.pushMessage({ kind: 'chat', playerId, name: player.name, avatar: player.avatar, avatarUrl: player.avatarUrl, avatarConfig: player.avatarConfig, text: masked });
            return [{ type: 'chat', message }];
          }
        } else if (!player.guessed && normalizeAnswer(clean).includes(answer)) {
          const message = this.pushMessage({ kind: 'system', name: player.name, text: this.loc(`${player.name} tried to sneak the answer into chat`, `${player.name} a tenté de glisser la réponse dans le chat`, `${player.name} حاول تمرير الجواب في الدردشة`) });
          return [{ type: 'chat', message }];
        }
      }
    }
    const message = this.pushMessage({ kind: 'chat', playerId, name: player.name, avatar: player.avatar, avatarUrl: player.avatarUrl, avatarConfig: player.avatarConfig, text: clean });
    void now;
    return [{ type: 'chat', message }];
  }

  reaction(playerId: string, emoji: string): EngineEvent[] {
    const player = this.players.get(playerId);
    const allowed = ['❤️', '😂', '😮', '👏', '🔥', '😭', '🎉'];
    if (!player || !allowed.includes(emoji)) return [];
    const message = this.pushMessage({ kind: 'reaction', playerId, name: player.name, avatar: player.avatar, avatarUrl: player.avatarUrl, avatarConfig: player.avatarConfig, text: emoji });
    return [{ type: 'chat', message }];
  }

  private allGuessersGuessed(): boolean {
    const guessers = [...this.players.values()].filter((p) => p.connected && p.id !== this.drawerId);
    return guessers.length > 0 && guessers.every((p) => p.guessed);
  }

  private endRound(now: number, reason: RoundResult['reason']): EngineEvent[] {
    if (this.phase !== 'drawing' && this.phase !== 'choosing') return [];
    const drawer = this.drawerId ? this.players.get(this.drawerId) : undefined;
    const guesses: GuessResult[] = [...this.players.values()]
      .filter((p) => p.guessed && p.roundPoints > 0)
      .sort((a, b) => b.roundPoints - a.roundPoints)
      .map((p, index) => ({ playerId: p.id, name: p.name, points: p.roundPoints, order: index + 1 }));
    // Drawer earned +15 per correct guess during the round.
    // Bonus: +30 if everyone guessed before time ran out.
    let drawerPoints = drawer?.roundPoints ?? 0;
    if (drawer && reason === 'all-guessed' && guesses.length > 0) {
      const bonus = this.settings.drawerAllBonus ?? 30;
      drawer.score += bonus;
      drawer.roundPoints += bonus;
      drawer.drawerPoints += bonus;
      drawerPoints = drawer.roundPoints;
    }
    // Nobody found the word: keep it secret in the recap and in the chat.
    const reveal = guesses.length > 0;
    const result: RoundResult = {
      word: reveal ? this.word : '',
      drawerId: this.drawerId ?? '',
      drawerName: drawer?.name ?? 'Someone',
      drawerPoints,
      guesses,
      reason,
    };
    this.lastRound = result;
    this.phase = 'roundEnd';
    this.timeLeft = this.settings.roundEndSeconds ?? 6;
    this.deadline = now + this.timeLeft * 1000;
    if (reveal) this.system(this.loc(`The word was "${result.word}"`, `Le mot était « ${result.word} »`, `الكلمة كانت "${result.word}"`), 'system');
    else if (this.word) this.system(this.loc('Nobody guessed the word this time', 'Personne n’a trouvé le mot cette fois', 'لم يخمّن أحد الكلمة هذه المرة'), 'system');
    const events: EngineEvent[] = [{ type: 'roundEnd', result }];
    return [...events, ...this.state()];
  }

  private nextTurn(now: number): EngineEvent[] {
    if (this.phase === 'gameEnd') return [];
    const leader = this.ranking()[0];
    if (this.settings.pointsGoal > 0 && leader && leader.score >= this.settings.pointsGoal) return this.endGame();
    const pool = this.drawPool();
    if (!pool.length) return this.endGame();
    let guard = 0;
    do {
      this.turnIndex++;
      if (this.turnIndex >= this.turnOrder.length) {
        this.turnIndex = 0;
        this.round++;
        const previousDrawer = this.drawerId;
        // Shuffle the whole roster, not just who is online right now: a
        // player who reconnects mid-round keeps their place in the order.
        const roster = [...this.players.values()].filter((p) => !p.isBot).map((p) => p.id);
        this.turnOrder = shuffle(roster, this.rng);
        if (this.turnOrder.length > 1 && this.turnOrder[0] === previousDrawer) {
          const nextFirst = this.turnOrder.findIndex((id) => id !== previousDrawer);
          if (nextFirst > 0) this.turnOrder = [...this.turnOrder.slice(nextFirst), ...this.turnOrder.slice(0, nextFirst)];
        }
      }
      guard++;
    } while (guard < 200 && !this.players.get(this.turnOrder[this.turnIndex])?.connected);
    return this.startTurn(now);
  }

  endGame(): EngineEvent[] {
    if (this.phase === 'gameEnd') return [];
    this.phase = 'gameEnd';
    this.deadline = 0;
    this.timeLeft = 0;
    const ranking = this.ranking();
    const winner = ranking[0];
    this.matchAchievements = {};
    for (const p of this.players.values()) {
      if (p.isBot) continue;
      const list: string[] = [];
      if (winner && p.id === winner.id) list.push('first-win');
      if (p.correctGuesses >= 3) list.push('sharp-eye');
      if (p.correctGuesses >= 8) list.push('sharpshooter');
      if (p.drawerPoints >= 150) list.push('master-artist');
      if (p.drawerPoints > 0) list.push('first-drawing');
      if (p.score >= 1000) list.push('big-score');
      if (p.drawerPoints >= 60) list.push('team-artist');
      const place = ranking.findIndex((r) => r.id === p.id);
      if (place >= 0 && place < 3 && this.players.size >= 3) list.push('podium');
      if (list.length) this.matchAchievements[p.id] = list;
    }
    this.system(winner ? this.loc(`${winner.name} wins the match!`, `${winner.name} remporte la partie !`, `فاز ${winner.name} بالمباراة!`) : this.loc('The match is over', 'La partie est terminée', 'انتهت المباراة'), 'system');
    const events: EngineEvent[] = [{ type: 'gameEnd', winnerId: winner?.id ?? null }];
    return [...events, ...this.state()];
  }

  playAgain(byId: string): EngineEvent[] {
    if (byId !== this.hostId) return [];
    this.phase = 'lobby';
    this.round = 1;
    this.turnsPlayed = 0;
    this.wordPickTimeouts = 0;
    this.turnIndex = -1;
    this.drawerId = null;
    this.word = '';
    this.strokes = [];
    this.lastRound = null;
    this.matchAchievements = {};
    for (const p of this.players.values()) {
      p.score = 0;
      p.roundPoints = 0;
      p.guessed = false;
      p.correctGuesses = 0;
      p.drawerPoints = 0;
    }
    return [{ type: 'stroke', event: { op: 'reset', strokes: [] } }, ...this.state()];
  }

  tick(now = Date.now()): EngineEvent[] {
    this.ensureHost(now);
    // One player alone cannot play: after a short grace for reconnects the
    // match ends instead of skipping turns forever.
    if ((this.phase === 'choosing' || this.phase === 'drawing') && this.drawPool().length < MIN_PLAYERS) {
      if (this.loneSince === null) {
        this.loneSince = now;
      } else if (now - this.loneSince > 20_000) {
        this.loneSince = null;
        this.system(this.loc('Not enough players left - ending the match', 'Pas assez de joueurs - fin de la partie', 'لا يوجد لاعبون كافون — انتهت المباراة'), 'system');
        return this.endGame();
      }
    } else {
      this.loneSince = null;
    }
    if (this.phase === 'choosing') {
      if (this.drawerId && this.drawerDisconnectedAt && now - this.drawerDisconnectedAt > 20_000) {
        this.drawerDisconnectedAt = null;
        return this.nextTurn(now);
      }
      if (this.drawerId && !this.players.get(this.drawerId)?.connected && !this.drawerDisconnectedAt) {
        this.drawerDisconnectedAt = now;
      }
      const left = Math.max(0, Math.ceil((this.deadline - now) / 1000));
      if (left !== this.timeLeft) {
        this.timeLeft = left;
        if (left <= 0) {
          // Quiet skip: a missed word choice writes nothing to the chat. After
          // one full cycle of timeouts the server picks a word itself, so the
          // room can never loop on "choosing" forever.
          this.wordPickTimeouts++;
          const active = [...this.players.values()].filter((p) => p.connected && !p.isBot).length;
          if (this.drawerId && this.wordChoices.length && this.wordPickTimeouts >= Math.max(1, active)) {
            return this.chooseWord(this.drawerId, this.wordChoices[0], now);
          }
          return this.nextTurn(now);
        }
        return this.state();
      }
      return [];
    }
    if (this.phase === 'drawing') {
      if (this.drawerId && !this.players.get(this.drawerId)?.connected) {
        if (!this.drawerDisconnectedAt) this.drawerDisconnectedAt = now;
        if (now - this.drawerDisconnectedAt > 20_000) {
          this.drawerDisconnectedAt = null;
          return this.endRound(now, 'drawer-left');
        }
      }
      const left = Math.max(0, Math.ceil((this.deadline - now) / 1000));
      const events: EngineEvent[] = [];
      if (left !== this.timeLeft) {
        this.timeLeft = left;
        const before = this.revealed.size;
        this.revealHints(now);
        if (left <= 0) return this.endRound(now, 'time');
        if (before !== this.revealed.size || left % 1 === 0) events.push(...this.state());
      }
      return events;
    }
    if (this.phase === 'roundEnd') {
      if (now >= this.deadline) return this.nextTurn(now);
      const left = Math.max(0, Math.ceil((this.deadline - now) / 1000));
      if (left !== this.timeLeft) {
        this.timeLeft = left;
        return this.state();
      }
    }
    return [];
  }

  private revealHints(now: number): void {
    const elapsed = 1 - this.timeRatio(now);
    const letters = Array.from(this.word)
      .map((c, i) => (/\p{L}/u.test(c) ? i : -1))
      .filter((i) => i >= 0);
    const maxReveals = Math.max(0, Math.floor(letters.length / 2));
    const desired = Math.min(maxReveals, elapsed >= 0.88 ? 4 : elapsed >= 0.75 ? 3 : elapsed >= 0.6 ? 2 : elapsed >= 0.4 ? 1 : 0);
    while (this.revealed.size < desired) {
      const candidates = letters.filter((i) => !this.revealed.has(i));
      if (!candidates.length) break;
      this.revealed.add(candidates[Math.floor(this.rng() * candidates.length)]);
    }
  }

  // ---------------------------------------------------------------- drawing

  private canDraw(playerId: string): boolean {
    return this.phase === 'drawing' && playerId === this.drawerId;
  }

  beginStroke(
    playerId: string,
    data: { id: string; tool: 'pen' | 'eraser' | 'fill'; color: string; width: number; point: [number, number] },
  ): EngineEvent[] {
    if (!this.canDraw(playerId)) return [];
    if (this.strokes.length >= MAX_STROKES_PER_TURN) return [];
    const id = String(data.id).slice(0, 40);
    this.syncStrokeIds();
    if (!/^[a-zA-Z0-9_-]{6,40}$/.test(id) || this.strokeIds.has(id)) return [];
    // Never trust the client: an unknown tool falls back to a pen, and a
    // malformed colour is rejected rather than silently replaced.
    const tool: Stroke['tool'] = data.tool === 'eraser' ? 'eraser' : data.tool === 'fill' ? 'fill' : 'pen';
    const color = String(data.color);
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return [];
    // A fill is a single seed point; it has no brush thickness.
    const width = tool === 'fill' ? 0 : Math.min(40, Math.max(1, Number(data.width) || 6));
    const [x, y] = data.point.map((n) => Math.max(0, Math.min(1, Number(n) || 0)));
    const stroke: Stroke = {
      id,
      playerId,
      tool,
      color,
      width,
      points: [x, y],
    };
    this.strokes.push(stroke);
    this.strokeIds.add(id);
    return [{ type: 'stroke', event: { op: 'start', stroke } }];
  }

  private syncStrokeIds(): void {
    if (this.strokeIds.size !== this.strokes.length) {
      this.strokeIds = new Set(this.strokes.map((s) => s.id));
    }
  }

  private totalStrokePoints(): number {
    let total = 0;
    for (const stroke of this.strokes) total += stroke.points.length / 2;
    return total;
  }

  addStrokePoints(playerId: string, strokeId: string, points: number[]): EngineEvent[] {
    if (!this.canDraw(playerId)) return [];
    const stroke = this.strokes.find((s) => s.id === strokeId && s.playerId === playerId);
    if (!stroke || stroke.tool === 'fill') return [];
    const clean: number[] = [];
    for (let i = 0; i + 1 < points.length && i < 128; i += 2) {
      const x = Math.max(0, Math.min(1, Number(points[i]) || 0));
      const y = Math.max(0, Math.min(1, Number(points[i + 1]) || 0));
      clean.push(x, y);
    }
    if (!clean.length) return [];
    // MD-17: truncate at the per-stroke / per-turn point budgets instead of
    // accepting unbounded geometry.
    const room = Math.min(
      MAX_POINTS_PER_STROKE - stroke.points.length / 2,
      MAX_POINTS_PER_TURN - this.totalStrokePoints(),
    );
    if (room <= 0) return [];
    if (clean.length > room * 2) clean.length = room * 2;
    stroke.points.push(...clean);
    return [{ type: 'stroke', event: { op: 'points', strokeId, points: clean } }];
  }

  endStroke(playerId: string, strokeId: string): EngineEvent[] {
    if (!this.canDraw(playerId)) return [];
    if (!this.strokes.some((s) => s.id === strokeId && s.playerId === playerId)) return [];
    return [{ type: 'stroke', event: { op: 'end', strokeId } }];
  }

  undoStroke(playerId: string): EngineEvent[] {
    if (!this.canDraw(playerId)) return [];
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      if (this.strokes[i].playerId === playerId) {
        this.strokeIds.delete(this.strokes[i].id);
        this.strokes.splice(i, 1);
        break;
      }
    }
    return [{ type: 'stroke', event: { op: 'reset', strokes: this.strokes } }];
  }

  clearCanvas(playerId: string): EngineEvent[] {
    if (!this.canDraw(playerId)) return [];
    this.strokes = [];
    this.strokeIds.clear();
    return [{ type: 'stroke', event: { op: 'reset', strokes: [] } }];
  }

  // ---------------------------------------------------------------- views

  private toView(p: PlayerState): PlayerView {
    return {
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      avatarUrl: p.avatarUrl,
      avatarConfig: p.avatarConfig,
      isVip: p.isVip,
      vipBanner: p.vipBanner,
      vipEntrySound: p.vipEntrySound,
      isAdmin: p.isAdmin,
      correctGuesses: p.correctGuesses,
      vipFrame: p.vipFrame,
      score: p.score,
      roundPoints: p.roundPoints,
      isHost: p.id === this.hostId,
      connected: p.connected,
      guessed: p.guessed,
      isBot: p.isBot,
    };
  }

  ranking(): PlayerView[] {
    return [...this.players.values()]
      .map((p) => this.toView(p))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  }

  snapshot(viewerId: string | null, now = Date.now()): RoomView {
    const drawer = this.drawerId ? this.players.get(this.drawerId) : undefined;
    void drawer;
    // MD-04: password and the custom word pool are server-only. Snapshots go
    // to every player, including guessers who must not see upcoming words.
    const { password: _password, customWords: _customWords, ...publicSettings } = this.settings;
    void _password;
    void _customWords;
    return {
      code: this.code,
      settings: publicSettings,
      hasPassword: Boolean(this.settings.password),
      kickedPlayers: viewerId && viewerId === this.hostId ? this.kickedPlayers() : undefined,
      phase: this.phase,
      hostId: this.hostId,
      turnsPlayed: this.turnsPlayed,
      drawerId: this.drawerId,
      players: [...this.players.values()].map((p) => this.toView(p)),
      ranking: this.ranking(),
      hint: this.word ? maskWord(this.word, this.revealed) : '',
      wordLength: Array.from(this.word).length,
      timeLeft: this.timeLeft,
      roundSeconds: this.settings.roundSeconds,
      messages: this.messages.slice(-70),
      lastRound: this.lastRound,
      matchAchievements: this.matchAchievements,
      word: viewerId && viewerId === this.drawerId ? this.word || undefined : undefined,
      wordChoices: viewerId && viewerId === this.drawerId && this.phase === 'choosing' ? this.wordChoices : undefined,
      strokes: this.strokes,
      serverNow: now,
      deadline: this.deadline,
      version: this.version,
    };
  }

  // ---------------------------------------------------------------- helpers

  private pushMessage(partial: Omit<ChatMessage, 'id' | 'ts'>): ChatMessage {
    const message: ChatMessage = {
      ...partial,
      id: `m${++this.seq}`,
      ts: Date.now(),
    };
    this.messages.push(message);
    if (this.messages.length > 120) this.messages.splice(0, this.messages.length - 120);
    return message;
  }

  private system(text: string, kind: ChatMessage['kind'] = 'system'): ChatMessage {
    return this.pushMessage({ kind, text });
  }

  /** Room-language message: settings.language drives every system line. */
  private loc(en: string, fr: string, ar: string): string {
    const lang = this.settings.language;
    return lang === 'fr' ? fr : lang === 'ar' || lang === 'ary' ? ar : en;
  }

  private state(): EngineEvent[] {
    this.version++;
    return [{ type: 'state' }];
  }

  // ---------------------------------------------------------------- persistence

  serialize(): string {
    const data: EngineSerialized = {
      code: this.code,
      settings: this.settings,
      players: [...this.players.values()],
      hostId: this.hostId,
      phase: this.phase,
      round: this.round,
      turnsPlayed: this.turnsPlayed,
      turnOrder: this.turnOrder,
      turnIndex: this.turnIndex,
      drawerId: this.drawerId,
      word: this.word,
      wordChoices: this.wordChoices,
      revealed: [...this.revealed],
      strokes: this.strokes,
      messages: this.messages,
      lastRound: this.lastRound,
      deadline: this.deadline,
      timeLeft: this.timeLeft,
      roundStartedAt: this.roundStartedAt,
      version: this.version,
      usedWords: [...this.usedWords],
      guessOrder: this.guessOrder,
      seq: this.seq,
      drawerDisconnectedAt: this.drawerDisconnectedAt,
      kicked: [...this.kicked.entries()],
      wordPickTimeouts: this.wordPickTimeouts,
    };
    return JSON.stringify(data);
  }

  static deserialize(json: string, rng: () => number = Math.random): RoomEngine {
    const data = JSON.parse(json) as EngineSerialized;
    const engine = new RoomEngine(data.code, data.settings, rng);
    for (const p of data.players) {
      engine.players.set(p.id, { ...p, correctGuesses: p.correctGuesses ?? 0, drawerPoints: p.drawerPoints ?? 0 });
    }
    engine.hostId = data.hostId;
    engine.phase = data.phase;
    engine.round = data.round;
    engine.turnsPlayed = data.turnsPlayed ?? 0;
    engine.turnOrder = data.turnOrder;
    engine.turnIndex = data.turnIndex;
    engine.drawerId = data.drawerId;
    engine.word = data.word;
    engine.wordChoices = data.wordChoices;
    engine.revealed = new Set(data.revealed);
    engine.strokes = data.strokes;
    engine.messages = data.messages;
    engine.lastRound = data.lastRound;
    engine.deadline = data.deadline;
    engine.timeLeft = data.timeLeft;
    engine.roundStartedAt = data.roundStartedAt;
    engine.version = data.version;
    engine.usedWords = new Set(data.usedWords);
    engine.guessOrder = data.guessOrder;
    engine.seq = data.seq;
    engine.drawerDisconnectedAt = data.drawerDisconnectedAt;
    engine.kicked = new Map(data.kicked ?? []);
    engine.wordPickTimeouts = data.wordPickTimeouts ?? 0;
    return engine;
  }
}

export function settingsSummary(settings: RoomSettings): string {
  const goal = settings.pointsGoal > 0 ? `first to ${settings.pointsGoal} pts` : 'endless';
  return `${settings.roundSeconds}s · ${goal} · ${settings.language.toUpperCase()}`;
}

export const LANGUAGE_CYCLE: Language[] = ['en', 'fr', 'ar', 'ary'];

export const ALL_CATEGORY_IDS: WordCategory[] = [
  'animals',
  'food',
  'objects',
  'places',
  'nature',
  'actions',
  'culture',
  'sports',
];

export function wordEntriesFor(language: Language, categories: WordCategory[]): WordEntry[] {
  return wordPool(language, categories);
}
