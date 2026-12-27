import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { dirFor, t as translate, tri, type CommonKey, type UiLanguage } from './i18n';
import { navigate, useRoute } from './router';
import { normalizeCountryCode } from './lib/countries';
import { SESSION_EXPIRED_MESSAGE, sessionIsExpired } from './lib/session';
import { DEFAULT_SOUND_VOLUMES, installAudioUnlock, playSound, type SoundVolumes } from './lib/audio';
import { normalizeUsername, usernameProblem } from './lib/avatar';
import {
  PRESENCE_HEARTBEAT_MS,
  checkUsernameFree,
  clearGuestToken,
  deleteSocialGuest,
  effectivePresence,
  ensureGuestToken,
  fetchDmInbox,
  fetchSocialState,
  fetchSystemSettings,
  SYSTEM_DEFAULTS,
  type SystemSettings,
  readGuestToken,
  registerGuestSocial,
  respondFriendInvite,
  sendFriendInvite,
  sendSocialPresence,
  socialBlockUser,
  socialCancelRequest,
  socialEnabled,
  socialFriendRequest,
  socialRemoveFriend,
  socialRespondRequest,
  socialUnblockUser,
  updateSocialProfile,
  type GuestProfilePatch,
  type SocialError,
  type SocialInvite,
  type SocialPresence,
  type SocialState,
} from './lib/social';
import { ACHIEVEMENTS, achievementText } from './data/demo';
import type { AchievementCelebrationData } from './components/ui';
import {
  fetchCloudMatches,
  fetchCloudProfile,
  fetchCloudSettings,
  saveCloudProfile,
  saveCloudSettings,
  signOutCloud,
  subscribeToSocial,
  supabase,
  type CloudMatchRow,
  type CloudProfile,
  type CloudProfilePatch,
  type CloudSettings,
} from './lib/supabase';

export interface AvatarConfig {
  color: string;
  eyes: string;
  mouth: string;
  accessory: string;
}

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  color: '#7A1020',
  eyes: 'happy',
  mouth: 'smile',
  accessory: 'none',
};

export interface PlayerProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarUrl?: string | null;
  isVip?: boolean;
  vipUntil?: string | null;
  vipBanner?: string;
  vipFrame?: string;
  vipRoomTheme?: string;
  /** Mascot background colour id (see AVATAR_BACKGROUNDS). */
  avatarColor?: string;
  avatarConfig?: AvatarConfig;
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
  /** Master volume 0..100, applied to every sound and the music. */
  volume: number;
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
  avatarColor?: string | null;
  avatarConfig?: AvatarConfig | null;
  isVip?: boolean;
  vipBanner?: string;
  vipFrame?: string;
  level: number;
  online: boolean;
  /** Live presence: online, in a room, or offline (stale heartbeat). */
  presence?: SocialPresence;
  roomCode?: string | null;
  lastSeenAt?: string | null;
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
  avatarUrl?: string;
  avatarColor?: string | null;
  avatarConfig?: AvatarConfig | null;
  isVip?: boolean;
  vipBanner?: string;
  level: number;
  direction: 'in' | 'out';
  sentAt: string;
}

export interface RoomInvite {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderAvatarUrl?: string;
  senderAvatarColor?: string | null;
  senderAvatarConfig?: AvatarConfig | null;
  senderVip?: boolean;
  senderVipBanner?: string;
  roomCode: string;
  roomName: string;
  createdAt: string;
  expiresAt?: string;
}

export interface BlockedUser {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarColor?: string | null;
  isVip?: boolean;
  vipBanner?: string;
  level: number;
  country: string;
}

export interface OnboardingInput {
  username: string;
  displayName?: string;
  avatar: string;
  avatarColor?: string | null;
  avatarConfig?: AvatarConfig;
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
  /** 'create' makes a new room with these settings; 'join' must already exist (default on direct navigation). */
  intent?: 'create' | 'join';
  customWords?: string[];
}

interface Persisted {
  profile: PlayerProfile;
  settings: UserSettings;
  friends: Friend[];
  requests: FriendRequest[];
  history: MatchRecord[];
  recentRoomCodes: string[];
  /** True once the player finished first-visit onboarding or signed in. */
  onboarded: boolean;
}

export const LEVEL_XP = 500;

/** Cumulative XP needed to reach `level`. The curve gets harder: each level costs more than the previous (base * (level-1)^exponent). */
export function xpForLevel(level: number, base: number = LEVEL_XP, exponent: number = 1.35): number {
  if (level <= 1) return 0;
  return Math.round(base * Math.pow(level - 1, exponent));
}

