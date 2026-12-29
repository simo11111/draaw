/**
 * Real-time friends API for the MIMO DRAW Worker.
 *
 * Browsers never write social tables directly: signed-in players authenticate
 * with their Supabase access token, guests with the random token registered in
 * localStorage, and every read/write runs here with the service-role key.
 * That is what lets guest accounts (no Supabase auth user) have a real profile,
 * real presence and real friendships.
 *
 * Routes (all under /social):
 *   GET  /social/available?username=   - public username availability
 *   POST /social/register              - create/reuse a guest profile
 *   POST /social/profile               - update own profile (guest or signed in)
 *   GET  /social/like?targetId=        - like status for a profile (likedByMe + count)
 *   POST /social/profile/like         - toggle a like on a profile { targetId }
 *   GET  /social/state                 - friends + presence, requests, invites, blocks
 *   GET  /social/search?q=             - find players (excludes self + blocks)
 *   POST /social/request               - send friend request { username | targetId }
 *   POST /social/request/respond       - accept/decline { id, accept }
 *   POST /social/request/cancel        - withdraw own outgoing request { id }
 *   POST /social/friend/remove         - remove friendship { userId }
 *   POST /social/block                 - block a player { userId }
 *   POST /social/unblock               - unblock a player { userId }
 *   POST /social/invite                - invite a friend to a room { friendId, roomCode, roomName }
 *   POST /social/invite/respond        - accept/decline invite { id, accept }
 *   POST /social/presence              - heartbeat { status, roomCode }
 *   GET  /social/drawings             - list the current profile's saved drawings
 *   POST /social/drawing              - save a drawing image { dataUrl }
 *   DELETE /social/drawing/:id       - delete one of the current profile's drawings
 */
import { verifySupabaseJwt, type AuthEnv } from './auth';
import { fetchSystemSettings, VIP_BANNER_STYLES, VIP_ENTRY_SOUNDS, VIP_ROOM_THEMES } from './systemSettings';

