import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config, isSupabaseConfigured, supabaseKeyIsServerSecret } from '../config';

if (supabaseKeyIsServerSecret) {
  console.error(
    'MIMO DRAW: refusing to use a Supabase server secret in the browser. ' +
      'Replace VITE_SUPABASE_PUBLISHABLE_KEY with the project publishable key.',
  );
}

/**
 * The publishable (anon) key is safe in the browser; RLS policies protect the
 * data. The service-role key must never be shipped to the client - the
 * Cloudflare Worker holds it as a server-side secret.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(config.supabaseUrl as string, config.supabaseKey as string, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        // The app uses hash routing, so PKCE keeps the auth "code" in the
        // query string instead of colliding with the route in the URL hash.
        flowType: 'pkce',
      },
    })
  : null;

export interface CloudProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_seed: string;
  avatar_color?: string | null;
  is_vip?: boolean | null;
  vip_until?: string | null;
  vip_banner?: string | null;
  vip_frame?: string | null;
  vip_room_theme?: string | null;
  avatar_config?: { color: string; eyes: string; mouth: string; accessory: string } | null;
  avatar_frame: string;
  country: string | null;
  bio: string | null;
  privacy: string;
  role: string;
  status: string;
  xp: number;
  level: number;
  points: number;
  created_at: string;
  player_statistics?: {
    matches: number;
    wins: number;
    total_points: number;
    best_score: number;
    current_streak: number;
    best_streak: number;
  } | null;
  player_achievements?: { achievement_id: string }[] | null;
}

/** Only columns the database lets a player edit. */
export type CloudProfilePatch = Partial<
  Pick<CloudProfile, 'username' | 'display_name' | 'avatar_url' | 'avatar_seed' | 'avatar_color' | 'avatar_config' | 'avatar_frame' | 'country' | 'bio' | 'privacy' | 'vip_banner' | 'vip_frame' | 'vip_room_theme'>
>;

export async function fetchCloudProfile(userId: string): Promise<CloudProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*, player_statistics(matches,wins,total_points,best_score,current_streak,best_streak), player_achievements(achievement_id)')
    .eq('id', userId)
    .maybeSingle();
  if (error) return null;
  return data as CloudProfile | null;
}

export async function fetchProfileByUsername(username: string): Promise<CloudProfile | null> {
  if (!supabase) return null;
  const clean = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(clean)) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*, player_statistics(matches,wins,total_points,best_score,current_streak,best_streak), player_achievements(achievement_id)')
    .eq('username', clean)
    .maybeSingle();
  if (error) return null;
  return data as CloudProfile | null;
}

export async function saveCloudProfile(patch: CloudProfilePatch): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return { error: 'Sign in to save your profile.' };
  const allowed: (keyof CloudProfilePatch)[] = [
    'username',
    'display_name',
    'avatar_url',
    'avatar_seed',
    'avatar_color',
    'avatar_config',
    'avatar_frame',
    'country',
    'bio',
    'privacy',
    'vip_banner',
    'vip_frame',
    'vip_room_theme',
  ];
  const clean: CloudProfilePatch = {};
  for (const key of allowed) {
    if (patch[key] !== undefined) Object.assign(clean, { [key]: patch[key] });
  }
  if (!Object.keys(clean).length) return { error: null };
  const { error } = await supabase.from('profiles').update(clean).eq('id', userData.user.id);
  if (error?.code === '23505' && clean.username !== undefined) {
    return { error: 'That username is already taken. Try another one.' };
  }
  if (error?.code === '42501' && clean.username !== undefined) {
    return { error: 'Changing your username needs the database update. Ask the owner to apply migration 0006.' };
  }
  // If the avatar_config column isn't there yet (migration 0010 pending), retry without it.
  if (error && clean.avatar_config !== undefined && /avatar_config|schema cache|column/i.test(error.message ?? '')) {
    const { avatar_config: _ignored, ...fallback } = clean as Record<string, unknown>;
    const retry = await supabase.from('profiles').update(fallback).eq('id', userData.user.id);
    return { error: retry.error?.message ?? null };
  }
  return { error: error?.message ?? null };
}

