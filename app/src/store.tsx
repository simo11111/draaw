import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dirFor, t as translate, tri, type CommonKey, type UiLanguage } from './i18n';
import { navigate } from './router';

export interface PlayerProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarFrame: 'none' | 'bronze' | 'silver' | 'gold' | 'crimson';
  background: string;
  bio: string;
  country: string;
  joinedAt: string;
  level: number;
  xp: number;
  points: number;
  matches: number;
  wins: number;
  bestScore: number;
  streak: number;
  bestStreak: number;
  favoriteCategories: string[];
  achievements: string[];
  privacy: 'public' | 'friends' | 'private';
  role: 'player' | 'admin';
}

export interface UserSettings {
  language: UiLanguage;
  sound: boolean;
  music: boolean;
  notifications: boolean;
  reducedMotion: boolean;
  highContrast: boolean;
  theme: 'crimson' | 'ember' | 'rose';
}

export interface Friend {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  level: number;
  online: boolean;
  status: string;
  country: string;
}

export interface FriendRequest {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  level: number;
  direction: 'in' | 'out';
  sentAt: string;
}

export interface MatchRecord {
  id: string;
  date: string;
  room: string;
  mode: 'practice' | 'multiplayer';
  players: number;
  points: number;
  place: number;
  won: boolean;
  rounds: number;
}

export interface PendingRoom {
  name: string;
  rounds: number;
  roundSeconds: number;
  language: 'en' | 'fr' | 'ar' | 'ary';
  categories: string[];
  isPublic: boolean;
  password?: string;
  maxPlayers: number;
  pointsGoal: number;
  code: string;
  autoStart?: boolean;
  customWords?: string[];
}

interface Persisted {
  profile: PlayerProfile;
  settings: UserSettings;
  friends: Friend[];
  requests: FriendRequest[];
  history: MatchRecord[];
  recentRoomCodes: string[];
}

export const LEVEL_XP = 500;

export function levelProgress(xp: number): { level: number; into: number; percent: number } {
  const level = Math.floor(xp / LEVEL_XP) + 1;
  const into = xp % LEVEL_XP;
  return { level, into, percent: Math.round((into / LEVEL_XP) * 100) };
}

export interface RankTier {
  id: string;
  name: string;
  color: string;
  glow: string;
}

export const RANK_TIERS: RankTier[] = [
  { id: 'bronze', name: 'Bronze', color: '#b87b52', glow: 'rgba(184,123,82,0.35)' },
  { id: 'silver', name: 'Silver', color: '#c7c9d1', glow: 'rgba(199,201,209,0.3)' },
  { id: 'gold', name: 'Gold', color: '#f5c66b', glow: 'rgba(245,198,107,0.35)' },
  { id: 'platinum', name: 'Platinum', color: '#7fe3d2', glow: 'rgba(127,227,210,0.3)' },
  { id: 'diamond', name: 'Diamond', color: '#8fc9ff', glow: 'rgba(143,201,255,0.35)' },
  { id: 'crimson', name: 'Crimson', color: '#e54858', glow: 'rgba(229,72,88,0.4)' },
  { id: 'mythic', name: 'Mythic', color: '#f0a6ff', glow: 'rgba(240,166,255,0.35)' },
];

export function rankForLevel(level: number): RankTier {
  if (level >= 50) return RANK_TIERS[6];
  if (level >= 30) return RANK_TIERS[5];
  if (level >= 20) return RANK_TIERS[4];
  if (level >= 15) return RANK_TIERS[3];
  if (level >= 10) return RANK_TIERS[2];
  if (level >= 5) return RANK_TIERS[1];
  return RANK_TIERS[0];
}

const PROFILE_SEED: PlayerProfile = {
  id: 'p_demo_you',
  username: 'sketchfox',
  displayName: 'Sketch Fox',
  avatar: 'fox',
  avatarFrame: 'gold',
  background: 'crimson-halo',
  bio: 'Doodler of curious creatures. I draw with my left hand and guess with my right.',
  country: 'MA',
  joinedAt: '2025-03-14',
  level: 12,
  xp: 5600,
  points: 12840,
  matches: 87,
  wins: 31,
  bestScore: 420,
  streak: 3,
  bestStreak: 7,
  favoriteCategories: ['animals', 'food', 'culture'],
  achievements: ['first-game', 'first-win', 'fast-guesser', 'daily-player', 'social-player'],
  privacy: 'public',
  role: 'admin',
};

const SETTINGS_SEED: UserSettings = {
  language: 'en',
  sound: true,
  music: true,
  notifications: true,
  reducedMotion: false,
  highContrast: false,
  theme: 'crimson',
};

