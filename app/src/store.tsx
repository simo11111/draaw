import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dirFor, t as translate, tri, type CommonKey, type UiLanguage } from './i18n';
import { navigate } from './router';
import {
  cancelCloudRequest,
  fetchCloudMatches,
  fetchCloudProfile,
  fetchCloudSettings,
  fetchCloudSocial,
  removeCloudFriendship,
  respondCloudRequest,
  saveCloudProfile,
  saveCloudSettings,
  sendCloudFriendRequest,
  subscribeToSocial,
  supabase,
  type CloudMatchRow,
  type CloudProfile,
  type CloudProfilePatch,
  type CloudRequest,
  type CloudSettings,
} from './lib/supabase';

export interface PlayerProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarUrl?: string;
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
  userId?: string;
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
  cloudId?: string;
  userId?: string;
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

const CLOUD_FRAMES = ['none', 'bronze', 'silver', 'gold', 'crimson'] as const;
const CLOUD_PRIVACIES = ['public', 'friends', 'private'] as const;

/**
 * Merges a database profile into the local view. Only fields the database owns
 * are replaced; cosmetic local choices (background, favourite categories) stay.
 */
export function mergeCloudProfile(prev: PlayerProfile, cloud: CloudProfile): PlayerProfile {
  return {
    ...prev,
    id: cloud.id,
    username: cloud.username,
    displayName: cloud.display_name,
    avatar: cloud.avatar_seed || prev.avatar,
    avatarUrl: cloud.avatar_url ?? undefined,
    avatarFrame: (CLOUD_FRAMES as readonly string[]).includes(cloud.avatar_frame)
      ? (cloud.avatar_frame as PlayerProfile['avatarFrame'])
      : prev.avatarFrame,
    country: cloud.country ?? prev.country,
    bio: cloud.bio ?? prev.bio,
    privacy: (CLOUD_PRIVACIES as readonly string[]).includes(cloud.privacy)
      ? (cloud.privacy as PlayerProfile['privacy'])
      : prev.privacy,
    role: cloud.role === 'admin' ? 'admin' : 'player',
    joinedAt: cloud.created_at ? cloud.created_at.slice(0, 10) : prev.joinedAt,
    level: cloud.level,
    xp: cloud.xp,
    points: cloud.points,
    matches: cloud.player_statistics?.matches ?? prev.matches,
    wins: cloud.player_statistics?.wins ?? prev.wins,
    bestScore: cloud.player_statistics?.best_score ?? prev.bestScore,
    streak: cloud.player_statistics?.current_streak ?? prev.streak,
    bestStreak: cloud.player_statistics?.best_streak ?? prev.bestStreak,
    achievements: cloud.player_achievements?.map((row) => row.achievement_id) ?? prev.achievements,
  };
}

export function mergeCloudSettings(prev: UserSettings, cloud: CloudSettings): UserSettings {
  return {
    ...prev,
    language: cloud.language,
    sound: cloud.sound,
    music: cloud.music,
    notifications: cloud.notifications,
    reducedMotion: cloud.reduced_motion,
    highContrast: cloud.high_contrast,
    theme: cloud.theme,
  };
}

function settingsToCloud(patch: Partial<UserSettings>): Partial<CloudSettings> {
  const out: Partial<CloudSettings> = {};
  if (patch.language !== undefined) out.language = patch.language;
  if (patch.sound !== undefined) out.sound = patch.sound;
  if (patch.music !== undefined) out.music = patch.music;
  if (patch.notifications !== undefined) out.notifications = patch.notifications;
  if (patch.reducedMotion !== undefined) out.reduced_motion = patch.reducedMotion;
  if (patch.highContrast !== undefined) out.high_contrast = patch.highContrast;
  if (patch.theme !== undefined) out.theme = patch.theme;
  return out;
}

function matchRowsToHistory(rows: CloudMatchRow[]): MatchRecord[] {
  return rows.map((row) => ({
    id: row.matches?.id ?? row.match_id,
    date: (row.matches?.finished_at ?? '').slice(0, 10),
    room: row.matches?.settings?.name ?? `Room ${row.matches?.room_code ?? ''}`,
    mode: 'multiplayer' as const,
    players: 0,
    points: row.score,
    place: row.place,
    won: row.place === 1,
    rounds: row.matches?.total_rounds ?? 3,
  }));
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
  cloudUser: { id: string; email?: string } | null;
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
  refreshCloudProfile: () => void;
  go: (path: string) => void;
}