export interface LadderRow {
  id: string;
  user_id: string;
  period: string;
  points: number;
  wins: number;
  rank: number | null;
  previous_rank: number | null;
  country: string | null;
  profiles: {
    username: string;
    display_name: string;
    avatar_seed: string;
    avatar_url?: string | null;
    avatar_config?: { color: string; eyes: string; mouth: string; accessory: string } | null;
    vip_frame?: string | null;
    role?: string | null;
    level: number;
    xp: number;
    country: string | null;
    status?: string | null;
    is_vip?: boolean | null;
    vip_until?: string | null;
  } | null;
}

/** Calendar key for a rankings board, matching migration 0036 (UTC). */
export function periodKeyFor(period: string, now = new Date()): string {
  if (period === 'monthly') return now.toISOString().slice(0, 7);
  if (period !== 'weekly') return 'all';
  const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** One board of the server-maintained rankings. Returns null when Supabase is not configured. */
export async function fetchLeaderboard(
  period = 'global',
  limit = 25,
  options: { country?: string; userIds?: string[] } = {},
): Promise<LadderRow[] | null> {
  if (!supabase) return null;
  if (options.userIds && options.userIds.length === 0) return [];
  const run = async (withPeriodKey: boolean) => {
    let query = supabase
      .from('rankings')
      .select('id,user_id,period,points,wins,rank,previous_rank,country,profiles(username,display_name,avatar_seed,avatar_url,avatar_config,level,xp,country,status,is_vip,vip_until,vip_frame,role)')
      .eq('period', period)
      .order('points', { ascending: false })
      .order('wins', { ascending: false })
      .limit(limit);
    // MD-22/0036: weekly/monthly boards are keyed by calendar period so a
    // new week/month starts empty instead of accumulating forever.
    if (withPeriodKey) query = query.eq('period_key', periodKeyFor(period));
    if (options.country) query = query.eq('country', options.country);
    if (options.userIds) query = query.in('user_id', options.userIds);
    return query;
  };
  let { data, error } = await run(true);
  if (error) ({ data, error } = await run(false)); // pre-0036 database
  if (error) return null;
  return (data ?? []) as unknown as LadderRow[];
}

export interface CloudPublicProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_seed: string;
  level: number;
  country: string | null;
}

/** Public player search. The definer lookup finds people whose profile is
 * friend-private; the direct read stays for databases that predate it. */
