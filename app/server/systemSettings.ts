/**
 * System-wide settings stored in public.system_settings (key/value JSON).
 * Defaults live here; the database overrides them. Admins edit them through
 * POST /admin/settings (validated by sanitizeSystemSettings).
 */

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

export const VIP_BANNER_STYLES = ['royal', 'neon', 'fire', 'ocean', 'galaxy'] as const;
export type VipBannerStyle = (typeof VIP_BANNER_STYLES)[number];
export const VIP_ROOM_THEMES = ['royal', 'neon', 'fire', 'ocean', 'galaxy', 'candy', 'forest', 'ice', 'aurora', 'midnight', 'sakura'] as const;
export type VipRoomTheme = (typeof VIP_ROOM_THEMES)[number];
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

/** camelCase setting -> snake_case storage key */
export const SYSTEM_KEY_MAP: Record<keyof SystemSettings, string> = {
  defaultRoundSeconds: 'default_round_seconds',
  defaultPointsGoal: 'default_points_goal',
  defaultMaxPlayers: 'default_max_players',
  guessPoints: 'guess_points',
  drawerPerGuess: 'drawer_per_guess',
  drawerAllBonus: 'drawer_all_bonus',
  choosingSeconds: 'choosing_seconds',
  roundEndSeconds: 'round_end_seconds',
  hostGraceSeconds: 'host_grace_seconds',
  chatEnabled: 'chat_enabled',
  dmEnabled: 'dm_enabled',
  reportsEnabled: 'reports_enabled',
  registrationsOpen: 'registrations_open',
  maintenanceMode: 'maintenance_mode',
  maintenanceText: 'maintenance_text',
  announcementEnabled: 'announcement_enabled',
  announcementText: 'announcement_text',
  xpBase: 'xp_base',
  xpExponent: 'xp_exponent',
  joinRatePerMin: 'join_rate_per_min',
  chatRatePer10s: 'chat_rate_per_10s',
  strokeRatePer10s: 'stroke_rate_per_10s',
  emptyRoomGraceSeconds: 'empty_room_grace_seconds',
  presenceStaleSeconds: 'presence_stale_seconds',
  inviteTtlMinutes: 'invite_ttl_minutes',
  reportCooldownSeconds: 'report_cooldown_seconds',
  vipEnabled: 'vip_enabled',
  vipMonthlyPrice: 'vip_monthly_price',
  vipYearlyPrice: 'vip_yearly_price',
  vipLifetimePrice: 'vip_lifetime_price',
  vipFrameEnabled: 'vip_frame_enabled',
  vipBadgeEnabled: 'vip_badge_enabled',
  vipNameEnabled: 'vip_name_enabled',
  vipJoinSoundEnabled: 'vip_join_sound_enabled',
  vipBannerEnabled: 'vip_banner_enabled',
  vipInviteSpecialEnabled: 'vip_invite_special_enabled',
  vipBannersAllowed: 'vip_banners_allowed',
  vipRoomThemeEnabled: 'vip_room_theme_enabled',
  vipRoomThemesAllowed: 'vip_room_themes_allowed',
  vipFrame: 'vip_frame',
  vipFrameStyles: 'vip_frame_styles',
  friendRequestNotifications: 'friend_request_notifications',
  profileLikesEnabled: 'profile_likes_enabled',
  savedDrawingsMax: 'saved_drawings_max',
  vipSavedDrawingsMax: 'vip_saved_drawings_max',
  achievementsEnabled: 'achievements_enabled',
  roomInvitesEnabled: 'room_invites_enabled',
  guestPlayEnabled: 'guest_play_enabled',
  supportContact: 'support_contact',
  adminContactUsername: 'admin_contact_username',
  maxChatLength: 'max_chat_length',
  welcomeText: 'welcome_text',
  vipEntrySoundsAllowed: 'vip_entry_sounds_allowed',
  vipEntryFxEnabled: 'vip_entry_fx_enabled',
};

const RANGES: Partial<Record<keyof SystemSettings, [number, number]>> = {
  defaultRoundSeconds: [30, 180],
  defaultPointsGoal: [0, 7000],
  defaultMaxPlayers: [2, 50],
  drawerPerGuess: [0, 500],
  drawerAllBonus: [0, 1000],
  choosingSeconds: [3, 60],
  roundEndSeconds: [1, 30],
  hostGraceSeconds: [0, 300],
  xpBase: [50, 5000],
  joinRatePerMin: [1, 60],
  chatRatePer10s: [1, 60],
  strokeRatePer10s: [30, 1000],
  emptyRoomGraceSeconds: [5, 600],
  presenceStaleSeconds: [10, 600],
  inviteTtlMinutes: [1, 120],
  reportCooldownSeconds: [0, 3600],
  savedDrawingsMax: [1, 10],
  maxChatLength: [40, 500],
  vipSavedDrawingsMax: [1, 30],
};

const BOOL_KEYS: (keyof SystemSettings)[] = [
  'chatEnabled',
  'dmEnabled',
  'reportsEnabled',
  'registrationsOpen',
  'maintenanceMode',
  'announcementEnabled',
  'vipEnabled',
  'vipFrameEnabled',
  'vipBadgeEnabled',
  'vipNameEnabled',
  'vipJoinSoundEnabled',
  'vipBannerEnabled',
  'vipInviteSpecialEnabled',
  'vipRoomThemeEnabled',
  'friendRequestNotifications',
  'profileLikesEnabled',
  'achievementsEnabled',
  'roomInvitesEnabled',
  'guestPlayEnabled',
  'vipEntryFxEnabled',
];