export function levelProgress(xp: number, base: number = LEVEL_XP, exponent: number = 1.35): { level: number; into: number; percent: number } {
  const safeBase = base > 0 ? base : LEVEL_XP;
  const safeExp = exponent > 0 ? exponent : 1.35;
  const safe = Math.max(0, Math.floor(xp));
  const level = 1 + Math.floor(Math.pow(safe / safeBase, 1 / safeExp));
  const into = safe - xpForLevel(level, safeBase, safeExp);
  const needed = xpForLevel(level + 1, safeBase, safeExp) - xpForLevel(level, safeBase, safeExp);
  return { level, into, percent: needed > 0 ? Math.min(100, Math.round((into / needed) * 100)) : 100 };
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
    isVip: Boolean(cloud.is_vip && (!cloud.vip_until || Date.parse(cloud.vip_until) > Date.now())),
    vipUntil: cloud.vip_until ?? null,
    vipBanner: cloud.vip_banner || 'royal',
    vipFrame: (cloud as any).vip_frame || 'ring',
    vipRoomTheme: cloud.vip_room_theme || 'royal',
    avatarColor: cloud.avatar_color ?? prev.avatarColor,
    avatarConfig: cloud.avatar_config ?? prev.avatarConfig,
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

/** Drops the player's own account from any list (self can never be a friend). */
export function withoutSelf<T extends { userId?: string | null; id?: string | null; username?: string | null }>(
  items: T[],
  me: { id?: string | null; username?: string | null },
): T[] {
  const myId = me.id ?? '';
  const myName = (me.username ?? '').toLowerCase();
  return items.filter((item) => {
    if (myId && (item.userId === myId || item.id === myId)) return false;
    if (myName && item.username && item.username.toLowerCase() === myName) return false;
    return true;
  });
}

export function socialErrorText(error: SocialError | undefined, lang: UiLanguage): string {
  const code = error?.code ?? 'network';
  switch (code) {
    case 'migration_pending':
      return '';
    case 'unauthorized':
    case 'missing_token':
      return tri(
        lang,
        'Your player profile is still connecting. Try again in a moment.',
        'Votre profil joueur est encore en cours de connexion. Réessayez dans un instant.',
        'ملف اللاعب الخاص بك قيد الاتصال. أعد المحاولة بعد لحظات.',
      );
    case 'username_taken':
      return tri(
        lang,
        'That username is already taken. Try another one.',
        'Ce nom d’utilisateur est déjà pris. Essayez-en un autre.',
        'اسم المستخدم هذا مستخدم بالفعل. جرّب اسمًا آخر.',
      );
    case 'not_friends':
      return tri(
        lang,
        'You can only invite friends.',
        'Vous ne pouvez inviter que vos amis.',
        'يمكنك دعوة أصدقائك فقط.',
      );
    case 'blocked':
      return tri(
        lang,
        'That player is blocked or has blocked you.',
        'Ce joueur est bloqué ou vous a bloqué.',
        'هذا اللاعب محظور أو قام بحظرك.',
      );
    case 'pending_exists':
      return tri(
        lang,
        'A request is already pending.',
        'Une demande est déjà en attente.',
        'يوجد طلب معلّق بالفعل.',
      );
    case 'already_friends':
      return tri(lang, 'You are already friends.', 'Vous êtes déjà amis.', 'أنتما صديقان بالفعل.');
    case 'invite_expired':
    case 'expired':
      return tri(lang, 'That invitation has expired.', 'Cette invitation a expiré.', 'انتهت صلاحية هذه الدعوة.');
    case 'not_found':
      return tri(lang, 'That player could not be found.', 'Ce joueur est introuvable.', 'تعذّر العثور على هذا اللاعب.');
    case 'invalid_username':
      return tri(
        lang,
        'Usernames are 3-16 characters: lowercase letters, numbers and underscores.',
        'Le nom d’utilisateur fait 3 à 16 caractères : lettres minuscules, chiffres et tirets bas.',
        'اسم المستخدم من 3 إلى 16 حرفًا: أحرف صغيرة وأرقام وشرطات سفلية.',
      );
    case 'account_banned':
      return tri(lang, 'This account has been banned by a moderator.', 'Ce compte a été banni par un modérateur.', 'تم حظر هذا الحساب من المشرفين.');
    case 'account_suspended':
      return tri(lang, 'This account is suspended by a moderator.', 'Ce compte est suspendu par un modérateur.', 'هذا الحساب موقوف من المشرفين.');
    case 'dms_disabled':
      return tri(lang, 'Private messages are turned off by the administrator.', 'Les messages privés sont désactivés par l’administrateur.', 'الرسائل الخاصة متوقفة من المشرف.');
    case 'reports_disabled':
      return tri(lang, 'Reports are turned off by the administrator.', 'Les signalements sont désactivés par l’administrateur.', 'التقارير متوقفة من المشرف.');
    case 'registrations_closed':
      return tri(lang, 'New accounts are temporarily closed by the administrator.', 'Les inscriptions sont temporairement fermées par l’administrateur.', 'التسجيلات مغلقة مؤقتاً من المشرف.');
    case 'network':
    default:
      return error?.message || tri(
        lang,
        'Could not reach the social service. Check your connection and try again.',
        'Impossible de joindre le service social. Vérifiez votre connexion et réessayez.',
        'تعذّر الوصول إلى خدمة الأصدقاء. تحقق من اتصالك وأعد المحاولة.',
      );
  }
}

function mapSocialProfile(profile: SocialState['friends'][number] | SocialInvite['sender'] | SocialState['blocked'][number]) {
  return {
    id: profile.id,
    username: profile.username,
    displayName: profile.displayName || profile.username,
    avatar: profile.avatar || 'fox',
    avatarUrl: (profile as any).avatarUrl ?? undefined,
    avatarColor: profile.avatarColor ?? null,
    avatarConfig: (profile as any).avatarConfig ?? undefined,
    isVip: Boolean((profile as any).isVip),
    vipBanner: (profile as any).vipBanner ?? 'royal',
    vipFrame: (profile as any).vipFrame ?? 'ring',
    level: profile.level ?? 1,
    country: profile.country ?? '',
  };
}

/** Converts the Worker snapshot into the store's friends/requests/invites. */
export function stateToStore(
  state: SocialState,
  me: { id?: string | null; username?: string | null },
  now = Date.now(),
): { friends: Friend[]; requests: FriendRequest[]; roomInvites: RoomInvite[]; blocked: BlockedUser[] } {
  const friends: Friend[] = withoutSelf(
    state.friends.filter((friend) => friend.id !== me.id),
    me,
  ).map((friend) => {
    const profile = mapSocialProfile(friend);
    const presence = effectivePresence(friend.presence, friend.lastSeenAt, now);
    return {
      id: friend.id,
      userId: friend.id,
      username: profile.username,
      displayName: profile.displayName,
      avatar: profile.avatar,
      avatarUrl: profile.avatarUrl,
      avatarColor: profile.avatarColor,
      avatarConfig: profile.avatarConfig,
      isVip: profile.isVip,
      vipBanner: profile.vipBanner,
      vipFrame: (profile as any).vipFrame,
      level: profile.level,
      online: presence !== 'offline',
      presence,
      roomCode: friend.roomCode ?? null,
      lastSeenAt: friend.lastSeenAt ?? null,
      status: presence,
      country: profile.country,
    };
  });
  const mapRequest = (request: SocialState['incoming'][number], direction: 'in' | 'out'): FriendRequest | null => {
    const profile = mapSocialProfile(request.profile);
    if (!profile.id || profile.id === me.id) return null;
    if (me.username && profile.username.toLowerCase() === me.username.toLowerCase()) return null;
    return {
      id: request.id,
      cloudId: request.id,
      userId: profile.id,
      username: profile.username,
      displayName: profile.displayName,
      avatar: profile.avatar,
      avatarUrl: profile.avatarUrl,
      avatarColor: profile.avatarColor,
      avatarConfig: profile.avatarConfig,
      isVip: profile.isVip,
      vipBanner: profile.vipBanner,
      level: profile.level,
      direction,
      sentAt: new Date(request.createdAt).toLocaleDateString(),
    };
  };
  const requests = [
    ...state.incoming.map((request) => mapRequest(request, 'in')),
    ...state.outgoing.map((request) => mapRequest(request, 'out')),
  ].filter((request): request is FriendRequest => Boolean(request));
  const roomInvites: RoomInvite[] = state.invites
    .filter(
      (invite) =>
        invite.sender.id !== me.id &&
        (!me.username || invite.sender.username.toLowerCase() !== me.username.toLowerCase()),
    )
    .map((invite) => {
      const profile = mapSocialProfile(invite.sender);
      return {
        id: invite.id,
        senderId: profile.id,
        senderName: profile.displayName,
        senderAvatar: profile.avatar,
        senderAvatarUrl: profile.avatarUrl,
        senderAvatarColor: profile.avatarColor,
        senderAvatarConfig: profile.avatarConfig,
        senderVip: (invite.sender as any).isVip ?? false,
        senderVipBanner: (invite.sender as any).vipBanner ?? 'royal',
        senderVipFrame: (invite.sender as any).vipFrame ?? 'ring',
        roomCode: invite.roomCode,
        roomName: invite.roomName,
        createdAt: invite.createdAt,
        expiresAt: invite.expiresAt,
      };
    });
  const blocked: BlockedUser[] = withoutSelf(state.blocked, me).map((profile) => {
    const mapped = mapSocialProfile(profile as SocialState['friends'][number]);
    return { ...mapped, userId: mapped.id };
  });
  return { friends: dedupeFriends(friends), requests, roomInvites, blocked };
}

/** Re-evaluates stale heartbeats locally so offline dots flip without a server push. */
export function refreshFriendPresence(friends: Friend[], now = Date.now()): Friend[] {
  let changed = false;
  const next = friends.map((friend) => {
    if (!friend.userId || !friend.presence) return friend;
    const presence = effectivePresence(friend.presence, friend.lastSeenAt, now);
    const online = presence !== 'offline';
    if (online === friend.online && presence === friend.presence) return friend;
    changed = true;
    return { ...friend, online, presence, status: presence };
  });
  return changed ? next : friends;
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
  volume: 80,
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
    // localStorage (not sessionStorage): a returning guest skips both
    // onboarding and the sign-in wall, and reconnects to the same profile via
    // the guest token. Signing in or out clears this flag.
    return localStorage.getItem(GUEST_KEY) === '1';
  } catch {
    return false;
  }
}