export async function searchCloudProfiles(term: string, limit = 8): Promise<CloudPublicProfile[] | null> {
  if (!supabase) return null;
  const safe = term.trim().replace(/[%_,()"\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 40);
  if (safe.length < 2) return [];
  const viaLookup = await supabase.rpc('lookup_players', { term: safe, max_rows: limit });
  if (!viaLookup.error) return (viaLookup.data ?? []) as CloudPublicProfile[];
  const { data, error } = await supabase
    .from('profiles')
    .select('id,username,display_name,avatar_seed,level,country')
    .or(`username.ilike.%${safe}%,display_name.ilike.%${safe}%`)
    .limit(limit);
  if (error) return null;
  return (data ?? []) as CloudPublicProfile[];
}

/**
 * Finds the account behind a username even when their profile is hidden by
 * privacy. Returns only the same minimal fields the search shows.
 */
export async function findPlayerByUsername(username: string): Promise<CloudPublicProfile | null> {
  if (!supabase) return null;
  const clean = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(clean)) return null;
  const { data, error } = await supabase.rpc('lookup_players', { term: clean, max_rows: 20 });
  if (error || !Array.isArray(data)) return null;
  return (data as CloudPublicProfile[]).find((row) => row.username === clean) ?? null;
}

export interface CloudMatchRow {
  match_id: string;
  score: number;
  place: number;
  matches: {
    id: string;
    room_code: string;
    settings: { name?: string } | null;
    total_rounds: number;
    finished_at: string | null;
  } | null;
}

/** The signed-in player's finished matches, newest first. */
export async function fetchCloudMatches(userId: string, limit = 20): Promise<CloudMatchRow[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('match_players')
    .select('match_id,score,place,matches!inner(id,room_code,settings,total_rounds,finished_at)')
    .eq('user_id', userId)
    .limit(limit * 2);
  if (error) return null;
  const rows = ((data ?? []) as unknown as CloudMatchRow[]).filter((row) => row.matches);
  rows.sort((a, b) => (b.matches?.finished_at ?? '').localeCompare(a.matches?.finished_at ?? ''));
  return rows.slice(0, limit);
}

export interface CloudSettings {
  language: 'en' | 'fr' | 'ar';
  sound: boolean;
  music: boolean;
  notifications: boolean;
  reduced_motion: boolean;
  high_contrast: boolean;
  theme: 'crimson' | 'ember' | 'rose' | 'ocean' | 'forest' | 'inferno' | 'frost' | 'aurora' | 'sakura';
}

export async function fetchCloudSettings(userId: string): Promise<CloudSettings | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('user_settings')
    .select('language,sound,music,notifications,reduced_motion,high_contrast,theme')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return null;
  return data as CloudSettings | null;
}

export async function saveCloudSettings(patch: Partial<CloudSettings>): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: 'Sign in to save your settings.' };
  if (!Object.keys(patch).length) return { error: null };
  const { error } = await supabase.from('user_settings').update(patch).eq('user_id', userData.user.id);
  return { error: error?.message ?? null };
}

/** Files a moderation report via the Worker (works for guests and signed-in players). */
export async function submitReport(input: {
  reportedUserId?: string | null;
  roomCode?: string;
  reason: string;
  details?: string;
}): Promise<{ error: string | null }> {
  const reason = input.reason.trim().slice(0, 200);
  if (reason.length < 3) return { error: 'Describe the problem in a few words.' };
  const base = config.apiBaseUrl?.replace(/\/+$/, '');
  if (base) {
    try {
      const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' };
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        if (data.session) headers.authorization = `Bearer ${data.session.access_token}`;
      }
      if (!headers.authorization) {
        try {
          const guestToken = localStorage.getItem('mimo-draw:guest-token');
          if (guestToken) headers['x-guest-token'] = guestToken;
        } catch {
          /* storage unavailable */
        }
      }
      const response = await fetch(`${base}/social/report`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          reportedUserId: input.reportedUserId ?? null,
          roomCode: input.roomCode,
          reason,
          details: input.details?.trim().slice(0, 1000) || null,
        }),
      });
      if (response.ok) return { error: null };
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      return { error: body?.message ?? `Report failed (${response.status}).` };
    } catch {
      /* fall through to the direct signed-in path */
    }
  }
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: 'Sign in to report a player.' };
  const { error } = await supabase.from('reports').insert({
    reporter_id: userData.user.id,
    reported_user_id: input.reportedUserId ?? null,
    room_code: input.roomCode ? input.roomCode.toUpperCase().slice(0, 12) : null,
    reason,
    details: input.details?.trim().slice(0, 1000) || null,
  });
  return { error: error?.message ?? null };
}

// ---------------------------------------------------------------- authentication

export async function signInWithEmail(email: string, password: string) {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return { error: error?.message ?? null };
}

export const MIN_PASSWORD_LENGTH = 8;

export async function signUpWithEmail(email: string, password: string, username: string) {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  // MD-25: client-side floor; the authoritative policy lives in Supabase
  // Auth settings / database enforcement.
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.` };
  }
  const clean = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,16}$/.test(clean)) {
    return { error: 'Usernames are 3-16 characters: lowercase letters, numbers and underscores.' };
  }
  const taken = await fetchProfileByUsername(clean);
  if (taken) return { error: 'That username is already taken.' };
  const emailRedirectTo = `${window.location.origin}/#/confirm`;
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username: clean, display_name: clean },
      emailRedirectTo,
    },
  });
  return { error: error?.message ?? null };
}

