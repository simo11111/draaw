/**
 * Client for the Worker's real-time social API (/social/*).
 *
 * Signed-in players authenticate with their Supabase access token; guests
 * authenticate with the random token kept in localStorage and registered as a
 * real profile through the Worker. Every mutation is performed server-side
 * (service role + RLS), never directly against Postgres from the browser.
 */
import { config } from '../config';
import { findPlayerByUsername, supabase } from './supabase';

export const GUEST_TOKEN_KEY = 'mimo-draw:guest-token';
export const PRESENCE_HEARTBEAT_MS = 20_000;
/** After this many missed heartbeats a player is shown as offline. */
export const PRESENCE_STALE_MS = 55_000;

export type SocialPresence = 'online' | 'in_room' | 'offline';

export interface AvatarConfig {
  color: string;
  eyes: string;
  mouth: string;
  accessory: string;
}

export interface SocialProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarColor?: string | null;
  avatarConfig?: AvatarConfig | null;
  avatarUrl?: string | null;
  isVip?: boolean;
  vipFrame?: string;
  level: number;
  country?: string | null;
}

export interface SocialFriend extends SocialProfile {
  presence: SocialPresence;
  roomCode?: string | null;
  lastSeenAt?: string | null;
}

export interface SocialRequest {
  id: string;
  profile: SocialProfile;
  createdAt: string;
}

export interface SocialInvite {
  id: string;
  sender: SocialProfile;
  roomCode: string;
  roomName: string;
  createdAt: string;
  expiresAt: string;
}

export interface SocialState {
  friends: SocialFriend[];
  incoming: SocialRequest[];
  outgoing: SocialRequest[];
  invites: SocialInvite[];
  blocked: SocialProfile[];
  /** Tables that are not created yet (migration 0009 pending). */
  missingTables?: string[];
}

export interface SocialError {
  code: string;
  message: string;
}

export interface SocialResult<T> {
  data?: T;
  error?: SocialError;
}

export function socialEnabled(): boolean {
  return Boolean(config.apiBaseUrl);
}

function socialUrl(path: string): string {
  return `${(config.apiBaseUrl ?? '').replace(/\/+$/, '')}${path}`;
}

// ---------------------------------------------------------------- guest token

export function readGuestToken(): string | null {
  try {
    const value = localStorage.getItem(GUEST_TOKEN_KEY);
    return value && /^[a-f0-9]{32,128}$/i.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function createGuestToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let token = '';
  for (const byte of bytes) token += byte.toString(16).padStart(2, '0');
  return token;
}

/** Returns the browser's persistent guest credential, creating it once. */
export function ensureGuestToken(): string {
  const existing = readGuestToken();
  if (existing) return existing;
  const token = createGuestToken();
  try {
    localStorage.setItem(GUEST_TOKEN_KEY, token);
  } catch {
    /* storage unavailable: token lives for this page only */
  }
  return token;
}

/** Deletes the guest credential so the next guest session gets a fresh identity. */
export function clearGuestToken(): void {
  try {
    localStorage.removeItem(GUEST_TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- presence helpers

/** Converts a stored presence row into the status shown to other players. */
export function effectivePresence(
  status: SocialPresence | string | null | undefined,
  lastSeenAt: string | null | undefined,
  now = Date.now(),
): SocialPresence {
  if (status !== 'online' && status !== 'in_room') return 'offline';
  const seen = lastSeenAt ? Date.parse(lastSeenAt) : 0;
  if (!Number.isFinite(seen) || seen <= 0 || now - seen > PRESENCE_STALE_MS) return 'offline';
  return status;
}

// ---------------------------------------------------------------- HTTP

async function identityHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) {
        headers.authorization = `Bearer ${token}`;
        return headers;
      }
    } catch {
      /* fall through to guest credentials */
    }
  }
  const guest = readGuestToken();
  if (guest) headers['x-guest-token'] = guest;
  return headers;
}