const AppContext = createContext<AppStore | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Persisted>(load);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pendingRoom, setPendingRoom] = useState<PendingRoom | null>(null);
  const [cloudUser, setCloudUser] = useState<{ id: string; email?: string } | null>(null);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const localProfileRef = useRef<PlayerProfile | null>(null);
  const toastId = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* storage can be unavailable in private modes */
    }
  }, [data]);

  // ---------------------------------------------------------------- cloud account
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    const applySession = async (session: { user: { id: string; email?: string } } | null) => {
      if (cancelled) return;
      if (!session) {
        setCloudUser(null);
        if (localProfileRef.current) {
          const local = localProfileRef.current;
          localProfileRef.current = null;
          setData((prev) => ({ ...prev, profile: local }));
        }
        return;
      }
      setCloudUser({ id: session.user.id, email: session.user.email });
      const [cloud, cloudSettings, cloudMatches] = await Promise.all([
        fetchCloudProfile(session.user.id),
        fetchCloudSettings(session.user.id),
        fetchCloudMatches(session.user.id),
      ]);
      if (cancelled) return;
      setData((prev) => {
        if (!localProfileRef.current) localProfileRef.current = prev.profile;
        return {
          ...prev,
          profile: cloud ? mergeCloudProfile(prev.profile, cloud) : prev.profile,
          settings: cloudSettings ? mergeCloudSettings(prev.settings, cloudSettings) : prev.settings,
          history: cloudMatches?.length ? matchRowsToHistory(cloudMatches) : prev.history,
        };
      });
    };
    void supabase.auth.getSession().then(({ data: sessionData }) => applySession(sessionData.session));
    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      // A password-reset link signs the player in temporarily: send them to
      // the settings page where they can choose a new password.
      if (event === 'PASSWORD_RECOVERY') window.location.hash = '/settings';
      void applySession(session);
    });
    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
    };
  }, []);

  /** Re-reads the signed-in player's profile and match history from the server. */
  const refreshCloudProfile = useCallback(() => {
    const userId = cloudUser?.id;
    if (!supabase || !userId) return;
    void (async () => {
      const [cloud, cloudMatches] = await Promise.all([fetchCloudProfile(userId), fetchCloudMatches(userId)]);
      setData((prev) => ({
        ...prev,
        profile: cloud ? mergeCloudProfile(prev.profile, cloud) : prev.profile,
        history: cloudMatches?.length ? matchRowsToHistory(cloudMatches) : prev.history,
      }));
    })();
  }, [cloudUser?.id]);

  // Real friends and requests for a signed-in account, refreshed by Realtime.
  useEffect(() => {
    const userId = cloudUser?.id;
    if (!supabase || !userId) return;
    let cancelled = false;
    const load = async () => {
      const social = await fetchCloudSocial(userId);
      if (cancelled || !social) return;
      const friends: Friend[] = social.friends.map((player) => ({
        id: player.id,
        userId: player.id,
        username: player.username,
        displayName: player.display_name,
        avatar: player.avatar_seed,
        level: player.level,
        online: false,
        status: 'Friend',
        country: player.country ?? '—',
      }));
      const mapRequest = (request: CloudRequest, direction: 'in' | 'out'): FriendRequest => ({
        id: `cloud_${request.id}`,
        cloudId: request.id,
        userId: request.profile.id,
        username: request.profile.username,
        displayName: request.profile.display_name,
        avatar: request.profile.avatar_seed,
        level: request.profile.level,
        direction,
        sentAt: new Date(request.createdAt).toLocaleDateString(),
      });
      setData((prev) => ({
        ...prev,
        friends,
        requests: [
          ...social.incoming.map((request) => mapRequest(request, 'in')),
          ...social.outgoing.map((request) => mapRequest(request, 'out')),
        ],
      }));
    };
    void load();
    const unsubscribe = subscribeToSocial(userId, () => {
      void load();
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [cloudUser?.id]);

  // Presence: who of my friends is online right now.
  useEffect(() => {
    if (!supabase || !cloudUser) return;
    const client = supabase;
    const channel = client.channel('mimo-online', { config: { presence: { key: cloudUser.id } } });
    channel.on('presence', { event: 'sync' }, () => {
      setOnlineIds(new Set(Object.keys(channel.presenceState())));
    });
    void channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') void channel.track({ online_at: new Date().toISOString() });
    });
    return () => {
      void client.removeChannel(channel);
    };
  }, [cloudUser?.id]);

  useEffect(() => {
    setData((prev) => {
      let changed = false;
      const friends = prev.friends.map((friend) => {
        if (!friend.userId) return friend;
        const online = onlineIds.has(friend.userId);
        if (online === friend.online) return friend;
        changed = true;
        return { ...friend, online };
      });
      return changed ? { ...prev, friends } : prev;
    });
  }, [onlineIds]);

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
    if (!supabase || !cloudUser) return;
    const cloud: CloudProfilePatch = {};
    if (patch.displayName !== undefined) cloud.display_name = patch.displayName;
    if (patch.avatar !== undefined) cloud.avatar_seed = patch.avatar;
    if (patch.avatarUrl !== undefined) cloud.avatar_url = patch.avatarUrl;
    if (patch.avatarFrame !== undefined) cloud.avatar_frame = patch.avatarFrame;
    if (patch.country !== undefined) cloud.country = patch.country;
    if (patch.bio !== undefined) cloud.bio = patch.bio;
    if (patch.privacy !== undefined) cloud.privacy = patch.privacy;
    if (Object.keys(cloud).length) {
      void saveCloudProfile(cloud).then(({ error }) => {
        if (error) toast(error, 'error');
      });
    }
  }, [cloudUser, toast]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    if (!supabase || !cloudUser) return;
    const cloudPatch = settingsToCloud(patch);
    if (!Object.keys(cloudPatch).length) return;
    void saveCloudSettings(cloudPatch).then(({ error }) => {
      if (error) toast(error, 'error');
    });
  }, [cloudUser, toast]);

  const sendFriendRequest = useCallback((username: string) => {
    const clean = username.trim().toLowerCase();
    if (!clean) return;
    const request: FriendRequest = {
      id: `req_${Date.now()}`,
      username: clean,
      displayName: username.trim(),
      avatar: 'blob',
      level: 1,
      direction: 'out',
      sentAt: 'just now',
    };
    setData((prev) => {
      if (prev.friends.some((friend) => friend.username === clean)) return prev;
      if (prev.requests.some((item) => item.username === clean && item.direction === 'out')) return prev;
      return { ...prev, requests: [request, ...prev.requests] };
    });
    if (supabase && cloudUser) {
      void sendCloudFriendRequest(clean).then(({ error }) => {
        if (!error) {
          toast('Friend request sent', 'success');
          return;
        }
        setData((prev) => ({ ...prev, requests: prev.requests.filter((item) => item.id !== request.id) }));
        toast(error, 'error');
      });
    } else {
      toast('Friend request sent', 'success');
    }
  }, [toast, cloudUser]);

  const acceptRequest = useCallback((id: string) => {
    const request = data.requests.find((item) => item.id === id);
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
    if (request?.cloudId && request.userId && request.direction === 'in' && cloudUser) {
      void respondCloudRequest(request.cloudId, request.userId, cloudUser.id, true).then(({ error }) => {
        if (error) toast(error, 'error');
      });
    }
  }, [toast, data.requests, cloudUser]);

  const rejectRequest = useCallback((id: string) => {
    const request = data.requests.find((item) => item.id === id);
    setData((prev) => ({ ...prev, requests: prev.requests.filter((r) => r.id !== id) }));
    if (request?.cloudId && cloudUser) {
      if (request.direction === 'out') {
        void cancelCloudRequest(request.cloudId).then(({ error }) => {
          if (error) toast(error, 'error');
        });
      } else if (request.userId) {
        void respondCloudRequest(request.cloudId, request.userId, cloudUser.id, false).then(({ error }) => {
          if (error) toast(error, 'error');
        });
      }
    }
  }, [data.requests, cloudUser, toast]);

  const removeFriend = useCallback((id: string) => {
    const friend = data.friends.find((item) => item.id === id);
    setData((prev) => ({ ...prev, friends: prev.friends.filter((f) => f.id !== id) }));
    toast('Friend removed');
    if (friend?.userId && cloudUser) {
      void removeCloudFriendship(friend.userId).then(({ error }) => {
        if (error) toast(error, 'error');
      });
    }
  }, [toast, data.friends, cloudUser]);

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
    cloudUser,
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
    refreshCloudProfile,
    go,
  }), [data, cloudUser, lang, dir, toasts, toast, updateProfile, updateSettings, addXp, recordMatch, unlockAchievement, sendFriendRequest, acceptRequest, rejectRequest, removeFriend, rememberRoom, resetDemo, pendingRoom, refreshCloudProfile, go]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppStore {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