const FRIENDS_SEED: Friend[] = [
  { id: 'f1', username: 'nova', displayName: 'Nova Lin', avatar: 'owl', level: 18, online: true, status: 'In a room', country: 'FR' },
  { id: 'f2', username: 'kito', displayName: 'Kito Benali', avatar: 'cat', level: 9, online: true, status: 'Browsing rooms', country: 'MA' },
  { id: 'f3', username: 'lumi', displayName: 'Lumi Sato', avatar: 'ghost', level: 24, online: false, status: 'Last seen 2h ago', country: 'JP' },
  { id: 'f4', username: 'zaid', displayName: 'Zaid Haddad', avatar: 'robot', level: 15, online: true, status: 'Practising', country: 'AE' },
  { id: 'f5', username: 'mina', displayName: 'Mina Costa', avatar: 'blob', level: 7, online: false, status: 'Last seen yesterday', country: 'BR' },
  { id: 'f6', username: 'pixel', displayName: 'Pixel Amrani', avatar: 'frog', level: 21, online: true, status: 'In a room', country: 'MA' },
];

const REQUESTS_SEED: FriendRequest[] = [
  { id: 'r1', username: 'sora', displayName: 'Sora Idrissi', avatar: 'lion', level: 11, direction: 'in', sentAt: '2h ago' },
  { id: 'r2', username: 'wren', displayName: 'Wren Okafor', avatar: 'fox', level: 16, direction: 'in', sentAt: '1d ago' },
  { id: 'r3', username: 'ami', displayName: 'Ami Tanaka', avatar: 'owl', level: 4, direction: 'out', sentAt: '3d ago' },
];

const HISTORY_SEED: MatchRecord[] = [
  { id: 'h1', date: '2026-12-20', room: 'Crimson Canvas', mode: 'practice', players: 4, points: 310, place: 1, won: true, rounds: 3 },
  { id: 'h2', date: '2026-12-19', room: 'Darija Nights', mode: 'multiplayer', players: 8, points: 245, place: 2, won: false, rounds: 4 },
  { id: 'h3', date: '2026-12-18', room: 'Paris Quickdraw', mode: 'multiplayer', players: 6, points: 280, place: 1, won: true, rounds: 3 },
  { id: 'h4', date: '2026-12-17', room: 'Arabic Sketch Club', mode: 'multiplayer', players: 10, points: 190, place: 4, won: false, rounds: 3 },
];

const STORAGE_KEY = 'mimo-draw:v1';

function seed(): Persisted {
  return {
    profile: PROFILE_SEED,
    settings: SETTINGS_SEED,
    friends: FRIENDS_SEED,
    requests: REQUESTS_SEED,
    history: HISTORY_SEED,
    recentRoomCodes: ['K7M2QX', 'DARJ4', 'PARIS9'],
  };
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed();
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    const base = seed();
    return {
      profile: { ...base.profile, ...parsed.profile },
      settings: { ...base.settings, ...parsed.settings },
      friends: parsed.friends ?? base.friends,
      requests: parsed.requests ?? base.requests,
      history: parsed.history ?? base.history,
      recentRoomCodes: parsed.recentRoomCodes ?? base.recentRoomCodes,
    };
  } catch {
    return seed();
  }
}

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface AppStore {
  profile: PlayerProfile;
  settings: UserSettings;
  friends: Friend[];
  requests: FriendRequest[];
  history: MatchRecord[];
  recentRoomCodes: string[];
  lang: UiLanguage;
  dir: 'ltr' | 'rtl';
  t: (key: CommonKey) => string;
  tr: (en: string, fr: string, ar: string) => string;
  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone']) => void;
  updateProfile: (patch: Partial<PlayerProfile>) => void;
  updateSettings: (patch: Partial<UserSettings>) => void;
  addXp: (amount: number) => void;
  recordMatch: (record: Omit<MatchRecord, 'id' | 'date'>, extras?: { perfect?: boolean; fast?: boolean; drawerPoints?: number }) => void;
  unlockAchievement: (id: string) => void;
  sendFriendRequest: (username: string) => void;
  acceptRequest: (id: string) => void;
  rejectRequest: (id: string) => void;
  removeFriend: (id: string) => void;
  rememberRoom: (code: string) => void;
  resetDemo: () => void;
  pendingRoom: PendingRoom | null;
  setPendingRoom: (room: PendingRoom | null) => void;
  go: (path: string) => void;
}