/**
 * Starts a social sign-in. The provider must be enabled in the Supabase
 * dashboard (Authentication -> Providers); otherwise the error is shown.
 */
export async function signInWithOAuth(provider: 'google' | 'facebook') {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
  return { error: error?.message ?? null };
}

/** MD-05: resend the signup confirmation email. */
export async function resendConfirmationEmail(email: string) {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const clean = email.trim();
  if (!clean) return { error: 'Enter your email address first.' };
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: clean,
    options: { emailRedirectTo: `${window.location.origin}/#/confirm` },
  });
  return { error: error?.message ?? null };
}

export async function requestPasswordReset(email: string) {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  // No hash here: the PKCE code must land in the query string. Once the
  // recovery session is detected the app navigates to the settings page.
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  return { error: error?.message ?? null };
}

export async function updatePassword(password: string) {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  if (password.length < MIN_PASSWORD_LENGTH) return { error: `Use at least ${MIN_PASSWORD_LENGTH} characters.` };
  const { error } = await supabase.auth.updateUser({ password });
  return { error: error?.message ?? null };
}

export async function signOutCloud() {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function uploadAvatar(file: File): Promise<{ url?: string; error?: string }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) return { error: 'Use a PNG, JPEG or WebP image.' };
  if (file.size > 2 * 1024 * 1024) return { error: 'The image must be smaller than 2 MB.' };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: 'Sign in before uploading an avatar.' };
  const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
  const path = `${userData.user.id}/avatar-${Date.now()}.${extension}`;
  const { error } = await supabase.storage.from('avatars').upload(path, file, {
    upsert: true,
    contentType: file.type,
  });
  if (error) return { error: error.message };
  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  return { url: data.publicUrl };
}

// ---------------------------------------------------------------- social

export interface CloudSocialProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_seed: string;
  level: number;
  country: string | null;
}

export interface CloudRequest {
  id: string;
  profile: CloudSocialProfile;
  createdAt: string;
}

export interface CloudSocial {
  friends: CloudSocialProfile[];
  incoming: CloudRequest[];
  outgoing: CloudRequest[];
}

const SOCIAL_COLUMNS = 'id,username,display_name,avatar_seed,level,country';

export async function fetchCloudSocial(userId: string): Promise<CloudSocial | null> {
  if (!supabase) return null;
  const { data: links, error } = await supabase
    .from('friendships')
    .select('id,user_a,user_b')
    .or(`user_a.eq.${userId},user_b.eq.${userId}`);
  if (error) return null;
  const friendIds = [...new Set((links ?? []).map((link) => (link.user_a === userId ? link.user_b : link.user_a)))];
  const profilesResult = friendIds.length
    ? await supabase.from('profiles').select(SOCIAL_COLUMNS).in('id', friendIds)
    : { data: [] as CloudSocialProfile[] };
  const friends = (profilesResult.data ?? []) as CloudSocialProfile[];

  const { data: requests } = await supabase
    .from('friend_requests')
    .select('id,sender_id,receiver_id,status,created_at')
    .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    .eq('status', 'pending');
  const otherIds = [
    ...new Set(
      (requests ?? []).map((request) => (request.sender_id === userId ? request.receiver_id : request.sender_id)),
    ),
  ];
  const requestProfiles = otherIds.length
    ? (
        await supabase.from('profiles').select(SOCIAL_COLUMNS).in('id', otherIds)
      ).data ?? []
    : [];
  const byId = new Map((requestProfiles as CloudSocialProfile[]).map((profile) => [profile.id, profile]));
  // A request from someone whose profile is friend-private is still a real
  // request: resolve the missing rows through the minimal definer lookup
  // instead of dropping them silently.
  const missing = [...new Set(otherIds.filter((id) => !byId.has(id)))];
  if (missing.length) {
    const { data: extra } = await supabase.rpc('public_profiles', { ids: missing });
    for (const profile of (extra ?? []) as CloudSocialProfile[]) byId.set(profile.id, profile);
  }
  const incoming: CloudRequest[] = [];
  const outgoing: CloudRequest[] = [];
  for (const request of requests ?? []) {
    const isIncoming = request.receiver_id === userId;
    const profile = byId.get(isIncoming ? request.sender_id : request.receiver_id);
    if (!profile) continue;
    const entry = { id: request.id, profile, createdAt: request.created_at };
    (isIncoming ? incoming : outgoing).push(entry);
  }
  return { friends, incoming, outgoing };
}