function writeGuest(value: boolean): void {
  try {
    if (value) localStorage.setItem(GUEST_KEY, '1');
    else localStorage.removeItem(GUEST_KEY);
  } catch {
    /* storage can be unavailable in private modes */
  }
}

function clearSessionStorage(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(GUEST_KEY);
  } catch {
    /* ignore */
  }
  clearGuestToken();
}

function seed(): Persisted {
  return {
    profile: PROFILE_SEED,
    settings: SETTINGS_SEED,
    friends: [],
    requests: [],
    history: [],
    recentRoomCodes: [],
    onboarded: false,
  };
}

function load(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return seed();
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    const base = seed();
    if (parsed.profile?.id === 'p_demo_you') return base;
    const profile = { ...base.profile, ...parsed.profile };
    // Returning visitors who already customized a profile skip onboarding;
    // the untouched seed ("player") counts as a first visit.
    const onboarded =
      typeof parsed.onboarded === 'boolean'
        ? parsed.onboarded
        : Boolean(profile.username && profile.username !== 'player');
    const me = { id: profile.id, username: profile.username };
    const selfUsername = profile.username.toLowerCase();
    return {
      profile,
      settings: {
        ...base.settings,
        ...parsed.settings,
        soundVolumes: { ...base.settings.soundVolumes, ...(parsed.settings?.soundVolumes ?? {}) },
      },
      // A player is never their own friend or request target.
      friends: withoutSelf(parsed.friends ?? [], me).filter(
        (friend) => friend.username?.toLowerCase() !== selfUsername,
      ),
      requests: withoutSelf(parsed.requests ?? [], me).filter(
        (request) => request.username?.toLowerCase() !== selfUsername,
      ),
      history: parsed.history ?? [],
      recentRoomCodes: parsed.recentRoomCodes ?? [],
      onboarded,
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
  /** True once the visitor completed first-run onboarding (or restored an account). */
  onboarded: boolean;
  settings: UserSettings;
  friends: Friend[];
  requests: FriendRequest[];
  roomInvites: RoomInvite[];
  blocked: BlockedUser[];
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
  /** Last failure from the live social service (null when healthy). */
  socialError: SocialError | null;
  /** Social tables reported missing by the Worker (migration 0009 pending). */
  socialMissing: string[];
  /** True while the first social snapshot is loading. */
  socialLoading: boolean;
  /** True once the player has a live social identity (signed in or registered guest). */
  socialReady: boolean;
  /** True while the sign-in / account screen is shown over onboarding. */
  authScreen: boolean;
  setAuthScreen: (open: boolean) => void;
  /** True when the visitor chose to play without an account. */
  isGuest: boolean;
  continueAsGuest: () => void;
  /** Saves the first-visit guest profile and enters the app. */
  completeOnboarding: (input: OnboardingInput) => Promise<string | null>;
  signOut: () => void;
  friendsDrawerOpen: boolean;
  setFriendsDrawerOpen: (open: boolean) => void;
  /** Invite now: current room if in one, otherwise auto-create a room and invite. */
  inviteFriendNow: (friend: Friend) => void;
  dmFriend: Friend | null;
  setDmFriend: (friend: Friend | null) => void;
  dmUnread: Record<string, number>;
  setDmUnread: (next: Record<string, number>) => void;
  lastRoomCode: string | null;
  forgetRoom: () => void;
  systemSettings: SystemSettings;
  refreshSystemSettings: () => Promise<void>;
  /** Permanently deletes the guest account on this device (server row + local session). */
  deleteGuestAccount: () => Promise<void>;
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
  blockUser: (userId: string) => void;
  unblockUser: (userId: string) => void;
  sendRoomInvite: (friend: Friend, code: string, roomName?: string) => void;
  dismissInvite: (id: string) => void;
  joinInvite: (invite: RoomInvite) => void;
  refreshSocial: () => void;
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
  const [blocked, setBlocked] = useState<BlockedUser[]>([]);
  const [socialError, setSocialError] = useState<SocialError | null>(null);
  const [socialMissing, setSocialMissing] = useState<string[]>([]);
  const [socialLoading, setSocialLoading] = useState(false);
  const [socialReady, setSocialReady] = useState(false);
  const [friendsDrawerOpen, setFriendsDrawerOpen] = useState(false);
  const [systemSettings, setSystemSettings] = useState<SystemSettings>(SYSTEM_DEFAULTS);
  const systemSettingsRef = useRef(systemSettings);
  systemSettingsRef.current = systemSettings;
  const refreshSystemSettings = useCallback(async () => {
    const { settings } = await fetchSystemSettings();
    if (settings) setSystemSettings(settings);
  }, []);
  useEffect(() => {
    void refreshSystemSettings();
  }, [refreshSystemSettings]);
  const [dmFriend, setDmFriend] = useState<Friend | null>(null);
  const [dmUnread, setDmUnread] = useState<Record<string, number>>({});
  const [authScreen, setAuthScreen] = useState(false);
  const [cloudUser, setCloudUser] = useState<{ id: string; email?: string } | null>(null);
  const [authReady, setAuthReady] = useState(!supabase);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [isGuest, setIsGuest] = useState(readGuest);
  const [guestAttempt, setGuestAttempt] = useState(0);
  const signingOutRef = useRef(false);
  const localProfileRef = useRef<PlayerProfile | null>(null);
  const toastId = useRef(0);
  const guestRegisteringRef = useRef(false);
  const lastSocialSignatureRef = useRef('');
  const knownIncomingRef = useRef<Set<string> | null>(null);
  const dmTotalRef = useRef<number | null>(null);
  const socialFirstLoadRef = useRef(true);
  const socialBusyRef = useRef(false);
  const loadSocialRef = useRef<() => void>(() => {});
  const profileRef = useRef(data.profile);
  profileRef.current = data.profile;
  const dataRef = useRef(data);
  dataRef.current = data;
  const cloudUserRef = useRef(cloudUser);
  cloudUserRef.current = cloudUser;
  const isGuestRef = useRef(isGuest);
  isGuestRef.current = isGuest;
  const socialReadyRef = useRef(socialReady);
  socialReadyRef.current = socialReady;
  const socialErrorRef = useRef(socialError);
  socialErrorRef.current = socialError;
  const routePath = useRoute();
  const activeRoomCode = /^\/room\/([A-Za-z0-9]{3,12})/.exec(routePath)?.[1]?.toUpperCase() ?? null;
  const [lastRoomCode, setLastRoomCode] = useState<string | null>(null);
  useEffect(() => {
    if (activeRoomCode) setLastRoomCode(activeRoomCode);
  }, [activeRoomCode]);
  const forgetRoom = useCallback(() => setLastRoomCode(null), []);
  const socialIdentity = Boolean(cloudUser) || (isGuest && socialReady);

  /**
   * A cloud write refused because there is no signed-in user means the local
   * session is dead. Instead of a toast the player cannot act on, drop the
   * session and show the sign-in screen - signing in again loads everything.
   */
  const endDeadSession = useCallback(() => {
    setSessionNotice(SESSION_EXPIRED_MESSAGE);
    setIsGuest(false);
    writeGuest(false);
    setSocialReady(false);
    lastSocialSignatureRef.current = '';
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
        setSocialReady(false);
        setRoomInvites([]);
        setBlocked([]);
        lastSocialSignatureRef.current = '';
        // During an intentional sign-out/guest switch we fully reset state ourselves.
        if (signingOutRef.current) {
          localProfileRef.current = null;
          return;
        }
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
      setAuthScreen(false);
      setSocialReady(false);
      lastSocialSignatureRef.current = '';
      setSessionNotice(null);
      setCloudUser({ id: session.user.id, email: session.user.email });
      const [cloud, cloudSettings, cloudMatches] = await Promise.all([
        fetchCloudProfile(session.user.id),
        fetchCloudSettings(session.user.id),
        fetchCloudMatches(session.user.id),
      ]);
      if (cancelled) return;
      if (cloud && (cloud.status === 'banned' || cloud.status === 'suspended')) {
        await signOutCloud();
        setCloudUser(null);
        setSessionNotice(
          tri(
            dataRef.current.settings.language,
            cloud.status === 'banned' ? 'This account has been banned by a moderator.' : 'This account is suspended by a moderator.',
            cloud.status === 'banned' ? 'Ce compte a été banni par un modérateur.' : 'Ce compte est suspendu par un modérateur.',
            cloud.status === 'banned' ? 'تم حظر هذا الحساب من المشرفين.' : 'هذا الحساب موقوف من المشرفين.',
          ),
        );
        return;
      }
      setData((prev) => {
        if (!localProfileRef.current) localProfileRef.current = prev.profile;
        return {
          ...prev,
          onboarded: true,
          profile: cloud ? mergeCloudProfile({ ...prev.profile, username: cloud.username }, cloud) : prev.profile,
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
        setSocialReady(false);
        lastSocialSignatureRef.current = '';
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
          setSocialReady(false);
          lastSocialSignatureRef.current = '';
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
      if (cloud && (cloud.status === 'banned' || cloud.status === 'suspended')) {
        void signOutCloud();
        setCloudUser(null);
        setSessionNotice(
          tri(
            dataRef.current.settings.language,
            cloud.status === 'banned' ? 'This account has been banned by a moderator.' : 'This account is suspended by a moderator.',
            cloud.status === 'banned' ? 'Ce compte a été banni par un modérateur.' : 'Ce compte est suspendu par un modérateur.',
            cloud.status === 'banned' ? 'تم حظر هذا الحساب من المشرفين.' : 'هذا الحساب موقوف من المشرفين.',
          ),
        );
        return;
      }
      setData((prev) => ({
        ...prev,
        profile: cloud ? mergeCloudProfile(prev.profile, cloud) : prev.profile,
        history: cloudMatches?.length ? matchRowsToHistory(cloudMatches) : prev.history,
      }));
    })();
  }, [cloudUser?.id]);

  // ---------------------------------------------------------------- guest identity
  // Guests have no Supabase auth session. A random token stored in localStorage
  // is exchanged once with the Worker for a real profile row; Social calls
  // authenticate with the same token from then on.
  useEffect(() => {
    if (!data.onboarded || !isGuest || cloudUser) return;
    if (socialReady || guestRegisteringRef.current) return;
    let cancelled = false;
    guestRegisteringRef.current = true;
    const token = ensureGuestToken();
    void registerGuestSocial({
      token,
      username: data.profile.username,
      displayName: data.profile.displayName,
      avatar: data.profile.avatar,
      avatarColor: data.profile.avatarColor ?? null,
    })
      .then((result) => {
        if (cancelled) return;
        if (result.error) {
          setSocialError(result.error);
          if (['network', 'migration_pending', 'social_unavailable'].includes(result.error.code)) {
            window.setTimeout(() => {
              if (!cancelled) setGuestAttempt((n) => n + 1);
            }, 15000);
          }
          return;
        }
        if (!result.profileId) return;
        const actualUsername = result.username;
        setData((prev) => ({
          ...prev,
          profile: {
            ...prev.profile,
            id: result.profileId as string,
            username: actualUsername || prev.profile.username,
            displayName:
              prev.profile.displayName === prev.profile.username && actualUsername
                ? actualUsername
                : prev.profile.displayName,
          },
        }));
        setSocialError(null);
        setSocialReady(true);
      })
      .finally(() => {
        if (!cancelled) guestRegisteringRef.current = false;
      });
    return () => {
      cancelled = true;
      guestRegisteringRef.current = false;
    };
  }, [
    data.onboarded,
    isGuest,
    cloudUser?.id,
    socialReady,
    data.profile.username,
    data.profile.displayName,
    data.profile.avatar,
    data.profile.avatarColor,
    guestAttempt,
  ]);

  // ---------------------------------------------------------------- social snapshot
  /**
   * Fetches the Worker's social snapshot (friends + live presence, requests,
   * invites, blocks) and only replaces state when the content actually changed,
   * so polling never re-renders or flickers the page.
   */
  const loadSocial = useCallback(async () => {
    const current = dataRef.current;
    const signed = Boolean(cloudUserRef.current);
    const guestReady = isGuestRef.current && socialReadyRef.current;
    if (!current.onboarded || !(signed || guestReady)) return;
    if (socialBusyRef.current) return;
    socialBusyRef.current = true;
    if (socialFirstLoadRef.current) setSocialLoading(true);
    try {
      const { state, error } = await fetchSocialState();
      if (error) {
        setSocialError(error);
        if (error.code === 'missing_token' && isGuestRef.current && !signed) setSocialReady(false);
        return;
      }
      if (!state) return;
      setSocialError(null);
      void fetchDmInbox().then(({ conversations }) => {
        if (!conversations) return;
        const next: Record<string, number> = {};
        let total = 0;
        for (const conversation of conversations) {
          if (conversation.unread > 0) next[conversation.userId] = conversation.unread;
          total += conversation.unread;
        }
        setDmUnread(next);
        if (dmTotalRef.current !== null && total > dmTotalRef.current && dataRef.current.settings.notifications) {
          const top = [...conversations].sort((a, b) => b.unread - a.unread)[0];
          const senderName = top ? dataRef.current.friends.find((f) => f.userId === top.userId)?.displayName : undefined;
          const currentLang = dataRef.current.settings.language;
          toast(
            tri(currentLang, senderName ? `New message from ${senderName}` : 'You have a new message', senderName ? `Nouveau message de ${senderName}` : 'Nouveau message', senderName ? `رسالة جديدة من ${senderName}` : 'لديك رسالة جديدة'),
            'info',
          );
          playSound('invite', dataRef.current.settings.sound, dataRef.current.settings.soundVolumes);
        }
        dmTotalRef.current = total;
      });
      setSocialMissing(state.missingTables ?? []);
      const me = { id: dataRef.current.profile.id, username: dataRef.current.profile.username };
      const mapped = stateToStore(state, me);
      {
        const incoming = mapped.requests.filter((r) => r.direction === 'in');
        const incomingIds = new Set(incoming.map((r) => r.id));
        if (knownIncomingRef.current !== null) {
          for (const req of incoming) {
            if (!knownIncomingRef.current.has(req.id) && dataRef.current.settings.notifications) {
              const currentLang = dataRef.current.settings.language;
              toast(
                tri(currentLang, `New friend request from ${req.displayName}`, `Nouvelle demande d’ami de ${req.displayName}`, `طلب صداقة جديد من ${req.displayName}`),
                'info',
              );
              playSound('invite', dataRef.current.settings.sound, dataRef.current.settings.soundVolumes);
            }
          }
        }
        knownIncomingRef.current = incomingIds;
      }
      const signature = JSON.stringify({
        friends: mapped.friends.map((f) => [
          f.userId ?? f.id,
          f.username,
          f.displayName,
          f.avatar,
          f.avatarColor ?? null,
          f.avatarUrl ?? null,
          f.isVip ?? false,
          f.avatarConfig?.color ?? null,
          f.avatarConfig?.eyes ?? null,
          f.avatarConfig?.mouth ?? null,
          f.avatarConfig?.accessory ?? null,
          f.level,
          f.country,
          f.online,
          f.presence ?? null,
          f.roomCode ?? null,
          f.lastSeenAt ?? null,
        ]),
        requests: mapped.requests.map((r) => [r.id, r.userId ?? null, r.username, r.displayName, r.direction]),
        invites: mapped.roomInvites.map((i) => [i.id, i.senderId, i.senderName, i.roomCode, i.roomName, i.createdAt]),
        blocked: mapped.blocked.map((b) => [b.userId, b.username, b.displayName]),
        missing: state.missingTables ?? [],
      });
      if (signature === lastSocialSignatureRef.current) return;
      lastSocialSignatureRef.current = signature;
      setRoomInvites(mapped.roomInvites);
      setBlocked(mapped.blocked);
      setData((prev) => {
        const meNow = { id: prev.profile.id, username: prev.profile.username };
        const friends = withoutSelf(dedupeFriends(mapped.friends), meNow);
        const requests = mapped.requests.filter(
          (request) =>
            request.userId !== prev.profile.id &&
            request.username.toLowerCase() !== prev.profile.username.toLowerCase(),
        );
        return { ...prev, friends, requests };
      });
    } finally {
      socialBusyRef.current = false;
      socialFirstLoadRef.current = false;
      setSocialLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSocialRef.current = () => void loadSocial();
  }, [loadSocial]);

  // Fetch immediately, then poll as the fallback. Signed-in players get
  // Realtime pushes; guests (no JWT) poll every 3 seconds.
  useEffect(() => {
    if (!data.onboarded || !socialIdentity) return;
    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void loadSocial();
    };
    run();
    const interval = window.setInterval(run, cloudUser ? 15000 : 3000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') run();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const unsubscribe = cloudUser ? subscribeToSocial(cloudUser.id, run) : null;
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubscribe?.();
    };
  }, [data.onboarded, socialIdentity, cloudUser?.id, loadSocial]);

  // Locally expire heartbeats so a closed tab's dot turns grey without a push.
  useEffect(() => {
    const timer = window.setInterval(() => {
      setData((prev) => {
        const friends = refreshFriendPresence(prev.friends);
        return friends === prev.friends ? prev : { ...prev, friends };
      });
    }, 10000);
    return () => window.clearInterval(timer);
  }, []);

  // Presence heartbeat every 20s; in a room the status carries its room code.
  useEffect(() => {
    if (!data.onboarded || !socialIdentity) return;
    let stopped = false;
    const beat = () => {
      if (stopped) return;
      void sendSocialPresence(activeRoomCode ? 'in_room' : 'online', activeRoomCode).then(({ error }) => {
        if (!error || stopped) return;
        if (error.code === 'migration_pending' || error.code === 'missing_token') {
          setSocialError(error);
          if (error.code === 'missing_token' && isGuestRef.current && !cloudUserRef.current) setSocialReady(false);
        }
      });
    };
    beat();
    const timer = window.setInterval(beat, PRESENCE_HEARTBEAT_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') beat();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [data.onboarded, socialIdentity, cloudUser?.id, activeRoomCode]);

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
    if (!text) return;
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
    const { title, desc } = achievementText(def, dataRef.current.settings.language);
    const payload: AchievementCelebrationData = {
      id: def.id,
      title,
      desc,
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
      } catch {
        /* ignore */
      }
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
      const level = levelProgress(xp, systemSettingsRef.current.xpBase, systemSettingsRef.current.xpExponent).level;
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
        level: levelProgress(xp, systemSettingsRef.current.xpBase, systemSettingsRef.current.xpExponent).level,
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

  const toastError = useCallback((error: SocialError) => {
    if (error.code === 'migration_pending') setSocialError(error);
    toast(socialErrorText(error, dataRef.current.settings.language), 'error');
  }, [toast]);

  /** Ensures the player has a live social identity before a social mutation. */
  const ensureSocialIdentity = useCallback((): boolean => {
    const signed = Boolean(cloudUserRef.current);
    const guestReady = isGuestRef.current && socialReadyRef.current;
    if (signed || guestReady) {
      if (socialEnabled()) return true;
      const error: SocialError = {
        code: 'unconfigured',
        message: 'The live social service is not configured for this build.',
      };
      setSocialError(error);
      toast(socialErrorText(error, dataRef.current.settings.language), 'error');
      return false;
    }
    const pending = socialErrorRef.current;
    const error: SocialError =
      pending && ['migration_pending', 'unconfigured', 'social_unavailable'].includes(pending.code)
        ? pending
        : { code: 'unauthorized', message: '' };
    toast(socialErrorText(error, dataRef.current.settings.language), 'error');
    return false;
  }, [toast]);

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
      const clean = normalizeUsername(patch.username);
      if (usernameProblem(clean)) {
        toast('Usernames are 3-16 characters: lowercase letters, numbers and underscores.', 'error');
        return;
      }
      normalized = { ...normalized, username: clean };
    }
    setData((prev) => ({ ...prev, profile: { ...prev.profile, ...normalized } }));
    if (cloudUserRef.current) {
      if (!supabase) return;
      const cloud: CloudProfilePatch = {};
      if (normalized.username !== undefined) cloud.username = normalized.username;
      if (normalized.displayName !== undefined) cloud.display_name = normalized.displayName;
      if (normalized.avatar !== undefined) cloud.avatar_seed = normalized.avatar;
      if (normalized.avatarUrl !== undefined) cloud.avatar_url = normalized.avatarUrl;
      if (normalized.avatarColor !== undefined) cloud.avatar_color = normalized.avatarColor;
      if (normalized.avatarConfig !== undefined) cloud.avatar_config = normalized.avatarConfig as any;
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
      // VIP style choices go through the server API (service role) so they work
      // regardless of profiles-table column grants/RLS or schema-cache lag.
      if (normalized.vipBanner !== undefined || normalized.vipRoomTheme !== undefined || (normalized as any).vipFrame !== undefined) {
        const socialPatch: GuestProfilePatch = {};
        if (normalized.vipBanner !== undefined) socialPatch.vipBanner = normalized.vipBanner;
        if ((normalized as any).vipFrame !== undefined) (socialPatch as any).vipFrame = (normalized as any).vipFrame;
        if (normalized.vipRoomTheme !== undefined) socialPatch.vipRoomTheme = normalized.vipRoomTheme;
        void updateSocialProfile(socialPatch).then(({ error }) => {
          if (error) console.warn('VIP style save:', error.message);
        });
      }
      return;
    }
    if (isGuestRef.current && socialReadyRef.current) {
      const socialPatch: GuestProfilePatch = {};
      if (normalized.displayName !== undefined) socialPatch.displayName = normalized.displayName;
      if (normalized.avatar !== undefined) socialPatch.avatar = normalized.avatar;
      if (normalized.avatarColor !== undefined) socialPatch.avatarColor = normalized.avatarColor ?? null;
      if (normalized.avatarConfig !== undefined) socialPatch.avatarConfig = normalized.avatarConfig;
      if (normalized.avatarUrl !== undefined) socialPatch.avatarUrl = normalized.avatarUrl ?? null;
      if (normalized.vipBanner !== undefined) socialPatch.vipBanner = normalized.vipBanner;
      if ((normalized as any).vipFrame !== undefined) (socialPatch as any).vipFrame = (normalized as any).vipFrame;
      if (normalized.vipRoomTheme !== undefined) socialPatch.vipRoomTheme = normalized.vipRoomTheme;
      if (normalized.avatarFrame !== undefined) socialPatch.avatarFrame = normalized.avatarFrame;
      if (normalized.country !== undefined) socialPatch.country = normalized.country || null;
      if (normalized.bio !== undefined) socialPatch.bio = normalized.bio;
      if (normalized.privacy !== undefined) socialPatch.privacy = normalized.privacy;
      if (Object.keys(socialPatch).length) {
        void updateSocialProfile(socialPatch).then(({ error }) => {
          if (!error) return;
          toastError(error);
        });
      }
    }
  }, [cloudUser, toast, endDeadSession, toastError]);

  /**
   * Changes the username (the public handle, not the display name). It is
   * validated, checked for availability and saved before the local state is
   * updated, so the UI never shows a name the database rejected.
   */
  const changeUsername = useCallback(async (value: string): Promise<string | null> => {
    const clean = normalizeUsername(value);
    if (usernameProblem(clean)) {
      return 'Usernames are 3-16 characters: lowercase letters, numbers and underscores.';
    }
    if (clean === dataRef.current.profile.username) return null;
    const availability = await checkUsernameFree(clean);
    if (availability === 'taken') return 'That username is already taken. Try another one.';
    if (cloudUserRef.current && supabase) {
      const { error } = await saveCloudProfile({ username: clean });
      if (error) return error;
      void supabase.auth.updateUser({ data: { username: clean } });
    } else if (isGuestRef.current && socialReadyRef.current) {
      const { error } = await updateSocialProfile({ username: clean });
      if (error) return socialErrorText(error, dataRef.current.settings.language);
    }
    setData((prev) => ({ ...prev, profile: { ...prev.profile, username: clean } }));
    return null;
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>) => {
    setData((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    if (!cloudUserRef.current) return;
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
    const clean = normalizeUsername(username);
    if (!clean) return;
    const currentLang = dataRef.current.settings.language;
    const me = profileRef.current;
    if (clean === me.username.toLowerCase()) {
      toast(tri(currentLang, 'That is your own profile.', 'C’est votre propre profil.', 'هذا ملفك الشخصي.'), 'error');
      return;
    }
    if (!ensureSocialIdentity()) return;
    if (dataRef.current.friends.some((friend) => friend.username.toLowerCase() === clean)) {
      toast(tri(currentLang, 'You are already friends.', 'Vous êtes déjà amis.', 'أنتما صديقان بالفعل.'), 'info');
      return;
    }
    if (dataRef.current.requests.some((item) => item.username.toLowerCase() === clean && item.direction === 'out')) {
      toast(tri(currentLang, 'A request is already pending.', 'Une demande est déjà en attente.', 'يوجد طلب معلّق بالفعل.'), 'info');
      return;
    }
    void socialFriendRequest({ username: clean }).then(({ error }) => {
      if (error) {
        if (error.code === 'pending_exists' || error.code === 'already_friends') {
          toast(socialErrorText(error, dataRef.current.settings.language), 'info');
        } else {
          toastError(error);
        }
        return;
      }
      toast(tri(dataRef.current.settings.language, 'Friend request sent', 'Demande d’ami envoyée', 'تم إرسال طلب الصداقة'), 'success');
      void loadSocialRef.current?.();
    });
  }, [ensureSocialIdentity, toast, toastError]);

  const sendFriendRequestToId = useCallback((userId: string) => {
    const currentLang = dataRef.current.settings.language;
    const me = profileRef.current;
    if (!userId || userId === me.id || userId === cloudUserRef.current?.id) {
      toast(tri(currentLang, 'That is your own profile.', 'C’est votre propre profil.', 'هذا ملفك الشخصي.'), 'error');
      return;
    }
    if (!ensureSocialIdentity()) return;
    if (dataRef.current.friends.some((friend) => friend.userId === userId)) {
      toast(tri(currentLang, 'You are already friends.', 'Vous êtes déjà amis.', 'أنتما صديقان بالفعل.'), 'info');
      return;
    }
    if (dataRef.current.requests.some((item) => item.userId === userId && item.direction === 'out')) {
      toast(tri(currentLang, 'A request is already pending.', 'Une demande est déjà en attente.', 'يوجد طلب معلّق بالفعل.'), 'info');
      return;
    }
    void socialFriendRequest({ targetId: userId }).then(({ error }) => {
      if (error) {
        if (error.code === 'pending_exists' || error.code === 'already_friends') {
          toast(socialErrorText(error, dataRef.current.settings.language), 'info');
        } else {
          toastError(error);
        }
        return;
      }
      toast(tri(dataRef.current.settings.language, 'Friend request sent', 'Demande d’ami envoyée', 'تم إرسال طلب الصداقة'), 'success');
      void loadSocialRef.current?.();
    });
  }, [ensureSocialIdentity, toast, toastError]);

  const acceptRequest = useCallback((id: string) => {
    const request = dataRef.current.requests.find((item) => item.id === id || item.cloudId === id);
    if (!request) return;
    if (!ensureSocialIdentity()) return;
    const requestId = request.cloudId ?? request.id;
    setData((prev) => ({ ...prev, requests: prev.requests.filter((item) => item.id !== request.id) }));
    void socialRespondRequest(requestId, true).then(({ error }) => {
      if (error) {
        toastError(error);
        void loadSocialRef.current?.();
        return;
      }
      toast(tri(dataRef.current.settings.language, 'Friend added', 'Ami ajouté', 'تمت إضافة الصديق'), 'success');
      void loadSocialRef.current?.();
    });
  }, [ensureSocialIdentity, toast, toastError]);

  const rejectRequest = useCallback((id: string) => {
    const request = dataRef.current.requests.find((item) => item.id === id || item.cloudId === id);
    if (!request) return;
    if (!ensureSocialIdentity()) return;
    const requestId = request.cloudId ?? request.id;
    setData((prev) => ({ ...prev, requests: prev.requests.filter((item) => item.id !== request.id) }));
    const call = request.direction === 'out' ? socialCancelRequest(requestId) : socialRespondRequest(requestId, false);
    void call.then(({ error }) => {
      if (!error) return;
      toastError(error);
      void loadSocialRef.current?.();
    });
  }, [ensureSocialIdentity, toast, toastError]);

  const removeFriend = useCallback((id: string) => {
    const friend = dataRef.current.friends.find((item) => item.id === id || item.userId === id);
    if (!friend?.userId) {
      toast(
        tri(
          dataRef.current.settings.language,
          'That friend is still syncing. Try again in a moment.',
          'Cet ami est encore en cours de synchronisation. Réessayez dans un instant.',
          'هذا الصديق قيد المزامنة. أعد المحاولة بعد لحظات.',
        ),
        'error',
      );
      return;
    }
    if (!ensureSocialIdentity()) return;
    setData((prev) => ({ ...prev, friends: prev.friends.filter((item) => item.id !== friend.id) }));
    toast(tri(dataRef.current.settings.language, 'Friend removed', 'Ami retiré', 'تمت إزالة الصديق'));
    void socialRemoveFriend(friend.userId).then(({ error }) => {
      if (!error) return;
      toastError(error);
      void loadSocialRef.current?.();
    });
  }, [ensureSocialIdentity, toast, toastError]);

  const blockUser = useCallback((userId: string) => {
    const currentLang = dataRef.current.settings.language;
    const me = profileRef.current;
    if (!userId || userId === me.id || userId === cloudUserRef.current?.id) {
      toast(tri(currentLang, 'That is your own profile.', 'C’est votre propre profil.', 'هذا ملفك الشخصي.'), 'error');
      return;
    }
    if (!ensureSocialIdentity()) return;
    void socialBlockUser(userId).then(({ error }) => {
      if (error) {
        toastError(error);
        return;
      }
      toast(
        tri(
          currentLang,
          'Player blocked. They can no longer find or contact you.',
          'Joueur bloqué. Il ne peut plus vous trouver ni vous contacter.',
          'تم حظر اللاعب. لم يعد بإمكانه العثور عليك أو التواصل معك.',
        ),
        'success',
      );
      setBlocked((prev) => {
        const friend = dataRef.current.friends.find((item) => item.userId === userId);
        if (!friend || prev.some((item) => item.userId === userId)) return prev;
        return [
          ...prev,
          {
            id: friend.id,
            userId,
            username: friend.username,
            displayName: friend.displayName,
            avatar: friend.avatar,
            avatarColor: friend.avatarColor ?? null,
            level: friend.level,
            country: friend.country,
          },
        ];
      });
      void loadSocialRef.current?.();
    });
  }, [ensureSocialIdentity, toast, toastError]);

  const unblockUser = useCallback((userId: string) => {
    if (!userId) return;
    if (!ensureSocialIdentity()) return;
    setBlocked((prev) => prev.filter((item) => item.userId !== userId));
    void socialUnblockUser(userId).then(({ error }) => {
      if (error) {
        toastError(error);
        void loadSocialRef.current?.();
        return;
      }
      toast(tri(dataRef.current.settings.language, 'Player unblocked', 'Joueur débloqué', 'تم إلغاء حظر اللاعب'), 'success');
      void loadSocialRef.current?.();
    });
  }, [ensureSocialIdentity, toast, toastError]);

  const rememberRoom = useCallback((code: string) => {
    setData((prev) => ({
      ...prev,
      recentRoomCodes: [code, ...prev.recentRoomCodes.filter((c) => c !== code)].slice(0, 6),
    }));
  }, []);

  const sendRoomInvite = useCallback((friend: Friend, code: string, roomName = '') => {
    const currentLang = dataRef.current.settings.language;
    if (!friend.userId) {
      toast(
        tri(
          currentLang,
          'That friend is still syncing. Try again in a moment.',
          'Cet ami est encore en cours de synchronisation. Réessayez dans un instant.',
          'هذا الصديق قيد المزامنة. أعد المحاولة بعد لحظات.',
        ),
        'error',
      );
      return;
    }
    if (!ensureSocialIdentity()) return;
    const clean = code.trim().toUpperCase();
    if (!clean) {
      toast(tri(currentLang, 'Open a room first, then invite a friend.', 'Ouvrez d’abord un salon, puis invitez un ami.', 'افتح غرفة أولًا ثم ادعُ صديقًا.'), 'error');
      return;
    }
    void sendFriendInvite(friend.userId, clean, roomName || `Room ${clean}`).then(({ error }) => {
      if (error) {
        toastError(error);
        return;
      }
      toast(
        `${tri(currentLang, 'Invite sent to', 'Invitation envoyée à', 'تم إرسال الدعوة إلى')} ${friend.displayName}`,
        'success',
      );
    });
  }, [ensureSocialIdentity, toast, toastError]);

  const inviteFriendNow = useCallback((friend: Friend) => {
    const currentLang = dataRef.current.settings.language;
    const presence = friend.presence ?? (friend.online ? 'online' : 'offline');
    if (presence === 'in_room') {
      toast(tri(currentLang, 'That friend is already in a room.', 'Cet ami est déjà dans un salon.', 'هذا الصديق موجود بالفعل في غرفة.'), 'info');
      return;
    }
    if (activeRoomCode) {
      sendRoomInvite(friend, activeRoomCode);
      setFriendsDrawerOpen(false);
      return;
    }
    const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
    const roomName = tri(currentLang, `Game with ${friend.displayName}`, `Partie avec ${friend.displayName}`, `لعبة مع ${friend.displayName}`);
    setPendingRoom({
      name: roomName,
      roundSeconds: 80,
      language: currentLang,
      categories: [],
      isPublic: false,
      maxPlayers: systemSettings.defaultMaxPlayers,
      pointsGoal: systemSettings.defaultPointsGoal,
      code,
      intent: 'create',
    });
    rememberRoom(code);
    setFriendsDrawerOpen(false);
    sendRoomInvite(friend, code, roomName);
    navigate(`/room/${code}`);
  }, [activeRoomCode, rememberRoom, sendRoomInvite, toast]);

  const dismissInvite = useCallback((id: string) => {
    setRoomInvites((prev) => prev.filter((invite) => invite.id !== id));
    if (!ensureSocialIdentity()) return;
    void respondFriendInvite(id, false).then(({ error }) => {
      if (error && error.code !== 'not_found' && error.code !== 'expired') {
        toastError(error);
        void loadSocialRef.current?.();
      }
    });
  }, [ensureSocialIdentity, toastError]);

  const joinInvite = useCallback((invite: RoomInvite) => {
    if (!ensureSocialIdentity()) return;
    void respondFriendInvite(invite.id, true).then((result) => {
      if (result.error) {
        toastError(result.error);
        setRoomInvites((prev) => prev.filter((item) => item.id !== invite.id));
        void loadSocialRef.current?.();
        return;
      }
      setRoomInvites((prev) => prev.filter((item) => item.id !== invite.id));
      const code = (result.roomCode || invite.roomCode).toUpperCase();
      const language = dataRef.current.settings.language;
      setPendingRoom({
        name: result.roomName || invite.roomName || `Room ${code}`,
        roundSeconds: 80,
        language: language === 'ar' ? 'ar' : language === 'fr' ? 'fr' : 'en',
        categories: [],
        isPublic: true,
        maxPlayers: 20,
        pointsGoal: 300,
        code,
        intent: 'join',
      });
      setData((prev) => ({
        ...prev,
        recentRoomCodes: [code, ...prev.recentRoomCodes.filter((c) => c !== code)].slice(0, 6),
      }));
      navigate(`/room/${code}`);
    });
  }, [ensureSocialIdentity, toastError]);

  const completeOnboarding = useCallback(async (input: OnboardingInput): Promise<string | null> => {
    const clean = normalizeUsername(input.username);
    if (usernameProblem(clean)) {
      return 'Usernames are 3-16 characters: lowercase letters, numbers and underscores.';
    }
    const availability = await checkUsernameFree(clean);
    if (availability === 'taken') return 'That username is already taken. Try another one.';
    ensureGuestToken();
    const displayName = (input.displayName?.trim() || clean).slice(0, 28);
    setData((prev) => ({
      ...prev,
      onboarded: true,
      profile: {
        ...prev.profile,
        username: clean,
        displayName,
        avatar: input.avatar || prev.profile.avatar,
        avatarColor: input.avatarColor ?? prev.profile.avatarColor,
        avatarConfig: input.avatarConfig ?? prev.profile.avatarConfig,
      },
    }));
    setAuthScreen(false);
    setSessionNotice(null);
    if (!cloudUserRef.current) {
      setIsGuest(true);
      writeGuest(true);
    }
    return null;
  }, []);

  const resetDemo = useCallback(() => {
    setData(seed());
    setRoomInvites([]);
    setBlocked([]);
    setSocialError(null);
    setSocialMissing([]);
    lastSocialSignatureRef.current = '';
    toast('Demo data reset', 'success');
  }, [toast]);

  const go = useCallback((path: string) => navigate(path), []);

  const continueAsGuest = useCallback(() => {
    const switchToFreshGuest = () => {
      clearSessionStorage();
      setCloudUser(null);
      setSocialReady(false);
      setRoomInvites([]);
      setBlocked([]);
      setSocialError(null);
      setSocialMissing([]);
      setPendingRoom(null);
      lastSocialSignatureRef.current = '';
      localProfileRef.current = null;
      setSessionNotice(null);
      setData(seed());
      setIsGuest(false);
      writeGuest(false);
      setAuthScreen(false);
      navigate('/home');
    };

    // A saved guest identity on this device resumes as-is: logging out never
    // deletes it — only the explicit delete-account action does.
    if (!cloudUserRef.current && readGuestToken()) {
      setIsGuest(true);
      writeGuest(true);
      setAuthScreen(false);
      setSessionNotice(null);
      navigate('/lobby');
      return;
    }

    // When a cloud session exists (or a previous identity is present), sign out
    // fully first so the guest never inherits the previous account.
    if (cloudUserRef.current || supabase) {
      signingOutRef.current = true;
      void (async () => {
        try {
          if (cloudUserRef.current) {
            await sendSocialPresence('offline').catch(() => {});
          }
          await signOutCloud();
        } finally {
          switchToFreshGuest();
          window.setTimeout(() => {
            signingOutRef.current = false;
          }, 1500);
        }
      })();
      return;
    }

    // No cloud configured: still wipe any stale local guest identity.
    switchToFreshGuest();
  }, []);

  const signOut = useCallback(() => {
    const finish = () => {
      if (isGuestRef.current && !cloudUserRef.current) {
        // Soft guest logout: the saved identity (token + local profile) stays
        // on this device. "Play as guest" resumes it; delete is separate.
        writeGuest(false);
        setIsGuest(false);
        setCloudUser(null);
        setSocialReady(false);
        setRoomInvites([]);
        setBlocked([]);
        setSocialError(null);
        setSocialMissing([]);
        setSessionNotice(null);
        setAuthScreen(false);
        setPendingRoom(null);
        lastSocialSignatureRef.current = '';
        navigate('/home');
        window.setTimeout(() => {
          signingOutRef.current = false;
        }, 1500);
        return;
      }
      clearSessionStorage();
      setCloudUser(null);
      setIsGuest(false);
      writeGuest(false);
      setSocialReady(false);
      setRoomInvites([]);
      setBlocked([]);
      setSocialError(null);
      setSocialMissing([]);
      setSessionNotice(null);
      setAuthScreen(false);
      setPendingRoom(null);
      lastSocialSignatureRef.current = '';
      localProfileRef.current = null;
      setData(seed());
      navigate('/home');
      window.setTimeout(() => {
        signingOutRef.current = false;
      }, 1500);
    };

    signingOutRef.current = true;
    void (async () => {
      try {
        if (cloudUserRef.current || (isGuestRef.current && socialReadyRef.current)) {
          await sendSocialPresence('offline').catch(() => {});
        }
        await signOutCloud();
      } finally {
        finish();
      }
    })();
  }, []);

  const deleteGuestAccount = useCallback(async () => {
    signingOutRef.current = true;
    try {
      if (isGuestRef.current && socialReadyRef.current) {
        await sendSocialPresence('offline').catch(() => {});
      }
      await deleteSocialGuest().catch(() => {});
    } finally {
      clearSessionStorage();
      setCloudUser(null);
      setIsGuest(false);
      writeGuest(false);
      setSocialReady(false);
      setRoomInvites([]);
      setBlocked([]);
      setSocialError(null);
      setSocialMissing([]);
      setSessionNotice(null);
      setAuthScreen(false);
      setPendingRoom(null);
      lastSocialSignatureRef.current = '';
      localProfileRef.current = null;
      setData(seed());
      navigate('/home');
      window.setTimeout(() => {
        signingOutRef.current = false;
      }, 1500);
    }
  }, []);

  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);
  const refreshSocial = useCallback(() => {
    void loadSocial();
  }, [loadSocial]);

  const roomInvitesError = Boolean(
    socialError &&
      roomInvites.length === 0 &&
      ['migration_pending', 'network', 'unconfigured', 'social_unavailable'].includes(socialError.code),
  );

  const value = useMemo<AppStore>(() => ({
    profile: data.profile,
    onboarded: data.onboarded,
    settings: data.settings,
    friends: data.friends,
    requests: data.requests,
    roomInvites,
    blocked,
    history: data.history,
    recentRoomCodes: data.recentRoomCodes,
    cloudUser,
    authReady,
    sessionNotice,
    clearSessionNotice,
    roomInvitesError,
    socialError,
    socialMissing,
    socialLoading,
    socialReady: socialIdentity,
    authScreen,
    setAuthScreen,
    isGuest,
    continueAsGuest,
    completeOnboarding,
    signOut,
    deleteGuestAccount,
    friendsDrawerOpen,
    setFriendsDrawerOpen,
    inviteFriendNow,
    dmFriend,
    setDmFriend,
    dmUnread,
    setDmUnread,
    lastRoomCode,
    forgetRoom,
    systemSettings,
    refreshSystemSettings,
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
    blockUser,
    unblockUser,
    sendRoomInvite,
    dismissInvite,
    joinInvite,
    refreshSocial,
    rememberRoom,
    resetDemo,
    pendingRoom,
    setPendingRoom,
    refreshCloudProfile,
    go,
  }), [data, cloudUser, authReady, sessionNotice, clearSessionNotice, roomInvites, blocked, roomInvitesError, socialError, socialMissing, socialLoading, socialIdentity, authScreen, isGuest, continueAsGuest, completeOnboarding, signOut, deleteGuestAccount, friendsDrawerOpen, setFriendsDrawerOpen, inviteFriendNow, dmFriend, setDmFriend, dmUnread, setDmUnread, lastRoomCode, forgetRoom, systemSettings, refreshSystemSettings, lang, dir, toasts, toast, achievementCelebration, dismissAchievementCelebration, updateProfile, changeUsername, updateSettings, addXp, recordMatch, unlockAchievement, sendFriendRequest, sendFriendRequestToId, acceptRequest, rejectRequest, removeFriend, blockUser, unblockUser, sendRoomInvite, dismissInvite, joinInvite, refreshSocial, rememberRoom, resetDemo, pendingRoom, refreshCloudProfile, go]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppStore {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