const STRING_KEYS: (keyof SystemSettings)[] = ['announcementText', 'maintenanceText', 'vipMonthlyPrice', 'vipYearlyPrice', 'vipLifetimePrice', 'supportContact', 'adminContactUsername', 'welcomeText'];

/** Validate an admin-supplied partial settings object (camelCase keys). */
export function sanitizeSystemSettings(input: unknown): Partial<SystemSettings> {
  if (!input || typeof input !== 'object') return {};
  const raw = input as Record<string, unknown>;
  const out: Partial<SystemSettings> = {};
  for (const key of Object.keys(SYSTEM_KEY_MAP) as (keyof SystemSettings)[]) {
    const value = raw[key];
    if (value === undefined) continue;
    if (key === 'vipBannersAllowed') {
      if (!Array.isArray(value)) continue;
      const allowed = value.filter((v): v is string => typeof v === 'string' && (VIP_BANNER_STYLES as readonly string[]).includes(v));
      out.vipBannersAllowed = allowed.length ? allowed : [...VIP_BANNER_STYLES];
    } else if (key === 'vipRoomThemesAllowed') {
      if (!Array.isArray(value)) continue;
      const allowed = value.filter((v): v is string => typeof v === 'string' && (VIP_ROOM_THEMES as readonly string[]).includes(v));
      out.vipRoomThemesAllowed = allowed.length ? allowed : [...VIP_ROOM_THEMES];
    } else if (key === 'vipFrameStyles') {
      if (!Array.isArray(value)) continue;
      const allowed = value.filter((v): v is string => typeof v === 'string' && (VIP_FRAME_STYLES as readonly string[]).includes(v));
      out.vipFrameStyles = allowed.length ? allowed : [...VIP_FRAME_STYLES];
    } else if (key === 'vipEntrySoundsAllowed') {
      if (!Array.isArray(value)) continue;
      const allowed = value.filter((v): v is string => typeof v === 'string' && (VIP_ENTRY_SOUNDS as readonly string[]).includes(v));
      out.vipEntrySoundsAllowed = allowed.length ? allowed : [...VIP_ENTRY_SOUNDS];
    } else if (key === 'vipFrame') {
      if (typeof value !== 'string') continue;
      if (!(VIP_FRAME_STYLES as readonly string[]).includes(value)) continue;
      out.vipFrame = value;
    } else if (key === 'guessPoints') {
      if (!Array.isArray(value)) continue;
      const points = value
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
        .map((n) => Math.max(0, Math.min(5000, Math.floor(n))))
        .slice(0, 8);
      if (points.length) out.guessPoints = points;
    } else if (key === 'xpExponent') {
      if (typeof value === 'number' && Number.isFinite(value)) out.xpExponent = Math.max(1, Math.min(2.5, value));
    } else if (STRING_KEYS.includes(key)) {
      if (typeof value === 'string') (out as Record<string, unknown>)[key] = value.slice(0, 300);
    } else if (BOOL_KEYS.includes(key)) {
      if (typeof value === 'boolean') (out as Record<string, unknown>)[key] = value;
    } else {
      const range = RANGES[key];
      if (typeof value === 'number' && Number.isFinite(value) && range) {
        out[key] = Math.max(range[0], Math.min(range[1], Math.floor(value))) as never;
      }
    }
  }
  return out;
}

export interface SystemEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

/**
 * MD-20 fail-safe defaults: when settings cannot be read and no last-known
 * copy exists, moderation-sensitive switches close instead of silently
 * re-opening (maintenance on, registrations/DM/reports/invites off).
 */
export const FAIL_SAFE_SETTINGS: SystemSettings = {
  ...SYSTEM_DEFAULTS,
  maintenanceMode: true,
  maintenanceText: 'MIMO DRAW is temporarily unavailable. Please come back soon.',
  registrationsOpen: false,
  guestPlayEnabled: false,
  dmEnabled: false,
  reportsEnabled: false,
  roomInvitesEnabled: false,
  profileLikesEnabled: false,
};

let lastKnownSettings: SystemSettings | null = null;

/** Test hook: forget the last-known settings copy. */
export function resetSystemSettingsCache(): void {
  lastKnownSettings = null;
}

/**
 * Reads every row and merges over the defaults. Never throws.
 * Unconfigured (local dev): plain defaults. Configured but unreadable:
 * last-known copy if we have one, otherwise FAIL_SAFE_SETTINGS (MD-20).
 */
export async function fetchSystemSettings(
  env: SystemEnv,
  fetchFn: typeof fetch = fetch,
): Promise<SystemSettings> {
  const url = env.SUPABASE_URL?.replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { ...SYSTEM_DEFAULTS };
  try {
    const response = await fetchFn(`${url}/rest/v1/system_settings?select=key,value`, {
      headers: { apikey: key, authorization: `Bearer ${key}`, accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return lastKnownSettings ?? { ...FAIL_SAFE_SETTINGS };
    const rows = (await response.json()) as { key: string; value: unknown }[];
    const reverse: Record<string, keyof SystemSettings> = {};
    for (const [camel, snake] of Object.entries(SYSTEM_KEY_MAP)) reverse[snake] = camel as keyof SystemSettings;
    const partial: Record<string, unknown> = {};
    for (const row of rows ?? []) {
      const camel = reverse[row.key];
      if (camel) partial[camel] = row.value;
    }
    lastKnownSettings = { ...SYSTEM_DEFAULTS, ...sanitizeSystemSettings(partial) };
    return lastKnownSettings;
  } catch {
    return lastKnownSettings ?? { ...FAIL_SAFE_SETTINGS };
  }
}