/**
 * Subscribes to every social table the Worker writes (friendships, requests,
 * live presence, invitations and blocks); returns an unsubscribe function.
 * Realtime delivers these for signed-in players; guests poll the Worker.
 */
export function subscribeToSocial(userId: string, onChange: () => void): (() => void) | null {
  if (!supabase) return null;
  const client = supabase;
  let timer: number | null = null;
  let channel: ReturnType<typeof client.channel> | null = null;
  let fellBack = false;
  let closed = false;
  const debounced = () => {
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      timer = null;
      onChange();
    }, 250);
  };
  const build = (coreOnly: boolean) => {
    let next = client
      .channel(`mimo-social-${coreOnly ? 'core-' : ''}${userId}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, debounced)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, debounced);
    if (!coreOnly) {
      next = next
        .on('postgres_changes', { event: '*', schema: 'public', table: 'room_invites' }, debounced)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_invites' }, debounced)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'presence' }, debounced)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'profile_blocks' }, debounced)
        // dm_messages is in the realtime publication (0014) with own-row RLS.
        .on('postgres_changes', { event: '*', schema: 'public', table: 'dm_messages' }, debounced);
    }
    return next;
  };
  const subscribe = (coreOnly: boolean) => {
    channel = build(coreOnly);
    channel.subscribe((status) => {
      // MD-16: judge the channel by its subscription status, not by whether
      // a data event happened to arrive. A quiet-but-healthy channel stays
      // fully subscribed; only a real channel failure falls back (once) to
      // the core tables, in case a table is missing from the publication.
      if (closed || coreOnly || fellBack) return;
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        fellBack = true;
        const failed = channel;
        channel = null;
        if (failed) void client.removeChannel(failed);
        subscribe(true);
      }
    });
  };
  subscribe(false);
  return () => {
    closed = true;
    if (timer) window.clearTimeout(timer);
    if (channel) void client.removeChannel(channel);
  };
}

export async function sendCloudFriendRequest(username: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: 'Sign in to add friends.' };
  const target = (await findPlayerByUsername(username)) ?? (await fetchProfileByUsername(username));
  if (!target) return { error: 'No player with that username.' };
  if (target.id === userData.user.id) return { error: 'That is your own profile.' };
  const { error } = await supabase
    .from('friend_requests')
    .insert({ sender_id: userData.user.id, receiver_id: target.id, status: 'pending' });
  if (error?.code === '23505') return { error: 'A request is already pending.' };
  return { error: error?.message ?? null };
}

/** Sends a friend request when only the target account id is known (e.g. from a room). */
export async function sendCloudFriendRequestById(targetId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: 'Sign in to add friends.' };
  if (targetId === userData.user.id) return { error: 'That is your own profile.' };
  const { error } = await supabase
    .from('friend_requests')
    .insert({ sender_id: userData.user.id, receiver_id: targetId, status: 'pending' });
  if (error?.code === '23505') return { error: 'A request is already pending.' };
  return { error: error?.message ?? null };
}

export async function respondCloudRequest(
  requestId: string,
  senderId: string,
  receiverId: string,
  accept: boolean,
): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { error } = await supabase
    .from('friend_requests')
    .update({ status: accept ? 'accepted' : 'rejected', responded_at: new Date().toISOString() })
    .eq('id', requestId);
  if (error) return { error: error.message };
  if (accept) {
    const [a, b] = senderId < receiverId ? [senderId, receiverId] : [receiverId, senderId];
    const { error: friendError } = await supabase
      .from('friendships')
      .insert({ user_a: a, user_b: b });
    if (friendError && friendError.code !== '23505') return { error: friendError.message };
  }
  return { error: null };
}

export async function removeCloudFriendship(otherId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: 'Sign in first.' };
  const [a, b] = userData.user.id < otherId ? [userData.user.id, otherId] : [otherId, userData.user.id];
  const { error } = await supabase.from('friendships').delete().eq('user_a', a).eq('user_b', b);
  return { error: error?.message ?? null };
}

/** Withdraws a friend request the signed-in player sent. */
export async function cancelCloudRequest(requestId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { error } = await supabase
    .from('friend_requests')
    .update({ status: 'cancelled', responded_at: new Date().toISOString() })
    .eq('id', requestId);
  return { error: error?.message ?? null };
}

// ---------------------------------------------------------------- room invites

export interface CloudRoomInvite {
  id: string;
  sender: CloudSocialProfile;
  roomCode: string;
  roomName: string;
  createdAt: string;
}

/** Unread room invitations sent to this player by their friends. */
export async function fetchRoomInvites(userId: string): Promise<CloudRoomInvite[] | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('room_invites')
    .select('id,sender_id,room_code,room_name,created_at')
    .eq('receiver_id', userId)
    .is('dismissed_at', null)
    .order('created_at', { ascending: false })
    .limit(12);
  if (error) return null;
  const rows = data ?? [];
  const senderIds = [...new Set(rows.map((row) => row.sender_id))];
  const profiles = senderIds.length
    ? (await supabase.from('profiles').select(SOCIAL_COLUMNS).in('id', senderIds)).data ?? []
    : [];
  const byId = new Map((profiles as CloudSocialProfile[]).map((profile) => [profile.id, profile]));
  const seen = new Set<string>();
  return rows.flatMap((row) => {
    const sender = byId.get(row.sender_id);
    if (!sender) return [];
    // One pending invitation per sender and room, even if old rows linger.
    const key = `${row.sender_id}:${row.room_code}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ id: row.id, sender, roomCode: row.room_code, roomName: row.room_name, createdAt: row.created_at }];
  });
}

