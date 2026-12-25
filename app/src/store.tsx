import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dirFor, t as translate, tri, type CommonKey, type UiLanguage } from './i18n';
import { navigate } from './router';
import { normalizeCountryCode } from './lib/countries';
import { SESSION_EXPIRED_MESSAGE, sessionIsExpired } from './lib/session';
import { DEFAULT_SOUND_VOLUMES, installAudioUnlock, type SoundVolumes } from './lib/audio';
import { ACHIEVEMENTS } from './data/demo';
import type { AchievementCelebrationData } from './components/ui';
import {
  cancelCloudRequest,
  deleteCloudRoomInvite,
  dismissCloudRoomInvite,
  fetchCloudMatches,
  fetchCloudProfile,
  fetchCloudSettings,
  fetchCloudSocial,
  fetchProfileByUsername,
  findPlayerByUsername,
  fetchRoomInvites,
  removeCloudFriendship,
  respondCloudRequest,
  saveCloudProfile,
  saveCloudSettings,
  sendCloudFriendRequest,
  sendCloudFriendRequestById,
  sendCloudRoomInvite,
  signOutCloud,
  subscribeToSocial,
  supabase,
  type CloudMatchRow,
  type CloudProfile,
  type CloudProfilePatch,
  type CloudRequest,
  type CloudRoomInvite,
  type CloudSettings,
} from './lib/supabase';

export interface PlayerProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarUrl?: string;
  /** Mascot background colour id (see AVATAR_BACKGROUNDS). */
  avatarColor?: string;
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
  /** Per-group effect volumes (game feedback, social, drawing tools). */
  soundVolumes: SoundVolumes;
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
  avatarUrl?: string;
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

export interface RoomInvite {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  roomCode: string;
  roomName: string;
  createdAt: string;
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
  /** Turns played in the match (stored as total_rounds in the database). */
  turns: number;
}

export interface PendingRoom {
  name: string;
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
    avatarColor: cloud.avatar_color ?? prev.avatarColor,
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

/**
 * One card per person. A just-accepted request can add an optimistic friend
 * while the database list already contains the same player (one entry online,
 * one offline); this keeps the richest entry and merges the online state.
 */
export function dedupeFriends(friends: Friend[]): Friend[] {
  const result: Friend[] = [];
  const indexByKey = new Map<string, number>();
  const keysFor = (friend: Friend) => [
    `n:${friend.username.toLowerCase()}`,
    ...(friend.userId ? [`u:${friend.userId}`] : []),
  ];
  for (const friend of friends) {
    const keys = keysFor(friend);
    const existingIndex = keys.map((key) => indexByKey.get(key)).find((index) => index !== undefined);
    if (existingIndex === undefined) {
      const index = result.length;
      result.push(friend);
      for (const key of keys) indexByKey.set(key, index);
      continue;
    }
    const existing = result[existingIndex];
    const merged: Friend = {
      ...existing,
      ...friend,
      id: existing.userId ? existing.id : friend.userId ? friend.id : existing.id,
      userId: existing.userId ?? friend.userId,
      online: existing.online || friend.online,
      level: Math.max(existing.level, friend.level),
      avatar: friend.userId ? friend.avatar : existing.avatar,
      avatarUrl: friend.userId ? (friend.avatarUrl ?? existing.avatarUrl) : (existing.avatarUrl ?? friend.avatarUrl),
      status: friend.userId ? friend.status : existing.status,
    };
    result[existingIndex] = merged;
    for (const key of keysFor(merged)) indexByKey.set(key, existingIndex);
  }
  return result;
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
    turns: row.matches?.total_rounds ?? 0,
  }));
}

function mapRoomInvite(invite: CloudRoomInvite): RoomInvite {
  return {
    id: invite.id,
    senderId: invite.sender.id,
    senderName: invite.sender.display_name || invite.sender.username,
    senderAvatar: invite.sender.avatar_seed,
    roomCode: invite.roomCode,
    roomName: invite.roomName,
    createdAt: invite.createdAt,
  };
}

const PROFILE_SEED: PlayerProfile = {
  id: `guest_${crypto.randomUUID()}`,
  username: 'player',
  displayName: 'Player',
  avatar: 'fox',
  avatarFrame: 'none',
  background: 'crimson-halo',
  bio: '',
  country: '',
  joinedAt: new Date().toISOString().slice(0, 10),
  level: 1,
  xp: 0,
  points: 0,
  matches: 0,
  wins: 0,
  bestScore: 0,
  streak: 0,
  bestStreak: 0,
  favoriteCategories: [],
  achievements: [],
  privacy: 'public',
  role: 'player',
};