async function socialCall<T>(
  path: string,
  init: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown; guestToken?: string } = {},
): Promise<SocialResult<T>> {
  if (!socialEnabled()) {
    return { error: { code: 'unconfigured', message: 'The live social service is not configured for this build.' } };
  }
  try {
    const headers = await identityHeaders();
    if (init.guestToken) headers['x-guest-token'] = init.guestToken;
    const response = await fetch(socialUrl(path), {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      /* not JSON */
    }
    if (!response.ok) {
      const body = (payload ?? {}) as { error?: string; message?: string };
      return {
        error: {
          code: body.error ?? `http_${response.status}`,
          message: body.message ?? `Request failed (${response.status}).`,
        },
      };
    }
    return { data: payload as T };
  } catch {
    return { error: { code: 'network', message: 'Could not reach the social service. Check your connection and try again.' } };
  }
}

// ---------------------------------------------------------------- endpoints

export interface RegisterGuestInput {
  token: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarColor?: string | null;
}

export async function registerGuestSocial(
  input: RegisterGuestInput,
): Promise<{ profileId?: string; username?: string; created?: boolean; error?: SocialError }> {
  const result = await socialCall<{ profileId: string; username?: string | null; created?: boolean }>('/social/register', {
    method: 'POST',
    body: input,
    guestToken: input.token,
  });
  if (result.error) return { error: result.error };
  return {
    profileId: result.data?.profileId,
    username: result.data?.username ?? undefined,
    created: result.data?.created,
  };
}

export interface GuestProfilePatch {
  username?: string;
  displayName?: string;
  avatar?: string;
  avatarColor?: string | null;
  avatarConfig?: AvatarConfig | null;
  avatarUrl?: string | null;
  isVip?: boolean;
  avatarFrame?: string;
  vipBanner?: string;
  vipRoomTheme?: string;
  vipFrame?: string;
  vipEntrySound?: string;
  bio?: string;
  country?: string | null;
  privacy?: string;
}

export async function updateSocialProfile(patch: GuestProfilePatch): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/profile', { method: 'POST', body: patch });
  return result.error ? { error: result.error } : {};
}

// ---------------------------------------------------------------- system settings

export interface SystemSettings {
  defaultRoundSeconds: number;
  defaultPointsGoal: number;
  defaultMaxPlayers: number;
  guessPoints: number[];
  drawerPerGuess: number;
  drawerAllBonus: number;
  choosingSeconds: number;
  roundEndSeconds: number;
  hostGraceSeconds: number;
  chatEnabled: boolean;
  dmEnabled: boolean;
  reportsEnabled: boolean;
  registrationsOpen: boolean;
  maintenanceMode: boolean;
  maintenanceText: string;
  announcementEnabled: boolean;
  announcementText: string;
  xpBase: number;
  xpExponent: number;
  joinRatePerMin: number;
  chatRatePer10s: number;
  strokeRatePer10s: number;
  emptyRoomGraceSeconds: number;
  presenceStaleSeconds: number;
  inviteTtlMinutes: number;
  reportCooldownSeconds: number;
  vipEnabled: boolean;
  vipMonthlyPrice: string;
  vipYearlyPrice: string;
  vipLifetimePrice: string;
  vipFrameEnabled: boolean;
  vipBadgeEnabled: boolean;
  vipNameEnabled: boolean;
  vipJoinSoundEnabled: boolean;
  vipBannerEnabled: boolean;
  vipInviteSpecialEnabled: boolean;
  vipBannersAllowed: string[];
  vipRoomThemeEnabled: boolean;
  vipRoomThemesAllowed: string[];
  vipFrame?: string;
  vipFrameStyles: string[];
  friendRequestNotifications: boolean;
  profileLikesEnabled: boolean;
  savedDrawingsMax: number;
  vipSavedDrawingsMax: number;
  achievementsEnabled: boolean;
  roomInvitesEnabled: boolean;
  guestPlayEnabled: boolean;
  supportContact: string;
  adminContactUsername: string;
  maxChatLength: number;
  welcomeText: string;
  vipEntrySoundsAllowed: string[];
  vipEntryFxEnabled: boolean;
}