/** Invites a friend to a room. The room code is validated by the database too. */
export async function sendCloudRoomInvite(friendId: string, roomCode: string, roomName: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { error: 'Sign in to invite friends.' };
  const code = roomCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(code)) return { error: 'Open a room first, then invite a friend.' };
  const { error } = await supabase.from('room_invites').insert({
    sender_id: userData.user.id,
    receiver_id: friendId,
    room_code: code,
    room_name: roomName.trim().slice(0, 40) || `Room ${code}`,
  });
  if (error?.code === '23505') return { error: 'You already invited this friend to that room.' };
  if (error?.code === '42501') return { error: 'You can only invite friends.' };
  if (error?.code === 'PGRST205' || /could not find the table/i.test(error?.message ?? '')) {
    return { error: 'Room invitations are not enabled on the server yet (database update pending).' };
  }
  return { error: error?.message ?? null };
}

export async function dismissCloudRoomInvite(inviteId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { error } = await supabase
    .from('room_invites')
    .update({ dismissed_at: new Date().toISOString() })
    .eq('id', inviteId);
  return { error: error?.message ?? null };
}

export async function deleteCloudRoomInvite(inviteId: string): Promise<{ error: string | null }> {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { error } = await supabase.from('room_invites').delete().eq('id', inviteId);
  return { error: error?.message ?? null };
}