const SETTINGS_SEED: UserSettings = {
  language: 'en',
  sound: true,
  soundVolumes: DEFAULT_SOUND_VOLUMES,
  music: true,
  notifications: true,
  reducedMotion: false,
  highContrast: false,
  theme: 'crimson',
};

const STORAGE_KEY = 'mimo-draw:v2';
const GUEST_KEY = 'mimo-draw:guest';

function readGuest(): boolean {
  try {
    return sessionStorage.getItem(GUEST_KEY) === '1';
  } catch {
    return false;
  }
}

function writeGuest(value: boolean): void {
  try {
    if (value) sessionStorage.setItem(GUEST_KEY, '1');
    else sessionStorage.removeItem(GUEST_KEY);
  } catch {
    /* storage can be unavailable in private modes */
  }
}

function seed(): Persisted {
  return {
    profile: PROFILE_SEED,
    settings: SETTINGS_SEED,
    friends: [],
    requests: [],
    history: [],
    recentRoomCodes: [],
  };
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed();
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    const base = seed();
    return {
      profile: parsed.profile?.id === 'p_demo_you' ? base.profile : { ...base.profile, ...parsed.profile },
      settings: {
        ...base.settings,
        ...parsed.settings,
        soundVolumes: { ...base.settings.soundVolumes, ...(parsed.settings?.soundVolumes ?? {}) },
      },
      friends: parsed.profile?.id === 'p_demo_you' ? [] : (parsed.friends ?? []),
      requests: parsed.profile?.id === 'p_demo_you' ? [] : (parsed.requests ?? []),
      history: parsed.profile?.id === 'p_demo_you' ? [] : (parsed.history ?? []),
      recentRoomCodes: parsed.profile?.id === 'p_demo_you' ? [] : (parsed.recentRoomCodes ?? []),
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
  roomInvites: RoomInvite[];
  history: MatchRecord[];
  recentRoomCodes: string[];
  cloudUser: { id: string; email?: string } | null;
  /** False until the saved auth session has been checked. */
  authReady: boolean;
  /** Set when a saved session expired and the player must sign in again. */
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  /** True when the invite table is unreachable (database update pending). */
  roomInvitesError: boolean;
  /** True when the visitor chose to play without an account. */
  isGuest: boolean;
  continueAsGuest: () => void;
  signOut: () => void;
  lang: UiLanguage;
  dir: 'ltr' | 'rtl';
  t: (key: CommonKey) => string;
  tr: (en: string, fr: string, ar: string) => string;
  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone']) => void;
  achievementCelebration: AchievementCelebrationData | null;
  dismissAchievementCelebration: () => void;
  updateProfile: (patch: Partial<PlayerProfile>) => void;
  /** Validates, checks uniqueness and saves a new username (profile, friends, room). */
  changeUsername: (username: string) => Promise<string | null>;
  updateSettings: (patch: Partial<UserSettings>) => void;
  addXp: (amount: number) => void;
  recordMatch: (record: Omit<MatchRecord, 'id' | 'date'>, extras?: { perfect?: boolean; fast?: boolean; drawerPoints?: number }) => void;
  unlockAchievement: (id: string) => void;
  sendFriendRequest: (username: string) => void;
  /** Sends a request straight to a known account id (for example from a game room). */
  sendFriendRequestToId: (userId: string) => void;
  acceptRequest: (id: string) => void;
  rejectRequest: (id: string) => void;
  removeFriend: (id: string) => void;
  sendRoomInvite: (friend: Friend, code: string, roomName?: string) => void;
  dismissInvite: (id: string) => void;
  joinInvite: (invite: RoomInvite) => void;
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
  const [achievementCelebration, setAchievementCelebration] = useState<AchievementCelebrationData | null>(null);
  const celebrationQueue = useRef<AchievementCelebrationData[]>([]);
  const [pendingRoom, setPendingRoom] = useState<PendingRoom | null>(null);
  const [roomInvites, setRoomInvites] = useState<RoomInvite[]>([]);
  const [roomInvitesError, setRoomInvitesError] = useState(false);
  const [cloudUser, setCloudUser] = useState<{ id: string; email?: string } | null>(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [isGuest, setIsGuest] = useState(readGuest);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const onlineIdsRef = useRef<Set<string>>(new Set());
  const signingOutRef = useRef(false);
  const localProfileRef = useRef<PlayerProfile | null>(null);
  const toastId = useRef(0);
  const profileRef = useRef(data.profile);
  profileRef.current = data.profile;

  /**
   * A cloud write refused because there is no signed-in user means the local
   * session is dead. Instead of a toast the player cannot act on, drop the
   * session and show the sign-in screen - signing in again loads everything.
   */
  const endDeadSession = useCallback(() => {
    setSessionNotice(SESSION_EXPIRED_MESSAGE);
    setIsGuest(false);
    writeGuest(false);
    if (supabase) void supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      /* storage can be unavailable in private modes */
    }
  }, [data]);

  // Browsers keep audio suspended until the first real gesture.
  useEffect(() => installAudioUnlock(), []);

  // ---------------------------------------------------------------- cloud account
  const hadSessionRef = useRef(false);
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    let cancelled = false;
    // supabase-js can drop an unrefreshable token before getSession resolves;
    // remember whether one was stored so the player still gets a clear reason.
    let hadStoredSession = false;
    try {
      hadStoredSession = Object.keys(window.localStorage).some((key) => /^sb-.*-auth-token(\.\d+)?$/.test(key));
    } catch {
      /* storage can be unavailable in private modes */
    }

    const expireSession = async () => {
      if (cancelled) return;
      setSessionNotice(SESSION_EXPIRED_MESSAGE);
      hadSessionRef.current = false;
      try {
        // Local scope: no network round-trip is needed to forget a dead token.
        await client.auth.signOut({ scope: 'local' });
      } catch {
        /* already signed out */
      }
    };

    const applySession = async (session: { user: { id: string; email?: string } } | null) => {
      if (cancelled) return;
      if (!session) {
        setCloudUser(null);
        setRoomInvites([]);
        if (localProfileRef.current) {
          const local = localProfileRef.current;
          localProfileRef.current = null;
          setData((prev) => ({ ...prev, profile: local }));
        }
        return;
      }
      hadSessionRef.current = true;
      setIsGuest(false);
      writeGuest(false);
      setSessionNotice(null);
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

    void (async () => {
      try {
        const { data: sessionData, error } = await client.auth.getSession();
        if (cancelled) return;
        if (error) {
          await expireSession();
          return;
        }
        if (!sessionData.session) {
          if (hadStoredSession) setSessionNotice(SESSION_EXPIRED_MESSAGE);
          await applySession(null);
          return;
        }
        if (sessionIsExpired(sessionData.session)) {
          const { data: refreshed, error: refreshError } = await client.auth.refreshSession();
          if (refreshError || !refreshed.session) {
            await expireSession();
            return;
          }
          await applySession(refreshed.session);
          return;
        }
        await applySession(sessionData.session);
      } catch {
        await expireSession();
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    })();

    const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
      // A password-reset link signs the player in temporarily: send them to
      // the settings page where they can choose a new password.
      if (event === 'PASSWORD_RECOVERY') window.location.hash = '/settings';
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') setSessionNotice(null);
      if (event === 'SIGNED_OUT') {
        const hadSession = hadSessionRef.current;
        hadSessionRef.current = false;
        setIsGuest(false);
        writeGuest(false);
        if (signingOutRef.current) setSessionNotice(null);
        else if (hadSession) setSessionNotice(SESSION_EXPIRED_MESSAGE);
      }
      // Defer: touching the Supabase client inside this callback can deadlock it.
      window.setTimeout(() => {
        if (!cancelled) void applySession(session);
      }, 0);
    });
    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Watchdog: a token that expires while the tab is open is refreshed once,
  // and a failed refresh ends the session cleanly instead of half-logged-in.
  useEffect(() => {
    const client = supabase;
    if (!client || !cloudUser) return;
    let cancelled = false;
    const check = async () => {
      const { data } = await client.auth.getSession();
      if (cancelled) return;
      if (!data.session || sessionIsExpired(data.session)) {
        const { data: refreshed, error } = await client.auth.refreshSession();
        if (cancelled) return;
        if (error || !refreshed.session) {
          setSessionNotice(SESSION_EXPIRED_MESSAGE);
          try {
            await client.auth.signOut({ scope: 'local' });
          } catch {
            /* already gone */
          }
        }
      }
    };
    const timer = window.setInterval(() => void check(), 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [cloudUser?.id]);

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

  // Real friends, requests and invites for a signed-in account. Realtime
  // pushes changes; a one-second refresh is the fallback for deployments
  // where Realtime is unavailable. State is only replaced when something
  // actually changed, so a poll never re-renders (or flickers) the page.
  useEffect(() => {
    const userId = cloudUser?.id;
    if (!supabase || !userId) return;
    let cancelled = false;
    let busy = false;
    let signature = '';
    let invitesSignature = '';
    const load = async () => {
      if (cancelled || busy) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      busy = true;
      try {
        const [social, invites] = await Promise.all([fetchCloudSocial(userId), fetchRoomInvites(userId)]);
        if (cancelled) return;
        if (invites) {
          const mapped = invites.map(mapRoomInvite);
          const next = JSON.stringify(mapped.map((invite) => [invite.id, invite.senderName, invite.senderAvatar, invite.roomCode, invite.roomName, invite.createdAt]));
          if (next !== invitesSignature) {
            invitesSignature = next;
            setRoomInvites(mapped);
          }
          setRoomInvitesError(false);
        } else {
          setRoomInvitesError(true);
        }
        if (!social) return;
        const friends: Friend[] = social.friends.map((player) => ({
          id: player.id,
          userId: player.id,
          username: player.username,
          displayName: player.display_name,
          avatar: player.avatar_seed,
          level: player.level,
          online: false,
          status: 'Online',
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
        const requests = [
          ...social.incoming.map((request) => mapRequest(request, 'in')),
          ...social.outgoing.map((request) => mapRequest(request, 'out')),
        ];
        const next = JSON.stringify({
          friends: friends.map((friend) => [friend.userId, friend.username, friend.displayName, friend.avatar, friend.level, friend.country]),
          requests: requests.map((request) => [request.id, request.userId, request.username, request.displayName, request.avatar, request.level, request.direction]),
        });
        if (next === signature) return;
        signature = next;
        setData((prev) => {
          const onlineBefore = new Map(
            prev.friends.filter((friend) => friend.userId).map((friend) => [friend.userId as string, friend.online]),
          );
          return {
            ...prev,
            friends: dedupeFriends(
              friends.map((friend) => ({
                ...friend,
                online: onlineBefore.get(friend.userId ?? '') ?? onlineIdsRef.current.has(friend.userId ?? ''),
              })),
            ),
            requests,
          };
        });
      } finally {
        busy = false;
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const unsubscribe = subscribeToSocial(userId, () => {
      void load();
    });
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubscribe?.();
    };
  }, [cloudUser?.id]);

  // Presence: who of my friends is online right now.
  useEffect(() => {
    if (!supabase || !cloudUser) return;
    const client = supabase;
    const channel = client.channel('mimo-online', { config: { presence: { key: cloudUser.id } } });
    channel.on('presence', { event: 'sync' }, () => {
      const next = new Set(Object.keys(channel.presenceState()));
      onlineIdsRef.current = next;
      setOnlineIds(next);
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

  const dismissAchievementCelebration = useCallback(() => {
    setAchievementCelebration(() => {
      // show next queued celebration, if any
      const next = celebrationQueue.current.shift() ?? null;
      return next;
    });
  }, []);

  const queueAchievementCelebration = useCallback((id: string) => {
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return;
    const payload: AchievementCelebrationData = {
      id: def.id,
      title: def.title,
      desc: def.desc,
      icon: def.icon as AchievementCelebrationData['icon'],
      color: def.color,
      xp: def.xp,
    };
    setAchievementCelebration((current) => {
      if (!current) return payload;
      // avoid duplicates in queue/current
      if (current.id === payload.id || celebrationQueue.current.some((q) => q.id === payload.id)) return current;
      celebrationQueue.current.push(payload);
      return current;
    });
    // play a sound cue (best-effort)
    void (async () => {
      try {
        const { playSound } = await import('./lib/audio');
        playSound('achievement', true);
      } catch { /* ignore */ }
    })();
  }, []);

  const unlockAchievement = useCallback((id: string) => {
    if (profileRef.current.achievements.includes(id)) return;
    setData((prev) => {
      if (prev.profile.achievements.includes(id)) return prev;
      return { ...prev, profile: { ...prev.profile, achievements: [...prev.profile.achievements, id] } };
    });
    queueAchievementCelebration(id);
    toast(translate('en', 'achievements') + ': ' + id.replace(/-/g, ' '), 'success');
  }, [queueAchievementCelebration, toast]);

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
    // The database requires an uppercase ISO-3166 alpha-2 code. Validate here
    // so a bad picker value can never reach it, and normalize what it accepts.
    let normalized = patch;
    if (patch.country !== undefined) {
      const code = normalizeCountryCode(patch.country);
      if (patch.country.trim() && !code) {
        toast('That country is not valid. Pick one from the list.', 'error');
        return;
      }
      normalized = { ...patch, country: code ?? '' };
    }
    if (patch.username !== undefined) {
      const clean = patch.username.trim().toLowerCase();
      if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
        toast('Usernames are 3-20 characters: lowercase letters, numbers and underscores.', 'error');
        return;
      }
      normalized = { ...normalized, username: clean };
    }
    setData((prev) => ({ ...prev, profile: { ...prev.profile, ...normalized } }));
    if (!supabase || !cloudUser) return;
    const cloud: CloudProfilePatch = {};
    if (normalized.username !== undefined) cloud.username = normalized.username;
    if (normalized.displayName !== undefined) cloud.display_name = normalized.displayName;
    if (normalized.avatar !== undefined) cloud.avatar_seed = normalized.avatar;
    if (normalized.avatarUrl !== undefined) cloud.avatar_url = normalized.avatarUrl;
    if (normalized.avatarColor !== undefined) cloud.avatar_color = normalized.avatarColor;
    if (normalized.avatarFrame !== undefined) cloud.avatar_frame = normalized.avatarFrame;
    if (normalized.country !== undefined) cloud.country = normalized.country || null;
    if (normalized.bio !== undefined) cloud.bio = normalized.bio;
    if (normalized.privacy !== undefined) cloud.privacy = normalized.privacy;
    if (Object.keys(cloud).length) {
      void saveCloudProfile(cloud).then(({ error }) => {
        if (!error) return;
        if (/sign in/i.test(error)) {
          endDeadSession();
          return;
        }
        toast(
          error.includes('profiles_country_check')
            ? 'That country code is not accepted. Pick a country from the list.'
            : error,
          'error',
        );
      });
    }
  }, [cloudUser, toast, endDeadSession]);

  /**
   * Changes the username (the public handle, not the display name). It is
   * validated, checked for availability and saved before the local state is
   * updated, so the UI never shows a name the database rejected.
   */
  const changeUsername = useCallback(async (value: string): Promise<string | null> => {
    const clean = value.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
      return 'Usernames are 3-20 characters: lowercase letters, numbers and underscores.';
    }
    if (clean === data.profile.username) return null;
    if (supabase && cloudUser) {
      const taken = (await findPlayerByUsername(clean)) ?? (await fetchProfileByUsername(clean));
      if (taken && taken.id !== cloudUser.id) return 'That username is already taken. Try another one.';
      const { error } = await saveCloudProfile({ username: clean });
      if (error) return error;
      void supabase.auth.updateUser({ data: { username: clean } });
    }
    setData((prev) => ({ ...prev, profile: { ...prev.profile, username: clean } }));
    return null;
  }, [cloudUser, data.profile.username]);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    if (!supabase || !cloudUser) return;
    const cloudPatch = settingsToCloud(patch);
    if (!Object.keys(cloudPatch).length) return;
    void saveCloudSettings(cloudPatch).then(({ error }) => {
      if (!error) return;
      if (/sign in/i.test(error)) {
        endDeadSession();
        return;
      }
      toast(error, 'error');
    });
  }, [cloudUser, toast, endDeadSession]);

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

  const sendFriendRequestToId = useCallback((userId: string) => {
    if (!supabase || !cloudUser) {
      toast('Sign in to add friends.', 'error');
      return;
    }
    if (userId === cloudUser.id) {
      toast('That is your own profile.', 'error');
      return;
    }
    if (data.friends.some((friend) => friend.userId === userId)) {
      toast('You are already friends.', 'info');
      return;
    }
    void sendCloudFriendRequestById(userId).then(({ error }) => {
      toast(error ?? 'Friend request sent', error ? 'error' : 'success');
    });
  }, [cloudUser, data.friends, toast]);

  const acceptRequest = useCallback((id: string) => {
    const request = data.requests.find((item) => item.id === id);
    setData((prev) => {
      const request = prev.requests.find((r) => r.id === id);
      if (!request) return prev;
      const friend: Friend = {
        id: request.userId ?? `f_${request.id}`,
        userId: request.userId,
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
        friends: dedupeFriends([
          friend,
          ...prev.friends.filter((existing) => existing.username !== friend.username && (!friend.userId || existing.userId !== friend.userId)),
        ]),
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

  const sendRoomInvite = useCallback((friend: Friend, code: string, roomName = '') => {
    if (!cloudUser) {
      toast('Sign in to invite friends.', 'error');
      return;
    }
    if (!friend.userId) {
      toast('That friend is still syncing. Try again in a moment.', 'error');
      return;
    }
    const clean = code.trim().toUpperCase();
    if (!clean) {
      toast('Open a room first, then invite a friend.', 'error');
      return;
    }
    void sendCloudRoomInvite(friend.userId, clean, roomName).then(({ error }) => {
      toast(error ?? `Invite sent to ${friend.displayName}`, error ? 'error' : 'success');
    });
  }, [cloudUser, toast]);

  const dismissInvite = useCallback((id: string) => {
    setRoomInvites((prev) => prev.filter((invite) => invite.id !== id));
    if (supabase && cloudUser) void dismissCloudRoomInvite(id);
  }, [cloudUser]);

  const joinInvite = useCallback((invite: RoomInvite) => {
    setRoomInvites((prev) => prev.filter((item) => item.id !== invite.id));
    if (supabase && cloudUser) void deleteCloudRoomInvite(invite.id);
    const language = data.settings.language;
    setPendingRoom({
      name: invite.roomName || `Room ${invite.roomCode}`,
      roundSeconds: 80,
      language: language === 'ar' ? 'ar' : language === 'fr' ? 'fr' : 'en',
      categories: [],
      isPublic: true,
      maxPlayers: 20,
      pointsGoal: 300,
      code: invite.roomCode,
    });
    rememberRoom(invite.roomCode);
    navigate(`/room/${invite.roomCode}`);
  }, [cloudUser, data.settings.language, rememberRoom]);

  const resetDemo = useCallback(() => {
    setData(seed());
    toast('Demo data reset', 'success');
  }, [toast]);

  const go = useCallback((path: string) => navigate(path), []);

  const continueAsGuest = useCallback(() => {
    setIsGuest(true);
    setSessionNotice(null);
    writeGuest(true);
  }, []);

  const signOut = useCallback(() => {
    // A voluntary sign-out must not look like an expired session.
    signingOutRef.current = true;
    void signOutCloud().finally(() => {
      window.setTimeout(() => {
        signingOutRef.current = false;
      }, 1500);
    });
  }, []);

  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);

  const value = useMemo<AppStore>(() => ({
    profile: data.profile,
    settings: data.settings,
    friends: data.friends,
    requests: data.requests,
    roomInvites,
    history: data.history,
    recentRoomCodes: data.recentRoomCodes,
    cloudUser,
    authReady,
    sessionNotice,
    clearSessionNotice,
    roomInvitesError,
    isGuest,
    continueAsGuest,
    signOut,
    lang,
    dir,
    t: (key) => translate(lang, key),
    tr: (en, fr, ar) => tri(lang, en, fr, ar),
    toasts,
    toast,
    achievementCelebration,
    dismissAchievementCelebration,
    updateProfile,
    changeUsername,
    updateSettings,
    addXp,
    recordMatch,
    unlockAchievement,
    sendFriendRequest,
    sendFriendRequestToId,
    acceptRequest,
    rejectRequest,
    removeFriend,
    sendRoomInvite,
    dismissInvite,
    joinInvite,
    rememberRoom,
    resetDemo,
    pendingRoom,
    setPendingRoom,
    refreshCloudProfile,
    go,
  }), [data, cloudUser, authReady, sessionNotice, clearSessionNotice, roomInvitesError, isGuest, continueAsGuest, signOut, lang, dir, toasts, toast, updateProfile, changeUsername, updateSettings, addXp, recordMatch, unlockAchievement, sendFriendRequest, sendFriendRequestToId, acceptRequest, rejectRequest, removeFriend, sendRoomInvite, dismissInvite, joinInvite, rememberRoom, resetDemo, pendingRoom, refreshCloudProfile, go]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppStore {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