export const VIP_ROOM_THEMES = ['royal', 'neon', 'fire', 'ocean', 'galaxy', 'candy', 'forest', 'ice', 'aurora', 'midnight', 'sakura'] as const;
export type VipRoomTheme = (typeof VIP_ROOM_THEMES)[number];

export const VIP_BANNER_STYLES = ['royal', 'neon', 'fire', 'ocean', 'galaxy'] as const;
export type VipBannerStyle = (typeof VIP_BANNER_STYLES)[number];

export const VIP_FRAME_STYLES = ['ring', 'orbit', 'glow', 'sparkles', 'rainbow', 'aurora', 'inferno', 'prism', 'sakura', 'nebula', 'phoenix', 'crystal', 'dragon', 'flamecore', 'storm'] as const;
export const VIP_ENTRY_SOUNDS = ['chime', 'fanfare', 'sparkle', 'drums', 'magic', 'anime', 'hero', 'taiko', 'orchestra', 'phoenix'] as const;
export type VipEntrySound = (typeof VIP_ENTRY_SOUNDS)[number];
export type VipFrameStyle = (typeof VIP_FRAME_STYLES)[number];

export const SYSTEM_DEFAULTS: SystemSettings = {
  defaultRoundSeconds: 80,
  defaultPointsGoal: 4000,
  defaultMaxPlayers: 20,
  guessPoints: [300, 200, 150, 100, 50],
  drawerPerGuess: 15,
  drawerAllBonus: 30,
  choosingSeconds: 12,
  roundEndSeconds: 6,
  hostGraceSeconds: 30,
  chatEnabled: true,
  dmEnabled: true,
  reportsEnabled: true,
  registrationsOpen: true,
  maintenanceMode: false,
  maintenanceText: '',
  announcementEnabled: false,
  announcementText: '',
  xpBase: 500,
  xpExponent: 1.35,
  joinRatePerMin: 5,
  chatRatePer10s: 8,
  strokeRatePer10s: 300,
  emptyRoomGraceSeconds: 20,
  presenceStaleSeconds: 55,
  inviteTtlMinutes: 10,
  reportCooldownSeconds: 10,
  vipEnabled: true,
  vipMonthlyPrice: '$4.99',
  vipYearlyPrice: '$39.99',
  vipLifetimePrice: '$99.99',
  vipFrameEnabled: true,
  vipBadgeEnabled: true,
  vipNameEnabled: true,
  vipJoinSoundEnabled: true,
  vipBannerEnabled: true,
  vipInviteSpecialEnabled: true,
  vipBannersAllowed: [...VIP_BANNER_STYLES],
  vipRoomThemeEnabled: true,
  vipRoomThemesAllowed: [...VIP_ROOM_THEMES],
  vipFrame: 'ring',
  vipFrameStyles: [...VIP_FRAME_STYLES],
  friendRequestNotifications: true,
  profileLikesEnabled: true,
  savedDrawingsMax: 3,
  vipSavedDrawingsMax: 10,
  achievementsEnabled: true,
  roomInvitesEnabled: true,
  guestPlayEnabled: true,
  supportContact: '',
  adminContactUsername: '',
  maxChatLength: 140,
  welcomeText: '',
  vipEntrySoundsAllowed: [...VIP_ENTRY_SOUNDS],
  vipEntryFxEnabled: true,
};

export async function fetchSystemSettings(): Promise<{ settings?: SystemSettings; error?: SocialError }> {
  const result = await socialCall<{ settings?: Partial<SystemSettings> }>('/social/system');
  if (result.error) return { error: result.error };
  return { settings: { ...SYSTEM_DEFAULTS, ...(result.data?.settings ?? {}) } };
}