const AppContext = createContext<AppStore | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Persisted>(load);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pendingRoom, setPendingRoom] = useState<PendingRoom | null>(null);
  const toastId = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* storage can be unavailable in private modes */
    }
  }, [data]);

  const lang = data.settings.language;
  const dir = dirFor(lang);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.documentElement.dataset.reduceMotion = String(data.settings.reducedMotion);
    document.documentElement.dataset.contrast = data.settings.highContrast ? 'high' : 'normal';
    document.documentElement.dataset.theme = data.settings.theme;
  }, [lang, dir, data.settings.reducedMotion, data.settings.highContrast, data.settings.theme]);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info') => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((item) => item.id !== id)), 3600);
  }, []);

  const unlock = useCallback((id: string) => {
    setData((prev) => {
      if (prev.profile.achievements.includes(id)) return prev;
      return { ...prev, profile: { ...prev.profile, achievements: [...prev.profile.achievements, id] } };
    });
  }, []);

  const unlockAchievement = useCallback((id: string) => {
    unlock(id);
    toast(translate('en', 'achievements') + ': ' + id.replace(/-/g, ' '), 'success');
  }, [unlock, toast]);

  const addXp = useCallback((amount: number) => {
    setData((prev) => {
      const xp = Math.max(0, prev.profile.xp + amount);
      const level = levelProgress(xp).level;
      return { ...prev, profile: { ...prev.profile, xp, level } };
    });
  }, []);

  const recordMatch = useCallback<AppStore['recordMatch']>((record, extras) => {
    setData((prev) => {
      const p = prev.profile;
      const won = record.place === 1;
      const streak = won ? p.streak + 1 : 0;
      const xp = p.xp + 45 + Math.round(record.points / 4);
      const profile: PlayerProfile = {
        ...p,
        xp,
        level: levelProgress(xp).level,
        points: p.points + record.points,
        matches: p.matches + 1,
        wins: p.wins + (won ? 1 : 0),
        bestScore: Math.max(p.bestScore, record.points),
        streak,
        bestStreak: Math.max(p.bestStreak, streak),
      };
      const unlocked = new Set(profile.achievements);
      if (profile.matches >= 1) unlocked.add('first-game');
      if (profile.wins >= 1) unlocked.add('first-win');
      if (profile.streak >= 3) unlocked.add('winning-streak');
      if (profile.wins >= 25) unlocked.add('tournament-champion');
      if (extras?.perfect) unlocked.add('perfect-round');
      if (extras?.fast) unlocked.add('fast-guesser');
      if ((extras?.drawerPoints ?? 0) >= 150) unlocked.add('master-artist');
      profile.achievements = [...unlocked];
      return {
        ...prev,
        profile,
        history: [
          { ...record, id: `m_${Date.now()}`, date: new Date().toISOString().slice(0, 10) },
          ...prev.history,
        ].slice(0, 40),
      };
    });
  }, []);

  const updateProfile = useCallback((patch: Partial<PlayerProfile>) => {
    setData((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }));
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  }, []);

  const sendFriendRequest = useCallback((username: string) => {
    setData((prev) => {
      if (!username.trim()) return prev;
      const existing = prev.friends.find((f) => f.username === username.toLowerCase());
      if (existing) return prev;
      const request: FriendRequest = {
        id: `req_${Date.now()}`,
        username: username.trim().toLowerCase(),
        displayName: username.trim(),
        avatar: 'blob',
        level: 1,
        direction: 'out',
        sentAt: 'just now',
      };
      return { ...prev, requests: [request, ...prev.requests] };
    });
    toast('Friend request sent', 'success');
  }, [toast]);

  const acceptRequest = useCallback((id: string) => {
    setData((prev) => {
      const request = prev.requests.find((r) => r.id === id);
      if (!request) return prev;
      const friend: Friend = {
        id: `f_${request.id}`,
        username: request.username,
        displayName: request.displayName,
        avatar: request.avatar,
        level: request.level,
        online: true,
        status: 'Just added',
        country: '—',
      };
      return {
        ...prev,
        requests: prev.requests.filter((r) => r.id !== id),
        friends: [friend, ...prev.friends],
      };
    });
    toast('Friend added', 'success');
  }, [toast]);

  const rejectRequest = useCallback((id: string) => {
    setData((prev) => ({ ...prev, requests: prev.requests.filter((r) => r.id !== id) }));
  }, []);

  const removeFriend = useCallback((id: string) => {
    setData((prev) => ({ ...prev, friends: prev.friends.filter((f) => f.id !== id) }));
    toast('Friend removed');
  }, [toast]);

  const rememberRoom = useCallback((code: string) => {
    setData((prev) => ({
      ...prev,
      recentRoomCodes: [code, ...prev.recentRoomCodes.filter((c) => c !== code)].slice(0, 6),
    }));
  }, []);

  const resetDemo = useCallback(() => {
    setData(seed());
    toast('Demo data reset', 'success');
  }, [toast]);

  const go = useCallback((path: string) => navigate(path), []);

  const value = useMemo<AppStore>(() => ({
    profile: data.profile,
    settings: data.settings,
    friends: data.friends,
    requests: data.requests,
    history: data.history,
    recentRoomCodes: data.recentRoomCodes,
    lang,
    dir,
    t: (key) => translate(lang, key),
    tr: (en, fr, ar) => tri(lang, en, fr, ar),
    toasts,
    toast,
    updateProfile,
    updateSettings,
    addXp,
    recordMatch,
    unlockAchievement,
    sendFriendRequest,
    acceptRequest,
    rejectRequest,
    removeFriend,
    rememberRoom,
    resetDemo,
    pendingRoom,
    setPendingRoom,
    go,
  }), [data, lang, dir, toasts, toast, updateProfile, updateSettings, addXp, recordMatch, unlockAchievement, sendFriendRequest, acceptRequest, rejectRequest, removeFriend, rememberRoom, resetDemo, pendingRoom, go]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppStore {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