export interface SocialEnv extends AuthEnv {
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GUEST_TOKEN_RE = /^[a-f0-9]{32,128}$/i;
const USERNAME_RE = /^[a-z0-9_]{3,16}$/;
const ROOM_CODE_RE = /^[A-Z0-9]{4,12}$/;

/** After this many missed heartbeats a player is reported offline. */
const PRESENCE_STALE_MS = 55_000;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

function fail(status: number, code: string, message: string): Response {
  return json({ error: code, message }, status);
}

class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const encoder = new TextEncoder();

function hex(buffer: ArrayBuffer): string {
  let out = '';
  for (const byte of new Uint8Array(buffer)) out += byte.toString(16).padStart(2, '0');
  return out;
}

async function sha256(value: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

// ---------------------------------------------------------------- Supabase REST

interface SbResponse {
  ok: boolean;
  status: number;
  data: unknown;
  code: string | null;
  message: string | null;
  missingTable: boolean;
}

async function sb(
  env: SocialEnv,
  path: string,
  init: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; prefer?: string } = {},
): Promise<SbResponse> {
  const base = (env.SUPABASE_URL ?? '').replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  const headers: Record<string, string> = {
    apikey: key,
    authorization: `Bearer ${key}`,
    accept: 'application/json',
  };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (init.prefer) headers.prefer = init.prefer;
  let response: Response;
  try {
    response = await fetch(`${base}/rest/v1/${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    return { ok: false, status: 503, data: null, code: 'network', message: 'Could not reach the database. Try again.', missingTable: false };
  }
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (response.ok) return { ok: true, status: response.status, data, code: null, message: null, missingTable: false };
  const err = (data ?? {}) as { code?: string; message?: string; details?: string; hint?: string };
  const message = err.message ?? err.details ?? err.hint ?? `Database request failed (${response.status}).`;
  const missingTable =
    (response.status === 404 && (err.code === 'PGRST205' || /could not find the table|does not exist|schema cache/i.test(message))) ||
    err.code === '42P01';
  return {
    ok: false,
    status: response.status,
    data,
    code: err.code ?? null,
    message,
    missingTable,
  };
}

function dbError(error: SbResponse, table: string): HttpError {
  if (error.missingTable) {
    return new HttpError(503, 'migration_pending', `The ${table} table is missing. Apply database migration 0009.`);
  }
  if (error.code === '23505') return new HttpError(409, 'conflict', 'That record already exists.');
  return new HttpError(502, 'server_error', error.message ?? 'The social service could not complete that request.');
}

function isColumnError(error: SbResponse): boolean {
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    /avatar_color/i.test(error.message ?? '') && /column|schema/i.test(error.message ?? '')
  );
}

function filterValue(value: string): string {
  return encodeURIComponent(value);
}

// ---------------------------------------------------------------- identity

type Identity = { profileId: string; kind: 'user' | 'guest' };

function requireEnv(env: SocialEnv): void {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new HttpError(503, 'social_unavailable', 'The social service is not configured on this server yet.');
  }
}

async function resolveIdentity(request: Request, env: SocialEnv): Promise<Identity> {
  requireEnv(env);
  let identity: Identity | null = null;
  const authorization = request.headers.get('authorization') ?? '';
  if (/^Bearer\s+/i.test(authorization)) {
    const token = authorization.replace(/^Bearer\s+/i, '').trim();
    const verified = await verifySupabaseJwt(token, env);
    if (!verified.ok) {
      throw new HttpError(401, 'unauthorized', 'Your session has expired. Sign in again.');
    }
    identity = { profileId: verified.user.id.toLowerCase(), kind: 'user' };
  } else {
    const guest = (request.headers.get('x-guest-token') ?? '').trim();
    if (guest) {
      if (!GUEST_TOKEN_RE.test(guest)) throw new HttpError(401, 'missing_token', 'That guest credential is not valid.');
      const hash = await sha256(guest.toLowerCase());
      const lookup = await sb(env, `guest_accounts?token_hash=eq.${hash}&select=profile_id&limit=1`);
      if (!lookup.ok) throw dbError(lookup, 'guest_accounts');
      const rows = (lookup.data ?? []) as { profile_id: string }[];
      if (!rows.length) {
        throw new HttpError(401, 'missing_token', 'Your guest profile is still connecting. Try again in a moment.');
      }
      identity = { profileId: rows[0].profile_id, kind: 'guest' };
    }
  }
  if (!identity) {
    throw new HttpError(401, 'missing_token', 'Sign in or start a guest profile first.');
  }
  // Moderation enforcement: banned/suspended accounts lose social access.
  const statusRows = await sb(env, `profiles?id=eq.${identity.profileId}&select=status&limit=1`);
  if (!statusRows.ok) throw dbError(statusRows, 'profiles');
  const status = ((statusRows.data ?? []) as { status: string }[])[0]?.status;
  if (status === 'banned' || status === 'deleted') throw new HttpError(403, 'account_banned', 'This account has been banned by a moderator.');
  if (status === 'suspended') throw new HttpError(403, 'account_suspended', 'This account is suspended by a moderator.');
  return identity;
}

// ---------------------------------------------------------------- profiles

interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  avatar_seed: string;
  avatar_color?: string | null;
  avatar_url?: string | null;
  avatar_config?: { color: string; eyes: string; mouth: string; accessory: string } | null;
  is_vip?: boolean | null;
  vip_until?: string | null;
  vip_banner?: string | null;
  vip_frame?: string | null;
  vip_entry_sound?: string | null;
  role?: string | null;
  vip_room_theme?: string | null;
  level: number;
  country: string | null;
}

interface PublicProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  avatarColor: string | null;
  avatarUrl: string | null;
  avatarConfig: { color: string; eyes: string; mouth: string; accessory: string } | null;
  isVip: boolean;
  vipBanner: string;
  vipRoomTheme: string;
  vipFrame: string;
  vipEntrySound: string;
  role: string;
  level: number;
  country: string | null;
}

const PROFILE_COLUMNS = 'id,username,display_name,avatar_seed,avatar_color,avatar_url,avatar_config,level,country,is_vip,vip_until,vip_banner,vip_room_theme,vip_frame,vip_entry_sound,role';

function toPublicProfile(row: ProfileRow): PublicProfile {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    avatar: row.avatar_seed || 'fox',
    avatarColor: row.avatar_color ?? null,
    avatarUrl: row.avatar_url ?? null,
    avatarConfig: row.avatar_config ?? null,
    isVip: Boolean(row.is_vip && (!row.vip_until || Date.parse(row.vip_until) > Date.now())),
    vipBanner: row.vip_banner || 'royal',
    vipFrame: row.vip_frame || 'ring',
    vipEntrySound: row.vip_entry_sound || 'chime',
    role: row.role || 'player',
    vipRoomTheme: row.vip_room_theme || 'royal',
    level: row.level ?? 1,
    country: row.country ?? null,
  };
}

async function selectProfiles(env: SocialEnv, query: string): Promise<ProfileRow[]> {
  const withColor = await sb(env, `profiles?select=${query}`);
  if (withColor.ok) return (withColor.data ?? []) as ProfileRow[];
  if (!isColumnError(withColor)) throw dbError(withColor, 'profiles');
  // 0008 may not be applied yet: keep the social system working without colours.
  const plain = await sb(env, `profiles?select=${query.replace(/\b(avatar_color|avatar_url|avatar_config|is_vip|vip_until|vip_banner|vip_frame|vip_room_theme|vip_entry_sound),?/g, '').replace(/^,|,$/g, '')}`);
  if (!plain.ok) throw dbError(plain, 'profiles');
  return (plain.data ?? []) as ProfileRow[];
}

async function fetchProfilesByIds(env: SocialEnv, ids: string[]): Promise<Map<string, PublicProfile>> {
  const unique = [...new Set(ids.filter((id) => UUID_RE.test(id)))];
  const map = new Map<string, PublicProfile>();
  for (let i = 0; i < unique.length; i += 80) {
    const chunk = unique.slice(i, i + 80);
    const rows = await selectProfiles(env, `${PROFILE_COLUMNS}&id=in.(${chunk.join(',')})`);
    for (const row of rows) map.set(row.id, toPublicProfile(row));
  }
  return map;
}

async function requireProfile(env: SocialEnv, id: string): Promise<ProfileRow> {
  const rows = await selectProfiles(env, `${PROFILE_COLUMNS}&id=eq.${filterValue(id)}&limit=1`);
  if (!rows.length) throw new HttpError(404, 'profile_missing', 'Your player profile could not be found.');
  return rows[0];
}

// ---------------------------------------------------------------- helpers

function readString(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function validAvatarSeed(value: string): boolean {
  return /^[a-zA-Z0-9_-]{1,20}$/.test(value);
}

function validAvatarColor(value: string): boolean {
  // Legacy colour ids, or a #RRGGBB hex picked in the avatar builder.
  return /^[a-zA-Z0-9_-]{1,30}$/.test(value) || /^#[0-9A-Fa-f]{6}$/.test(value);
}

async function areFriends(env: SocialEnv, a: string, b: string): Promise<boolean> {
  const [x, y] = a < b ? [a, b] : [b, a];
  const result = await sb(env, `friendships?user_a=eq.${x}&user_b=eq.${y}&select=user_a&limit=1`);
  if (!result.ok) throw dbError(result, 'friendships');
  return Array.isArray(result.data) && result.data.length > 0;
}

async function isBlockedEitherWay(env: SocialEnv, a: string, b: string): Promise<boolean> {
  const result = await sb(
    env,
    `profile_blocks?select=blocker_id&limit=1&or=(and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a}))`,
  );
  if (!result.ok) {
    if (result.missingTable) return false;
    throw dbError(result, 'profile_blocks');
  }
  return Array.isArray(result.data) && result.data.length > 0;
}

async function findProfileByUsername(env: SocialEnv, username: string): Promise<ProfileRow | null> {
  const rows = await selectProfiles(env, `${PROFILE_COLUMNS}&username=eq.${filterValue(username)}&limit=1`);
  return rows[0] ?? null;
}

function effectivePresence(
  row: { status?: string | null; last_seen_at?: string | null } | undefined,
  now = Date.now(),
  staleMs: number = PRESENCE_STALE_MS,
): 'online' | 'in_room' | 'offline' {
  if (!row || (row.status !== 'online' && row.status !== 'in_room')) return 'offline';
  const seen = row.last_seen_at ? Date.parse(row.last_seen_at) : 0;
  if (!Number.isFinite(seen) || now - seen > staleMs) return 'offline';
  return row.status;
}

// MD-21: largest legitimate body is a saved drawing (2.5M-char data URL).
export const MAX_SOCIAL_BODY_BYTES = 2_800_000;

export async function readBodyWithCap(
  request: Request,
  maxBytes: number,
): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new HttpError(413, 'body_too_large', 'That request is too large.');
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    throw new HttpError(413, 'body_too_large', 'That request is too large.');
  }
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  return readBodyWithCap(request, MAX_SOCIAL_BODY_BYTES);
}

// ---------------------------------------------------------------- handlers

async function handleAvailable(env: SocialEnv, url: URL): Promise<Response> {
  requireEnv(env);
  const username = (url.searchParams.get('username') ?? '').trim().toLowerCase();
  if (!USERNAME_RE.test(username)) return json({ available: false, username, reason: 'invalid' });
  const result = await sb(env, `profiles?username=eq.${filterValue(username)}&select=id&limit=1`);
  if (!result.ok) throw dbError(result, 'profiles');
  const available = !(Array.isArray(result.data) && result.data.length > 0);
  return json({ available, username });
}

async function handleRegisterGuest(request: Request, env: SocialEnv): Promise<Response> {
  requireEnv(env);
  const body = await readBody(request);
  const token = readString(body.token, 200).toLowerCase();
  if (!GUEST_TOKEN_RE.test(token)) throw new HttpError(400, 'invalid_token', 'A valid guest credential is required.');
  const hash = await sha256(token);
  const existing = await sb(env, `guest_accounts?token_hash=eq.${hash}&select=profile_id&limit=1`);
  if (!existing.ok) throw dbError(existing, 'guest_accounts');
  const existingRows = (existing.data ?? []) as { profile_id: string }[];
  if (existingRows.length) {
    const existingProfiles = await selectProfiles(
      env,
      `${PROFILE_COLUMNS}&id=eq.${existingRows[0].profile_id}&limit=1`,
    );
    return json({
      profileId: existingRows[0].profile_id,
      username: existingProfiles[0]?.username ?? null,
      created: false,
    });
  }
  const regSys = await fetchSystemSettings(env);
  if (!regSys.registrationsOpen || !regSys.guestPlayEnabled) {
    throw new HttpError(403, 'registrations_closed', 'New guest accounts are temporarily closed by the administrator.');
  }
  // Flood cap: at most ~300 brand-new guest profiles per hour across the
  // whole service (registration spam / bot farming guard).
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
  // Count guest registrations specifically (not OAuth sign-ups), and fail
  // closed if the check itself cannot run. The count-then-insert race is
  // bounded by this cap; a hard guarantee needs a DB-side constraint.
  const recentGuests = await sb(env, `guest_accounts?select=profile_id&created_at=gte.${hourAgo}&limit=301`);
  if (!recentGuests.ok) throw dbError(recentGuests, 'guest_accounts');
  if (Array.isArray(recentGuests.data) && recentGuests.data.length >= 300) {
    throw new HttpError(429, 'guest_rate_limited', 'Too many new guest accounts right now. Try again later.');
  }
  const requested = readString(body.username, 40).toLowerCase();
  if (!USERNAME_RE.test(requested)) {
    throw new HttpError(400, 'invalid_username', 'Usernames are 3-16 characters: lowercase letters, numbers and underscores.');
  }
  const displayName = readString(body.displayName, 80).slice(0, 28) || requested;
  const avatarRaw = readString(body.avatar, 40);
  const avatar = validAvatarSeed(avatarRaw) ? avatarRaw : 'fox';
  const colorRaw = body.avatarColor === null || body.avatarColor === undefined ? '' : readString(body.avatarColor, 40);
  const avatarColor = colorRaw && validAvatarColor(colorRaw) ? colorRaw : null;

  // Resolve username collisions from a race between two players: suffix the
  // handle rather than failing the guest's entry.
  let username = requested;
  let insertedId: string | null = null;
  for (let attempt = 0; attempt < 4 && !insertedId; attempt += 1) {
    if (attempt > 0) {
      const suffix = hex(crypto.getRandomValues(new Uint8Array(2)));
      username = `${requested.slice(0, Math.max(3, 16 - suffix.length - 1))}_${suffix}`;
    }
    const taken = await sb(env, `profiles?username=eq.${filterValue(username)}&select=id&limit=1`);
    if (!taken.ok) throw dbError(taken, 'profiles');
    if (Array.isArray(taken.data) && taken.data.length > 0) continue;
    const id = crypto.randomUUID();
    const baseRow = {
      id,
      username,
      display_name: displayName,
      avatar_seed: avatar,
      privacy: 'public',
    };
    let insert = await sb(env, 'profiles', {
      method: 'POST',
      body: avatarColor ? { ...baseRow, avatar_color: avatarColor } : baseRow,
      prefer: 'return=minimal',
    });
    if (!insert.ok && avatarColor && isColumnError(insert)) {
      insert = await sb(env, 'profiles', { method: 'POST', body: baseRow, prefer: 'return=minimal' });
    }
    if (insert.ok) {
      insertedId = id;
      break;
    }
    if (insert.code === '23505') continue;
    throw dbError(insert, 'profiles');
  }
  if (!insertedId) {
    throw new HttpError(409, 'username_taken', 'That username was just taken. Pick another one.');
  }
  const link = await sb(env, 'guest_accounts', {
    method: 'POST',
    body: { token_hash: hash, profile_id: insertedId },
    prefer: 'return=minimal',
  });
  if (!link.ok) {
    // Do not leave an orphan guest profile behind if the link failed.
    await sb(env, `profiles?id=eq.${insertedId}`, { method: 'DELETE' });
    throw dbError(link, 'guest_accounts');
  }
  return json({ profileId: insertedId, username, created: true });
}

async function handleProfile(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const body = await readBody(request);
  const patch: Record<string, unknown> = {};
  if (body.username !== undefined) {
    const username = readString(body.username, 40).toLowerCase();
    if (!USERNAME_RE.test(username)) {
      throw new HttpError(400, 'invalid_username', 'Usernames are 3-16 characters: lowercase letters, numbers and underscores.');
    }
    const clash = await sb(
      env,
      `profiles?username=eq.${filterValue(username)}&id=neq.${identity.profileId}&select=id&limit=1`,
    );
    if (!clash.ok) throw dbError(clash, 'profiles');
    if (Array.isArray(clash.data) && clash.data.length > 0) {
      throw new HttpError(409, 'username_taken', 'That username is already taken. Try another one.');
    }
    patch.username = username;
  }
  if (body.displayName !== undefined) {
    const displayName = readString(body.displayName, 80);
    if (!displayName) throw new HttpError(400, 'invalid_display_name', 'Display name cannot be empty.');
    patch.display_name = displayName.slice(0, 28);
  }
  if (body.avatar !== undefined) {
    const avatar = readString(body.avatar, 40);
    if (!validAvatarSeed(avatar)) throw new HttpError(400, 'invalid_avatar', 'Pick one of the available mascots.');
    patch.avatar_seed = avatar;
  }
  if (body.avatarColor !== undefined) {
    const raw = body.avatarColor === null ? '' : readString(body.avatarColor, 40);
    if (raw && !validAvatarColor(raw)) throw new HttpError(400, 'invalid_avatar_color', 'Unknown avatar colour.');
    patch.avatar_color = raw === '' || raw === 'auto' ? null : raw;
  }
  if (body.avatarUrl !== undefined) {
    if (body.avatarUrl === null) {
      patch.avatar_url = null;
    } else {
      const url = readString(body.avatarUrl, 500);
      if (!/^https:\/\//i.test(url)) throw new HttpError(400, 'invalid_avatar_url', 'Avatar photo must be an https URL.');
      patch.avatar_url = url;
    }
  }
  if (body.avatarConfig !== undefined) {
    if (body.avatarConfig === null) {
      patch.avatar_config = null;
    } else if (body.avatarConfig && typeof body.avatarConfig === 'object') {
      const cfg = body.avatarConfig as Record<string, unknown>;
      const part = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
      const config = { color: part(cfg.color, 20), eyes: part(cfg.eyes, 30), mouth: part(cfg.mouth, 30), accessory: part(cfg.accessory, 30) };
      if (!config.color && !config.eyes && !config.mouth && !config.accessory) throw new HttpError(400, 'invalid_avatar_config', 'Avatar character is empty.');
      patch.avatar_config = config;
    } else {
      throw new HttpError(400, 'invalid_avatar_config', 'Avatar character must be an object.');
    }
  }
  // MD-21: VIP cosmetics require an active VIP entitlement (or admin).
  // Resetting a field to its free default is always allowed, so expired
  // VIPs can clean up their profile.
  const vipFields: [string, string][] = [
    ['vipBanner', 'royal'],
    ['vipFrame', 'ring'],
    ['vipEntrySound', 'chime'],
    ['vipRoomTheme', 'royal'],
  ];
  const wantsVipCosmetic = vipFields.some(
    ([field, freeDefault]) => body[field] !== undefined && readString(body[field], 32) !== freeDefault,
  );
  if (wantsVipCosmetic) {
    const meRow = await sb(env, `profiles?select=is_vip,vip_until,role&id=eq.${identity.profileId}&limit=1`);
    if (!meRow.ok) throw dbError(meRow, 'profiles');
    const me = (Array.isArray(meRow.data) ? meRow.data[0] : undefined) as
      | { is_vip?: boolean | null; vip_until?: string | null; role?: string | null }
      | undefined;
    const entitled = Boolean(
      me && (me.role === 'admin' || (me.is_vip && (!me.vip_until || Date.parse(me.vip_until) > Date.now()))),
    );
    if (!entitled) throw new HttpError(403, 'vip_required', 'That style is a VIP perk.');
  }
  if (body.vipBanner !== undefined) {
    const style = readString(body.vipBanner, 32);
    const sys = await fetchSystemSettings(env);
    if (!(VIP_BANNER_STYLES as readonly string[]).includes(style) || !sys.vipBannersAllowed.includes(style)) {
      throw new HttpError(400, 'invalid_vip_banner', 'That banner style is not available.');
    }
    patch.vip_banner = style;
  }

  if (body.vipFrame !== undefined) {
    const frame = readString(body.vipFrame, 32);
    const allowed = ['ring','orbit','glow','sparkles','rainbow','aurora','inferno','prism','sakura','nebula','phoenix','crystal','dragon','flamecore','storm'];
    if (!allowed.includes(frame)) throw new HttpError(400, 'invalid_vip_frame', 'That frame style is not available.');
    patch.vip_frame = frame;
  }
  if (body.vipEntrySound !== undefined) {
    const sound = readString(body.vipEntrySound, 32);
    const sys = await fetchSystemSettings(env);
    if (!(VIP_ENTRY_SOUNDS as readonly string[]).includes(sound) || !sys.vipEntrySoundsAllowed.includes(sound)) {
      throw new HttpError(400, 'invalid_vip_entry_sound', 'That entry sound is not available.');
    }
    patch.vip_entry_sound = sound;
  }
  if (body.vipRoomTheme !== undefined) {
    const theme = readString(body.vipRoomTheme, 32);
    const sys = await fetchSystemSettings(env);
    if (!(VIP_ROOM_THEMES as readonly string[]).includes(theme) || !sys.vipRoomThemesAllowed.includes(theme)) {
      throw new HttpError(400, 'invalid_vip_room_theme', 'That room theme is not available.');
    }
    patch.vip_room_theme = theme;
  }
  if (body.avatarFrame !== undefined) {
    const frame = readString(body.avatarFrame, 16);
    if (!['none', 'bronze', 'silver', 'gold', 'crimson'].includes(frame)) {
      throw new HttpError(400, 'invalid_avatar_frame', 'Unknown avatar frame.');
    }
    patch.avatar_frame = frame;
  }
  if (body.bio !== undefined) patch.bio = readString(body.bio, 400).slice(0, 180);
  if (body.country !== undefined) {
    const raw = body.country === null ? '' : readString(body.country, 8).toUpperCase();
    if (raw && !/^[A-Z]{2}$/.test(raw)) throw new HttpError(400, 'invalid_country', 'Pick a valid country code.');
    patch.country = raw || null;
  }
  if (body.privacy !== undefined) {
    const privacy = readString(body.privacy, 16);
    if (!['public', 'friends', 'private'].includes(privacy)) throw new HttpError(400, 'invalid_privacy', 'Unknown privacy setting.');
    patch.privacy = privacy;
  }
  if (!Object.keys(patch).length) return json({ ok: true });
  const updated = await sb(env, `profiles?id=eq.${identity.profileId}`, {
    method: 'PATCH',
    body: patch,
    prefer: 'return=minimal',
  });
  if (!updated.ok) {
    if (updated.code === '23505') throw new HttpError(409, 'username_taken', 'That username is already taken. Try another one.');
    if ((patch.avatar_color !== undefined || patch.avatar_url !== undefined || patch.avatar_config !== undefined || patch.vip_entry_sound !== undefined) && isColumnError(updated)) {
      delete patch.avatar_color;
      delete patch.avatar_url;
      delete patch.avatar_config;
      delete patch.vip_entry_sound;
      if (!Object.keys(patch).length) return json({ ok: true });
      const retry = await sb(env, `profiles?id=eq.${identity.profileId}`, { method: 'PATCH', body: patch, prefer: 'return=minimal' });
      if (!retry.ok) throw dbError(retry, 'profiles');
      return json({ ok: true });
    }
    throw dbError(updated, 'profiles');
  }
  return json({ ok: true, username: patch.username });
}

/** Permanently deletes a guest profile (and cascades its social data). */
async function handleGuestDelete(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  if (identity.kind !== 'guest') {
    throw new HttpError(403, 'guest_only', 'Only guest accounts can be deleted here. Sign in with a guest session first.');
  }
  const unlink = await sb(env, `guest_accounts?profile_id=eq.${identity.profileId}`, { method: 'DELETE' });
  if (!unlink.ok) throw dbError(unlink, 'guest_accounts');
  const removed = await sb(env, `profiles?id=eq.${identity.profileId}`, { method: 'DELETE' });
  if (!removed.ok) throw dbError(removed, 'profiles');
  return json({ ok: true });
}

interface DmRow {
  id: string;
  sender_id: string;
  receiver_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
}

function toDmMessage(row: DmRow) {
  return { id: row.id, senderId: row.sender_id, receiverId: row.receiver_id, body: row.body, createdAt: row.created_at, readAt: row.read_at };
}

const reportHits = new Map<string, number>();

/** MD-21: keep the in-isolate report limiter bounded and self-pruning. */
export function pruneReportHits(
  hits: Map<string, number>,
  now: number,
  cooldownMs: number,
  maxEntries = 10_000,
): void {
  for (const [id, at] of hits) {
    if (now - at >= cooldownMs) hits.delete(id);
  }
  while (hits.size > maxEntries) {
    const oldest = hits.keys().next().value as string | undefined;
    if (!oldest) break;
    hits.delete(oldest);
  }
}

/** Files a moderation report for signed-in players and guests alike. */
async function handleReport(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const sys = await fetchSystemSettings(env);
  if (!sys.reportsEnabled) {
    throw new HttpError(403, 'reports_disabled', 'Reports are turned off by the administrator.');
  }
  const now = Date.now();
  pruneReportHits(reportHits, now, sys.reportCooldownSeconds * 1000);
  if (now - (reportHits.get(identity.profileId) ?? 0) < sys.reportCooldownSeconds * 1000) {
    throw new HttpError(429, 'rate_limited', 'Please wait a few seconds between reports.');
  }
  reportHits.set(identity.profileId, now);
  const body = await readBody(request);
  const reason = readString(body.reason, 200);
  if (reason.length < 3) throw new HttpError(400, 'invalid_reason', 'Describe the problem in a few words.');
  const rawTarget = readString(body.reportedUserId ?? body.reportedId, 80);
  const stripped = rawTarget.startsWith('u_') ? rawTarget.slice(2) : rawTarget;
  const reportedId = UUID_RE.test(stripped) ? stripped : null;
  const inserted = await sb(env, 'reports', {
    method: 'POST',
    body: {
      reporter_id: identity.profileId,
      reported_user_id: reportedId,
      room_code: readString(body.roomCode, 12).toUpperCase() || null,
      reason,
      details: readString(body.details, 1000) || null,
    },
    prefer: 'return=minimal',
  });
  if (!inserted.ok) throw dbError(inserted, 'reports');
  return json({ ok: true });
}

async function handleDmSend(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  if (!(await fetchSystemSettings(env)).dmEnabled) {
    throw new HttpError(403, 'dms_disabled', 'Private messages are turned off by the administrator.');
  }
  const body = await readBody(request);
  const receiverId = readString(body.toUserId ?? body.receiverId, 64);
  const text = readString(body.body ?? body.text, 500);
  if (!UUID_RE.test(receiverId)) throw new HttpError(400, 'invalid_receiver', 'Choose a player to message.');
  if (!text) throw new HttpError(400, 'empty_message', 'Write a message first.');
  const dmMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const dmRecent = await sb(env, `dm_messages?select=id&sender_id=eq.${identity.profileId}&created_at=gte.${dmMinuteAgo}&limit=16`);
  if (dmRecent.ok && Array.isArray(dmRecent.data) && dmRecent.data.length >= 15) {
    throw new HttpError(429, 'dm_rate_limited', 'Slow down a little.');
  }
  if (receiverId === identity.profileId) throw new HttpError(400, 'dm_self', 'You cannot message yourself.');
  if (await isBlockedEitherWay(env, identity.profileId, receiverId)) {
    throw new HttpError(403, 'blocked', 'You cannot message this player.');
  }
  const receiverIsAdmin = await sb(env, `profiles?select=role&id=eq.${filterValue(receiverId)}&limit=1`)
    .then((r) => r.ok && Array.isArray(r.data) && (r.data[0] as { role?: string } | undefined)?.role === 'admin')
    .catch(() => false);
  if (!receiverIsAdmin && !(await areFriends(env, identity.profileId, receiverId))) {
    throw new HttpError(403, 'not_friends', 'You can only message friends. Add them first.');
  }
  const inserted = await sb(env, 'dm_messages', {
    method: 'POST',
    body: { sender_id: identity.profileId, receiver_id: receiverId, body: text },
    prefer: 'return=representation',
  });
  if (!inserted.ok) throw dbError(inserted, 'dm_messages');
  const row = ((inserted.data ?? []) as DmRow[])[0];
  return json({ ok: true, message: row ? toDmMessage(row) : null });
}

async function handleDmConversation(request: Request, env: SocialEnv, url: URL): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const partnerId = (url.searchParams.get('with') ?? '').trim();
  if (!UUID_RE.test(partnerId)) throw new HttpError(400, 'invalid_receiver', 'Choose a player to message.');
  const filter = `or=(and(sender_id.eq.${identity.profileId},receiver_id.eq.${partnerId}),and(sender_id.eq.${partnerId},receiver_id.eq.${identity.profileId}))`;
  const rows = await sb(env, `dm_messages?select=*&${filter}&order=created_at.desc&limit=100`); // MD-40: latest 100, reversed below
  if (!rows.ok) throw dbError(rows, 'dm_messages');
  // Opening the conversation marks the partner's messages as read.
  await sb(env, `dm_messages?sender_id=eq.${partnerId}&receiver_id=eq.${identity.profileId}&read_at=is.null`, {
    method: 'PATCH',
    body: { read_at: new Date().toISOString() },
    prefer: 'return=minimal',
  });
  return json({ messages: ((rows.data ?? []) as DmRow[]).slice().reverse().map(toDmMessage) });
}

async function handleDmRead(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const body = await readBody(request);
  const partnerId = readString(body.with ?? body.toUserId, 64);
  if (!UUID_RE.test(partnerId)) throw new HttpError(400, 'invalid_receiver', 'Choose a player to message.');
  const updated = await sb(env, `dm_messages?sender_id=eq.${partnerId}&receiver_id=eq.${identity.profileId}&read_at=is.null`, {
    method: 'PATCH',
    body: { read_at: new Date().toISOString() },
    prefer: 'return=minimal',
  });
  if (!updated.ok) throw dbError(updated, 'dm_messages');
  return json({ ok: true });
}

async function handleDmInbox(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const rows = await sb(
    env,
    `dm_messages?select=*&or=(sender_id.eq.${identity.profileId},receiver_id.eq.${identity.profileId})&order=created_at.desc&limit=300`,
  );
  if (!rows.ok) throw dbError(rows, 'dm_messages');
  const byPartner = new Map<string, { userId: string; lastBody: string; lastAt: string; unread: number }>();
  for (const row of (rows.data ?? []) as DmRow[]) {
    const partnerId = row.sender_id === identity.profileId ? row.receiver_id : row.sender_id;
    const existing = byPartner.get(partnerId);
    if (!existing) {
      byPartner.set(partnerId, {
        userId: partnerId,
        lastBody: row.body,
        lastAt: row.created_at,
        unread: row.receiver_id === identity.profileId && !row.read_at ? 1 : 0,
      });
    } else if (row.receiver_id === identity.profileId && !row.read_at) {
      existing.unread += 1;
    }
  }
  return json({ conversations: [...byPartner.values()] });
}

async function handleState(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const missingTables: string[] = [];
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const friendships = await sb(env, `friendships?select=user_a,user_b&or=(user_a.eq.${me},user_b.eq.${me})`);
  if (!friendships.ok) throw dbError(friendships, 'friendships');
  const friendIds = [
    ...new Set(
      ((friendships.data ?? []) as { user_a: string; user_b: string }[]).map((row) =>
        row.user_a === me ? row.user_b : row.user_a,
      ),
    ),
  ].filter((id) => id !== me);

  const requests = await sb(
    env,
    `friend_requests?select=id,sender_id,receiver_id,created_at&status=eq.pending&or=(sender_id.eq.${me},receiver_id.eq.${me})&order=created_at.desc`,
  );
  if (!requests.ok) throw dbError(requests, 'friend_requests');
  const requestRows = (requests.data ?? []) as { id: string; sender_id: string; receiver_id: string; created_at: string }[];

  const presenceByProfile = new Map<string, { status: string; room_code: string | null; last_seen_at: string | null }>();
  if (friendIds.length) {
    const presence = await sb(
      env,
      `presence?select=profile_id,status,room_code,last_seen_at&profile_id=in.(${friendIds.join(',')})`,
    );
    if (presence.ok) {
      for (const row of (presence.data ?? []) as { profile_id: string; status: string; room_code: string | null; last_seen_at: string | null }[]) {
        presenceByProfile.set(row.profile_id, row);
      }
    } else if (presence.missingTable) {
      missingTables.push('presence');
    } else {
      throw dbError(presence, 'presence');
    }
  }

  let inviteRows: { id: string; sender_id: string; room_code: string; room_name: string; created_at: string; expires_at: string }[] = [];
  const invites = await sb(
    env,
    `friend_invites?select=id,sender_id,room_code,room_name,created_at,expires_at&receiver_id=eq.${me}&dismissed_at=is.null&accepted_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}&order=created_at.desc&limit=12`,
  );
  if (invites.ok) {
    inviteRows = (invites.data ?? []) as typeof inviteRows;
  } else if (invites.missingTable) {
    missingTables.push('friend_invites');
  } else {
    throw dbError(invites, 'friend_invites');
  }

  let blockedIds: string[] = [];
  const blocks = await sb(env, `profile_blocks?select=blocked_id&blocker_id=eq.${me}`);
  if (blocks.ok) {
    blockedIds = ((blocks.data ?? []) as { blocked_id: string }[]).map((row) => row.blocked_id);
  } else if (blocks.missingTable) {
    missingTables.push('profile_blocks');
  } else {
    throw dbError(blocks, 'profile_blocks');
  }

  const profileIds = [
    ...friendIds,
    ...requestRows.map((row) => (row.sender_id === me ? row.receiver_id : row.sender_id)),
    ...inviteRows.map((row) => row.sender_id),
    ...blockedIds,
  ];
  const profiles = await fetchProfilesByIds(env, profileIds);
  const staleMs = (await fetchSystemSettings(env)).presenceStaleSeconds * 1000;

  const friends = friendIds.flatMap((id) => {
    const profile = profiles.get(id);
    if (!profile) return [];
    const row = presenceByProfile.get(id);
    const presence = effectivePresence(row, now, staleMs);
    const roomCode = presence === 'in_room' ? (row?.room_code ?? null) : null;
    const lastSeenAt = row?.last_seen_at ?? null;
    return [{ ...profile, presence, roomCode, lastSeenAt }];
  });

  const incoming = requestRows
    .filter((row) => row.receiver_id === me)
    .flatMap((row) => {
      const profile = profiles.get(row.sender_id);
      return profile ? [{ id: row.id, profile, createdAt: row.created_at }] : [];
    });
  const outgoing = requestRows
    .filter((row) => row.sender_id === me)
    .flatMap((row) => {
      const profile = profiles.get(row.receiver_id);
      return profile ? [{ id: row.id, profile, createdAt: row.created_at }] : [];
    });

  const seenInvites = new Set<string>();
  const inviteList = inviteRows.flatMap((row) => {
    const sender = profiles.get(row.sender_id);
    if (!sender) return [];
    const key = `${row.sender_id}:${row.room_code}`;
    if (seenInvites.has(key)) return [];
    seenInvites.add(key);
    return [{
      id: row.id,
      sender,
      roomCode: row.room_code,
      roomName: row.room_name,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    }];
  });

  const blocked = blockedIds.flatMap((id) => {
    const profile = profiles.get(id);
    return profile ? [profile] : [];
  });

  return json({ friends, incoming, outgoing, invites: inviteList, blocked, missingTables });
}

async function handleSearch(request: Request, env: SocialEnv, url: URL): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const raw = (url.searchParams.get('q') ?? '').trim().slice(0, 40);
  if (raw.length < 2) return json({ players: [] });
  const term = raw.replace(/[,()%*\\:"'<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (term.length < 2) return json({ players: [] });

  const rows = await selectProfiles(
    env,
    `${PROFILE_COLUMNS}&status=eq.active&or=(username.ilike.*${encodeURIComponent(term)}*,display_name.ilike.*${encodeURIComponent(term)}*)&order=username&limit=20`,
  );

  const hidden = new Set<string>([me]);
  const myProfile = await requireProfile(env, me).catch(() => null);
  const blocks = await sb(
    env,
    `profile_blocks?select=blocker_id,blocked_id&or=(blocker_id.eq.${me},blocked_id.eq.${me})`,
  );
  if (blocks.ok) {
    for (const row of (blocks.data ?? []) as { blocker_id: string; blocked_id: string }[]) {
      hidden.add(row.blocker_id === me ? row.blocked_id : row.blocker_id);
    }
  } else if (!blocks.missingTable) {
    throw dbError(blocks, 'profile_blocks');
  }

  const players = rows
    .filter((row) => !hidden.has(row.id) && row.username !== myProfile?.username)
    .slice(0, 8)
    .map(toPublicProfile);
  return json({ players });
}

async function handleRequestSend(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  let target: ProfileRow | null = null;
  if (typeof body.targetId === 'string' && body.targetId.trim()) {
    const targetId = body.targetId.trim();
    if (!UUID_RE.test(targetId)) throw new HttpError(404, 'not_found', 'That player could not be found.');
    if (targetId === me) throw new HttpError(400, 'invalid_target', 'That is your own profile.');
    const rows = await selectProfiles(env, `${PROFILE_COLUMNS}&id=eq.${targetId}&limit=1`);
    target = rows[0] ?? null;
  } else {
    const username = readString(body.username, 40).toLowerCase();
    const mine = await requireProfile(env, me);
    if (username && username === mine.username) throw new HttpError(400, 'invalid_target', 'That is your own profile.');
    target = username ? await findProfileByUsername(env, username) : null;
  }
  if (!target) throw new HttpError(404, 'not_found', 'No player with that username.');
  if (target.id === me) throw new HttpError(400, 'invalid_target', 'That is your own profile.');

  const reqMinuteAgo = new Date(Date.now() - 60_000).toISOString();
  const reqRecent = await sb(env, `friend_requests?select=id&sender_id=eq.${me}&created_at=gte.${reqMinuteAgo}&limit=11`);
  if (reqRecent.ok && Array.isArray(reqRecent.data) && reqRecent.data.length >= 10) {
    throw new HttpError(429, 'request_rate_limited', 'Slow down a little.');
  }
  if (await areFriends(env, me, target.id)) throw new HttpError(409, 'already_friends', 'You are already friends.');
  if (await isBlockedEitherWay(env, me, target.id)) {
    throw new HttpError(403, 'blocked', 'That player is blocked or has blocked you.');
  }
  const pending = await sb(
    env,
    `friend_requests?select=id,sender_id,receiver_id&status=eq.pending&or=(and(sender_id.eq.${me},receiver_id.eq.${target.id}),and(sender_id.eq.${target.id},receiver_id.eq.${me}))&limit=1`,
  );
  if (!pending.ok) throw dbError(pending, 'friend_requests');
  if (Array.isArray(pending.data) && pending.data.length) {
    throw new HttpError(409, 'pending_exists', 'A request is already pending.');
  }
  const insert = await sb(env, 'friend_requests', {
    method: 'POST',
    body: { sender_id: me, receiver_id: target.id, status: 'pending' },
    prefer: 'return=minimal',
  });
  if (!insert.ok) {
    if (insert.code === '23505') throw new HttpError(409, 'pending_exists', 'A request is already pending.');
    throw dbError(insert, 'friend_requests');
  }
  return json({ ok: true });
}

async function handleRequestRespond(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  const id = readString(body.id, 64);
  if (!UUID_RE.test(id)) throw new HttpError(404, 'not_found', 'That friend request could not be found.');
  const accept = body.accept === true;
  const found = await sb(
    env,
    `friend_requests?select=id,sender_id,receiver_id&id=eq.${id}&receiver_id=eq.${me}&status=eq.pending&limit=1`,
  );
  if (!found.ok) throw dbError(found, 'friend_requests');
  const rows = (found.data ?? []) as { id: string; sender_id: string; receiver_id: string }[];
  if (!rows.length) throw new HttpError(404, 'not_found', 'That friend request could not be found.');
  const pendingRow = rows[0];
  const updated = await sb(env, `friend_requests?id=eq.${id}`, {
    method: 'PATCH',
    body: { status: accept ? 'accepted' : 'rejected', responded_at: new Date().toISOString() },
    prefer: 'return=minimal',
  });
  if (!updated.ok) throw dbError(updated, 'friend_requests');
  if (accept) {
    const [a, b] = pendingRow.sender_id < pendingRow.receiver_id
      ? [pendingRow.sender_id, pendingRow.receiver_id]
      : [pendingRow.receiver_id, pendingRow.sender_id];
    const insert = await sb(env, 'friendships', {
      method: 'POST',
      body: { user_a: a, user_b: b },
      prefer: 'return=minimal',
    });
    if (!insert.ok && insert.code !== '23505') throw dbError(insert, 'friendships');
  }
  return json({ ok: true });
}

async function handleRequestCancel(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  const id = readString(body.id, 64);
  if (!UUID_RE.test(id)) throw new HttpError(404, 'not_found', 'That friend request could not be found.');
  const found = await sb(env, `friend_requests?select=id&id=eq.${id}&sender_id=eq.${me}&status=eq.pending&limit=1`);
  if (!found.ok) throw dbError(found, 'friend_requests');
  if (!Array.isArray(found.data) || !found.data.length) {
    throw new HttpError(404, 'not_found', 'That friend request could not be found.');
  }
  const updated = await sb(env, `friend_requests?id=eq.${id}`, {
    method: 'PATCH',
    body: { status: 'cancelled', responded_at: new Date().toISOString() },
    prefer: 'return=minimal',
  });
  if (!updated.ok) throw dbError(updated, 'friend_requests');
  return json({ ok: true });
}

async function handleFriendRemove(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  const userId = readString(body.userId, 64);
  if (!UUID_RE.test(userId) || userId === me) throw new HttpError(400, 'invalid_target', 'That player cannot be removed.');
  const [a, b] = me < userId ? [me, userId] : [userId, me];
  const removed = await sb(env, `friendships?user_a=eq.${a}&user_b=eq.${b}`, { method: 'DELETE' });
  if (!removed.ok) throw dbError(removed, 'friendships');
  return json({ ok: true });
}

async function handleBlock(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  const userId = readString(body.userId, 64);
  if (!UUID_RE.test(userId) || userId === me) throw new HttpError(400, 'invalid_target', 'You cannot block yourself.');
  const targetRows = await selectProfiles(env, `${PROFILE_COLUMNS}&id=eq.${userId}&limit=1`);
  if (!targetRows.length) throw new HttpError(404, 'not_found', 'That player could not be found.');
  const inserted = await sb(env, 'profile_blocks?on_conflict=blocker_id,blocked_id', {
    method: 'POST',
    body: { blocker_id: me, blocked_id: userId },
    prefer: 'resolution=ignore-duplicates,return=minimal',
  });
  if (!inserted.ok) throw dbError(inserted, 'profile_blocks');
  const now = new Date().toISOString();
  const [a, b] = me < userId ? [me, userId] : [userId, me];
  await sb(env, `friendships?user_a=eq.${a}&user_b=eq.${b}`, { method: 'DELETE' });
  await sb(env, `friend_requests?status=eq.pending&or=(and(sender_id.eq.${me},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${me}))`, {
    method: 'PATCH',
    body: { status: 'cancelled', responded_at: now },
    prefer: 'return=minimal',
  });
  await sb(env, `friend_invites?dismissed_at=is.null&accepted_at=is.null&or=(and(sender_id.eq.${me},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${me}))`, {
    method: 'PATCH',
    body: { dismissed_at: now },
    prefer: 'return=minimal',
  });
  return json({ ok: true });
}

async function handleUnblock(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  const userId = readString(body.userId, 64);
  if (!UUID_RE.test(userId)) throw new HttpError(400, 'invalid_target', 'Unknown player.');
  const removed = await sb(env, `profile_blocks?blocker_id=eq.${me}&blocked_id=eq.${userId}`, { method: 'DELETE' });
  if (!removed.ok) throw dbError(removed, 'profile_blocks');
  return json({ ok: true });
}

async function handleInviteSend(request: Request, env: SocialEnv): Promise<Response> {
  if (!(await fetchSystemSettings(env)).roomInvitesEnabled) {
    throw new HttpError(403, 'invites_disabled', 'Room invitations are temporarily disabled by the administrator.');
  }
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  const friendId = readString(body.friendId, 64);
  if (!UUID_RE.test(friendId) || friendId === me) throw new HttpError(400, 'invalid_target', 'Pick a friend to invite.');
  if (!(await areFriends(env, me, friendId))) {
    throw new HttpError(403, 'not_friends', 'You can only invite friends.');
  }
  if (await isBlockedEitherWay(env, me, friendId)) {
    throw new HttpError(403, 'blocked', 'That player is blocked or has blocked you.');
  }
  const roomCode = readString(body.roomCode, 20).toUpperCase();
  if (!ROOM_CODE_RE.test(roomCode)) throw new HttpError(400, 'invalid_room', 'Open a room first, then invite a friend.');
  const roomName = readString(body.roomName, 80).slice(0, 40) || `Room ${roomCode}`;
  const now = Date.now();
  const ttlMs = (await fetchSystemSettings(env)).inviteTtlMinutes * 60_000;
  const payload = {
    created_at: new Date(now).toISOString(),
    expires_at: new Date(now + ttlMs).toISOString(),
  };
  // Refresh the live invitation for this room, or create one.
  const refreshed = await sb(
    env,
    `friend_invites?sender_id=eq.${me}&receiver_id=eq.${friendId}&room_code=eq.${roomCode}&dismissed_at=is.null&accepted_at=is.null`,
    { method: 'PATCH', body: payload, prefer: 'return=representation' },
  );
  if (!refreshed.ok) throw dbError(refreshed, 'friend_invites');
  if (!Array.isArray(refreshed.data) || !refreshed.data.length) {
    const insert = await sb(env, 'friend_invites', {
      method: 'POST',
      body: { sender_id: me, receiver_id: friendId, room_code: roomCode, room_name: roomName, ...payload },
      prefer: 'return=minimal',
    });
    if (!insert.ok) {
      if (insert.code === '23505') {
        await sb(
          env,
          `friend_invites?sender_id=eq.${me}&receiver_id=eq.${friendId}&room_code=eq.${roomCode}&dismissed_at=is.null&accepted_at=is.null`,
          { method: 'PATCH', body: payload, prefer: 'return=minimal' },
        );
      } else {
        throw dbError(insert, 'friend_invites');
      }
    }
  }
  return json({ ok: true });
}

async function handleInviteRespond(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  const id = readString(body.id, 64);
  if (!UUID_RE.test(id)) throw new HttpError(404, 'not_found', 'That invitation could not be found.');
  const accept = body.accept === true;
  const found = await sb(
    env,
    `friend_invites?select=id,room_code,room_name,expires_at&id=eq.${id}&receiver_id=eq.${me}&dismissed_at=is.null&accepted_at=is.null&limit=1`,
  );
  if (!found.ok) throw dbError(found, 'friend_invites');
  const rows = (found.data ?? []) as { id: string; room_code: string; room_name: string; expires_at: string }[];
  if (!rows.length) throw new HttpError(404, 'not_found', 'That invitation could not be found.');
  const invite = rows[0];
  const now = new Date().toISOString();
  if (Date.parse(invite.expires_at) <= Date.now()) {
    await sb(env, `friend_invites?id=eq.${id}`, { method: 'PATCH', body: { dismissed_at: now }, prefer: 'return=minimal' });
    throw new HttpError(410, 'expired', 'That invitation has expired.');
  }
  const patch = accept ? { accepted_at: now } : { dismissed_at: now };
  const updated = await sb(env, `friend_invites?id=eq.${id}`, { method: 'PATCH', body: patch, prefer: 'return=minimal' });
  if (!updated.ok) throw dbError(updated, 'friend_invites');
  return json({ ok: true, roomCode: invite.room_code, roomName: invite.room_name });
}

async function handlePresence(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const body = await readBody(request);
  const status = readString(body.status, 16);
  if (!['online', 'in_room', 'offline'].includes(status)) {
    throw new HttpError(400, 'invalid_status', 'Unknown presence status.');
  }
  let roomCode: string | null = null;
  if (status === 'in_room') {
    roomCode = readString(body.roomCode, 20).toUpperCase();
    if (!ROOM_CODE_RE.test(roomCode)) roomCode = null;
  }
  const now = new Date().toISOString();
  const upsert = await sb(env, 'presence?on_conflict=profile_id', {
    method: 'POST',
    body: {
      profile_id: identity.profileId,
      status: roomCode ? 'in_room' : status === 'in_room' ? 'online' : status,
      room_code: roomCode,
      last_seen_at: now,
      updated_at: now,
    },
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
  if (!upsert.ok) throw dbError(upsert, 'presence');
  if (identity.kind === 'guest') {
    // Best effort: keeps the guest account's last activity fresh.
    await sb(env, `guest_accounts?profile_id=eq.${identity.profileId}`, {
      method: 'PATCH',
      body: { last_seen_at: now },
      prefer: 'return=minimal',
    });
  }
  return json({ ok: true });
}

// ---------------------------------------------------------------- profile drawings

interface ProfileDrawingRow {
  id: string;
  profile_id: string;
  data_url: string;
  saved_at: string;
}

async function handleSaveDrawing(request: Request, env: SocialEnv): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  const dataUrl = body.dataUrl;
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    throw new HttpError(400, 'invalid_data_url', 'dataUrl must be an image data URL (data:image/...).');
  }
  if (!/^data:image\/(png|jpeg|webp)[;,]/.test(dataUrl)) {
    throw new HttpError(400, 'invalid_data_url', 'Only PNG, JPEG or WebP drawings can be saved.');
  }
  if (dataUrl.length > 2_500_000) {
    throw new HttpError(413, 'drawing_too_large', 'That drawing is too large to save.');
  }
  const countQuery = await sb(env, `profile_drawings?select=id&profile_id=eq.${me}`);
  if (!countQuery.ok) throw dbError(countQuery, 'profile_drawings');
  const count = Array.isArray(countQuery.data) ? countQuery.data.length : 0;
  const sys = await fetchSystemSettings(env);
  let maxDrawings = sys.savedDrawingsMax;
  const meRow = await sb(env, `profiles?select=is_vip,vip_until&id=eq.${me}&limit=1`);
  const meProfile = meRow.ok && Array.isArray(meRow.data) ? (meRow.data[0] as { is_vip?: boolean | null; vip_until?: string | null } | undefined) : undefined;
  if (meProfile?.is_vip && (!meProfile.vip_until || Date.parse(meProfile.vip_until) > Date.now())) maxDrawings = sys.vipSavedDrawingsMax;
  if (count >= maxDrawings) throw new HttpError(400, 'max_drawings', `You can save at most ${maxDrawings} drawings.`);
  const insert = await sb(env, 'profile_drawings', {
    method: 'POST',
    body: { profile_id: me, data_url: dataUrl },
    prefer: 'return=representation',
  });
  if (!insert.ok) throw dbError(insert, 'profile_drawings');
  const rows = (insert.data ?? []) as ProfileDrawingRow[];
  const row = rows[0];
  if (!row) throw dbError(insert, 'profile_drawings');
  return json({ ok: true, id: row.id, total: count + 1 });
}

async function handleListDrawings(env: SocialEnv, request: Request, url: URL): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const requested = (url.searchParams.get('profileId') ?? '').trim();
  const target = UUID_RE.test(requested) ? requested : me;
  // MD-21: saved drawings follow the owner's profile privacy.
  if (target !== me) {
    if (await isBlockedEitherWay(env, me, target)) {
      throw new HttpError(403, 'profile_private', 'Those drawings are private.');
    }
    const ownerRow = await sb(env, `profiles?select=privacy&id=eq.${filterValue(target)}&limit=1`);
    if (!ownerRow.ok) throw dbError(ownerRow, 'profiles');
    const privacy = (Array.isArray(ownerRow.data) ? ownerRow.data[0]?.privacy : undefined) as string | undefined;
    if (!privacy) throw new HttpError(404, 'not_found', 'That player could not be found.');
    if (privacy === 'private' || (privacy === 'friends' && !(await areFriends(env, me, target)))) {
      throw new HttpError(403, 'profile_private', 'Those drawings are private.');
    }
  }
  const result = await sb(env, `profile_drawings?select=id,data_url,saved_at&profile_id=eq.${filterValue(target)}&order=saved_at.desc&limit=${(await fetchSystemSettings(env)).vipSavedDrawingsMax}`);
  if (!result.ok) throw dbError(result, 'profile_drawings');
  const rows = (result.data ?? []) as ProfileDrawingRow[];
  return json({ drawings: rows.map((r) => ({ id: r.id, dataUrl: r.data_url, savedAt: r.saved_at })) });
}

async function handleDeleteDrawing(env: SocialEnv, request: Request, url: URL): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const drawingId = url.pathname.split('/').pop() ?? '';
  if (!UUID_RE.test(drawingId)) throw new HttpError(404, 'not_found', 'That drawing could not be found.');
  const found = await sb(env, `profile_drawings?select=id&profile_id=eq.${me}&id=eq.${drawingId}&limit=1`);
  if (!found.ok) throw dbError(found, 'profile_drawings');
  const rows = (found.data ?? []) as { id: string }[];
  if (!rows.length) throw new HttpError(404, 'not_found', 'That drawing could not be found.');
  const removed = await sb(env, `profile_drawings?id=eq.${drawingId}`, { method: 'DELETE' });
  if (!removed.ok) throw dbError(removed, 'profile_drawings');
  return json({ ok: true });
}

// ---------------------------------------------------------------- profile likes

/** Whether `likerId` already likes `profileId`. */
async function hasProfileLike(env: SocialEnv, profileId: string, likerId: string): Promise<boolean> {
  const result = await sb(env, `profile_likes?select=profile_id&profile_id=eq.${profileId}&liker_id=eq.${likerId}&limit=1`);
  if (!result.ok) throw dbError(result, 'profile_likes');
  return Array.isArray(result.data) && (result.data as unknown[]).length > 0;
}

/** Counts the likes stored for one profile. */
async function countProfileLikes(env: SocialEnv, profileId: string): Promise<number> {
  const result = await sb(env, `profile_likes?select=profile_id&profile_id=eq.${profileId}`);
  if (!result.ok) throw dbError(result, 'profile_likes');
  return Array.isArray(result.data) ? result.data.length : 0;
}

/** Confirms the target profile exists before like operations. */
async function requireLikeTargetProfile(env: SocialEnv, targetId: string): Promise<void> {
  const rows = await selectProfiles(env, `${PROFILE_COLUMNS}&id=eq.${filterValue(targetId)}&limit=1`);
  if (!rows.length) throw new HttpError(404, 'not_found', 'That player could not be found.');
}

/** GET /social/like?targetId= - like status of a profile for the caller. */
async function handleProfileLikeStatus(request: Request, env: SocialEnv, url: URL): Promise<Response> {
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const targetId = (url.searchParams.get('targetId') ?? '').trim();
  if (!UUID_RE.test(targetId)) throw new HttpError(400, 'invalid_target', 'A valid target profile id is required.');
  await requireLikeTargetProfile(env, targetId);
  const likedByMe = await hasProfileLike(env, targetId, me);
  const likes = await countProfileLikes(env, targetId);
  return json({ likedByMe, likes });
}

/** POST /social/profile/like - toggle a like on another player's profile. */
async function handleProfileLike(request: Request, env: SocialEnv): Promise<Response> {
  if (!(await fetchSystemSettings(env)).profileLikesEnabled) {
    throw new HttpError(403, 'likes_disabled', 'Profile likes are temporarily disabled by the administrator.');
  }
  const identity = await resolveIdentity(request, env);
  const me = identity.profileId;
  const body = await readBody(request);
  const targetId = readString(body.targetId, 64);
  if (!UUID_RE.test(targetId)) throw new HttpError(400, 'invalid_target', 'A valid target profile id is required.');
  if (targetId === me) throw new HttpError(400, 'invalid_target', 'You cannot like your own profile.');
  await requireLikeTargetProfile(env, targetId);
  if (await hasProfileLike(env, targetId, me)) {
    const removed = await sb(env, `profile_likes?profile_id=eq.${targetId}&liker_id=eq.${me}`, { method: 'DELETE' });
    if (!removed.ok) throw dbError(removed, 'profile_likes');
  } else {
    const inserted = await sb(env, 'profile_likes', {
      method: 'POST',
      body: { profile_id: targetId, liker_id: me },
      prefer: 'return=minimal',
    });
    if (!inserted.ok && inserted.code !== '23505') throw dbError(inserted, 'profile_likes');
  }
  const liked = await hasProfileLike(env, targetId, me);
  const likes = await countProfileLikes(env, targetId);
  return json({ ok: true, liked, likes });
}

// ---------------------------------------------------------------- router

export async function handleSocial(request: Request, env: SocialEnv, url: URL): Promise<Response> {
  try {
    requireEnv(env);
    const path = url.pathname.replace(/\/+$/, '') || '/social';
    const method = request.method.toUpperCase();
    const isGet = method === 'GET';
    if (path === '/social/available' && isGet) return await handleAvailable(env, url);
    if (path === '/social/system' && isGet) return json({ settings: await fetchSystemSettings(env) });
    if (path === '/social/register' && method === 'POST') return await handleRegisterGuest(request, env);
    if (path === '/social/profile' && method === 'POST') return await handleProfile(request, env);
    if (path === '/social/like' && isGet) return await handleProfileLikeStatus(request, env, url);
    if (path === '/social/profile/like' && method === 'POST') return await handleProfileLike(request, env);
    if (path === '/social/guest/delete' && method === 'POST') return await handleGuestDelete(request, env);
    if (path === '/social/report' && method === 'POST') return await handleReport(request, env);
    if (path === '/social/dm/send' && method === 'POST') return await handleDmSend(request, env);
    if (path === '/social/dm/conversation' && isGet) return await handleDmConversation(request, env, url);
    if (path === '/social/dm/inbox' && isGet) return await handleDmInbox(request, env);
    if (path === '/social/dm/read' && method === 'POST') return await handleDmRead(request, env);
    if (path === '/social/state' && isGet) return await handleState(request, env);
    if (path === '/social/search' && isGet) return await handleSearch(request, env, url);
    if (path === '/social/request' && method === 'POST') return await handleRequestSend(request, env);
    if (path === '/social/request/respond' && method === 'POST') return await handleRequestRespond(request, env);
    if (path === '/social/request/cancel' && method === 'POST') return await handleRequestCancel(request, env);
    if (path === '/social/friend/remove' && method === 'POST') return await handleFriendRemove(request, env);
    if (path === '/social/block' && method === 'POST') return await handleBlock(request, env);
    if (path === '/social/unblock' && method === 'POST') return await handleUnblock(request, env);
    if (path === '/social/invite' && method === 'POST') return await handleInviteSend(request, env);
    if (path === '/social/invite/respond' && method === 'POST') return await handleInviteRespond(request, env);
    if (path === '/social/presence' && method === 'POST') return await handlePresence(request, env);
    if (path === '/social/drawings' && isGet) return await handleListDrawings(env, request, url);
    if (path === '/social/drawing' && method === 'POST') return await handleSaveDrawing(request, env);
    // DELETE /social/drawing/:id - the id is the last path segment.
    if (path.startsWith('/social/drawing/') && method === 'DELETE') return await handleDeleteDrawing(env, request, url);
    return fail(404, 'not_found', 'Unknown social endpoint.');
  } catch (error) {
    if (error instanceof HttpError) return fail(error.status, error.code, error.message);
    console.error('[social] unexpected error', error);
    return fail(500, 'server_error', 'The social service hit an unexpected error.');
  }
}

/** Exposed for unit tests: effective online status computed from a heartbeat. */
export function testEffectivePresence(row: { status?: string | null; last_seen_at?: string | null } | undefined, now = Date.now()) {
  return effectivePresence(row, now);
}