/** Permanently deletes the guest profile behind the stored guest token. */
export async function deleteSocialGuest(): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/guest/delete', { method: 'POST', body: {} });
  return result.error ? { error: result.error } : {};
}

// ---------------------------------------------------------------- profile likes

export async function toggleProfileLike(targetId: string): Promise<{ error?: SocialError; data?: { liked: boolean; likes: number } }> {
  const result = await socialCall<{ ok: boolean; liked: boolean; likes: number }>('/social/profile/like', {
    method: 'POST',
    body: { targetId },
  });
  if (result.error) return { error: result.error };
  return { data: { liked: result.data?.liked ?? false, likes: result.data?.likes ?? 0 } };
}

export async function getProfileLikeInfo(targetId: string): Promise<{ error?: SocialError; data?: { likedByMe: boolean; likes: number } }> {
  const result = await socialCall<{ likedByMe: boolean; likes: number }>(`/social/like?targetId=${encodeURIComponent(targetId)}`);
  if (result.error) return { error: result.error };
  return { data: { likedByMe: result.data?.likedByMe ?? false, likes: result.data?.likes ?? 0 } };
}

// ---------------------------------------------------------------- direct messages

export interface DmMessage {
  id: string;
  senderId: string;
  receiverId: string;
  body: string;
  createdAt: string;
  readAt: string | null;
}

export interface DmConversationSummary {
  userId: string;
  lastBody: string;
  lastAt: string;
  unread: number;
}

export async function sendDirectMessage(toUserId: string, body: string): Promise<{ message?: DmMessage; error?: SocialError }> {
  const result = await socialCall<{ ok: boolean; message?: DmMessage }>('/social/dm/send', { method: 'POST', body: { toUserId, body } });
  return result.error ? { error: result.error } : { message: result.data?.message };
}

export async function fetchDmConversation(userId: string): Promise<{ messages?: DmMessage[]; error?: SocialError }> {
  const result = await socialCall<{ messages?: DmMessage[] }>(`/social/dm/conversation?with=${encodeURIComponent(userId)}`);
  return result.error ? { error: result.error } : { messages: result.data?.messages ?? [] };
}

export async function fetchDmInbox(): Promise<{ conversations?: DmConversationSummary[]; error?: SocialError }> {
  const result = await socialCall<{ conversations?: DmConversationSummary[] }>('/social/dm/inbox');
  return result.error ? { error: result.error } : { conversations: result.data?.conversations ?? [] };
}

export async function markDmRead(userId: string): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/dm/read', { method: 'POST', body: { with: userId } });
  return result.error ? { error: result.error } : {};
}

export async function fetchSocialState(): Promise<{ state?: SocialState; error?: SocialError }> {
  const result = await socialCall<SocialState>('/social/state');
  return result.error ? { error: result.error } : { state: result.data };
}

export async function searchSocialPlayers(term: string): Promise<{ players?: SocialProfile[]; error?: SocialError }> {
  const result = await socialCall<{ players: SocialProfile[] }>(`/social/search?q=${encodeURIComponent(term.trim().slice(0, 40))}`);
  return result.error ? { error: result.error } : { players: result.data?.players ?? [] };
}

/**
 * Checks whether a username is free. Uses the Worker (works for guests too)
 * and falls back to the Supabase lookup helper if the Worker is unreachable.
 */
export async function checkUsernameFree(username: string): Promise<'free' | 'taken' | 'unknown'> {
  const clean = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,16}$/.test(clean)) return 'unknown';
  if (socialEnabled()) {
    const result = await socialCall<{ available: boolean }>(`/social/available?username=${encodeURIComponent(clean)}`);
    if (typeof result.data?.available === 'boolean') return result.data.available ? 'free' : 'taken';
    if (result.error && result.error.code !== 'network' && result.error.code !== 'unconfigured') return 'unknown';
  }
  if (supabase) {
    try {
      const viaRpc = await supabase.rpc('lookup_players', { term: clean, max_rows: 20 });
      if (!viaRpc.error && Array.isArray(viaRpc.data)) {
        return (viaRpc.data as { username?: string }[]).some((row) => row.username?.toLowerCase() === clean) ? 'taken' : 'free';
      }
    } catch {
      /* try the direct table read */
    }
    try {
      const viaTable = await supabase.from('profiles').select('id').eq('username', clean).maybeSingle();
      if (!viaTable.error) return viaTable.data ? 'taken' : 'free';
    } catch {
      /* unknown */
    }
    if (await findPlayerByUsername(clean)) return 'taken';
  }
  return socialEnabled() || supabase ? 'unknown' : 'free';
}

export async function socialFriendRequest(target: { username?: string; targetId?: string }): Promise<{ ok?: boolean; error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/request', { method: 'POST', body: target });
  return result.error ? { error: result.error } : { ok: true };
}

export async function socialRespondRequest(requestId: string, accept: boolean): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/request/respond', {
    method: 'POST',
    body: { id: requestId, accept },
  });
  return result.error ? { error: result.error } : {};
}

export async function socialCancelRequest(requestId: string): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/request/cancel', { method: 'POST', body: { id: requestId } });
  return result.error ? { error: result.error } : {};
}

export async function socialRemoveFriend(userId: string): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/friend/remove', { method: 'POST', body: { userId } });
  return result.error ? { error: result.error } : {};
}

export async function socialBlockUser(userId: string): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/block', { method: 'POST', body: { userId } });
  return result.error ? { error: result.error } : {};
}

export async function socialUnblockUser(userId: string): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/unblock', { method: 'POST', body: { userId } });
  return result.error ? { error: result.error } : {};
}

export async function sendFriendInvite(friendId: string, roomCode: string, roomName: string): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/invite', {
    method: 'POST',
    body: { friendId, roomCode, roomName },
  });
  return result.error ? { error: result.error } : {};
}

export async function respondFriendInvite(
  inviteId: string,
  accept: boolean,
): Promise<{ roomCode?: string; roomName?: string; error?: SocialError }> {
  const result = await socialCall<{ ok: boolean; roomCode?: string; roomName?: string }>('/social/invite/respond', {
    method: 'POST',
    body: { id: inviteId, accept },
  });
  if (result.error) return { error: result.error };
  return { roomCode: result.data?.roomCode, roomName: result.data?.roomName };
}

export async function sendSocialPresence(status: SocialPresence, roomCode?: string | null): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>('/social/presence', {
    method: 'POST',
    body: { status, roomCode: roomCode ?? null },
  });
  return result.error ? { error: result.error } : {};
}

// ---------------------------------------------------------------- saved drawings

export interface SavedDrawing {
  id: string;
  dataUrl: string;
  savedAt: string;
}

export async function saveDrawing(dataUrl: string): Promise<{ error?: SocialError; data?: { id: string; total: number } }> {
  const result = await socialCall<{ ok: boolean; id: string; total: number }>('/social/drawing', {
    method: 'POST',
    body: { dataUrl },
  });
  if (result.error) return { error: result.error };
  return { data: result.data };
}

export async function listDrawings(profileId?: string): Promise<{ error?: SocialError; data?: SavedDrawing[] }> {
  const qs = profileId ? `?profileId=${encodeURIComponent(profileId)}` : '';
  const result = await socialCall<{ drawings: SavedDrawing[] }>(`/social/drawings${qs}`);
  if (result.error) return { error: result.error };
  return { data: result.data?.drawings ?? [] };
}

export async function deleteDrawing(id: string): Promise<{ error?: SocialError }> {
  const result = await socialCall<{ ok: boolean }>(`/social/drawing/${encodeURIComponent(id)}`, { method: 'DELETE' });
  return result.error ? { error: result.error } : {};
}
