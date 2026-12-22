#!/usr/bin/env node
/**
 * Live Supabase integration check for MIMO DRAW.
 *
 *   npm run check:supabase
 *
 * It reads app/.env (or the process environment), creates the same browser
 * client the app uses and runs the app's read queries against the real
 * project. It never writes rows: the only write it attempts is an anonymous
 * avatar upload, which must be refused by the storage policy.
 *
 * Optional, for a deeper check of signed-in features:
 *   SUPABASE_TEST_EMAIL, SUPABASE_TEST_PASSWORD
 *     a confirmed test account. The script then verifies the profile, settings
 *     and statistics rows, uploads and deletes one avatar probe, and reads
 *     friends and rankings as that player.
 *   SUPABASE_SERVICE_ROLE_KEY (shell environment only, never app/.env)
 *     lets it confirm that the Worker's apply_match_result function exists.
 *
 * Exit code 0 = every check passed, 1 = failures, 2 = not configured.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadEnvFile() {
  const file = resolve(root, '.env');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    const value = match[2].replace(/^(['"])(.*)\1$/, '$2');
    if (!(match[1] in process.env)) process.env[match[1]] = value;
  }
}

loadEnvFile();
const url = (process.env.VITE_SUPABASE_URL ?? '').trim();
const key = (process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
if (!url || !key) {
  console.error('Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in app/.env.');
  process.exit(2);
}
if (key.startsWith('sb_secret_')) {
  console.error('Refusing to run with a Supabase secret key in the browser configuration.');
  process.exit(2);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const results = [];
function record(name, status, detail = '') {
  results.push({ name, status, detail });
}
async function check(name, fn, options = {}) {
  if (options.skip) {
    record(name, 'SKIP', options.skip);
    return;
  }
  try {
    const detail = await fn();
    record(name, 'PASS', detail ?? '');
  } catch (error) {
    record(name, 'FAIL', `${error?.message ?? error}${options.hint ? ` - ${options.hint}` : ''}`);
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
async function read(name, builder) {
  const { data, error } = await builder;
  if (error) throw new Error(`${name}: ${error.message}`);
  const count = Array.isArray(data) ? data.length : data ? 1 : 0;
  return `${name} ok (${count} row${count === 1 ? '' : 's'})`;
}

/**
 * Confirms that a table has every column a query uses without reading rows
 * (limit 0). A missing column is reported by PostgREST before RLS runs, so
 * this separates "column does not exist" from "read blocked by a policy".
 */
async function checkColumns(name, table, list, options = {}) {
  await check(
    name,
    async () => {
      const { error } = await supabase.from(table).select(list).limit(0);
      if (!error) return `${list.split(',').length} column${list.includes(',') ? 's' : ''} exist`;
      if (/infinite recursion/i.test(error.message)) return 'columns exist (reads blocked by RLS until 0004)';
      throw new Error(error.message);
    },
    options,
  );
}
const anonHeaders = { apikey: key, Authorization: `Bearer ${key}` };

console.log(`MIMO DRAW - Supabase integration check`);
console.log(`Project: ${new URL(url).host}`);
console.log('');

// ------------------------------------------------------------ schema / queries
await check('profiles - identity columns', () =>
  read(
    'profiles',
    supabase
      .from('profiles')
      .select('id,username,display_name,avatar_url,avatar_seed,avatar_frame,country,bio,privacy,role,status,xp,level,points,created_at')
      .limit(1),
  ),
);

await check('profiles - statistics and achievements embed', () =>
  read(
    'profiles embed',
    supabase
      .from('profiles')
      .select('id,player_statistics(matches,wins,total_points,best_score,current_streak,best_streak),player_achievements(achievement_id)')
      .limit(1),
  ),
);

await check('rankings - ladder with profile embed', () =>
  read(
    'rankings',
    supabase
      .from('rankings')
      .select('id,user_id,period,points,wins,rank,previous_rank,country,profiles(username,display_name,avatar_seed,level,xp,country)')
      .eq('period', 'global')
      .order('points', { ascending: false })
      .limit(25),
  ),
);

await check('user_settings - preference columns', () =>
  read(
    'user_settings',
    supabase.from('user_settings').select('language,sound,music,notifications,reduced_motion,high_contrast,theme').limit(1),
  ),
);

await check('friendships - friend list columns', () =>
  read('friendships', supabase.from('friendships').select('id,user_a,user_b').limit(1)),
);

await check('friend_requests - request columns', () =>
  read('friend_requests', supabase.from('friend_requests').select('id,sender_id,receiver_id,status,created_at').limit(1)),
);

await check(
  'room_invites - invitation columns',
  () =>
    read(
      'room_invites',
      supabase.from('room_invites').select('id,sender_id,receiver_id,room_code,room_name,created_at,dismissed_at').limit(1),
    ),
  { hint: 'apply supabase/migrations/0005_room_invites.sql' },
);

await check('matches - history rows', () => read('matches', supabase.from('matches').select('id').limit(1)), {
  hint: 'apply supabase/migrations/0004_fix_match_rls.sql',
});

await check(
  'match_players - history with match embed',
  () =>
    read(
      'match_players',
      supabase
        .from('match_players')
        .select('match_id,score,place,matches!inner(id,room_code,settings,total_rounds,finished_at)')
        .limit(5),
    ),
  { hint: 'apply supabase/migrations/0004_fix_match_rls.sql' },
);

await check('matches.external_id - migration 0002', () => read('external_id', supabase.from('matches').select('external_id').limit(1)), {
  hint: 'apply supabase/migrations/0002_match_results.sql',
});

await check('reports - moderation columns', () =>
  read('reports', supabase.from('reports').select('id,reporter_id,reported_user_id,room_code,reason,details,status').limit(1)),
);

await check('admin_audit_logs - admin columns', () =>
  read('admin_audit_logs', supabase.from('admin_audit_logs').select('id,actor_id,action,target_type,target_id,details').limit(1)),
);

await check('reports - admin embed with profile aliases', () =>
  read(
    'reports embed',
    supabase
      .from('reports')
      .select('*,reporter:profiles!reports_reporter_id_fkey(id,username,display_name),reported:profiles!reports_reported_user_id_fkey(id,username,display_name)')
      .limit(1),
  ),
);

await check('words - admin embed with category', () =>
  read('words embed', supabase.from('words').select('*,word_categories(slug,name_en,name_fr,name_ar)').limit(1)),
);

await check('achievements - admin columns', () =>
  read('achievements', supabase.from('achievements').select('id,title,description,icon,rarity,xp,color,active,created_at').limit(1)),
);

await check('moderation_actions - moderation columns', () =>
  read(
    'moderation_actions',
    supabase.from('moderation_actions').select('id,target_user_id,moderator_id,action,reason,expires_at,created_at').limit(1),
  ),
);

await check('matches - admin list with players', () =>
  read('matches admin', supabase.from('matches').select('*,match_players(user_id,score,place)').limit(1)), {
  hint: 'apply supabase/migrations/0004_fix_match_rls.sql',
});

await check('player_statistics - competitive columns', () =>
  read(
    'player_statistics',
    supabase
      .from('player_statistics')
      .select('user_id,matches,wins,total_points,best_score,current_streak,best_streak,correct_guesses,drawings')
      .limit(1),
  ),
);

await check('player_achievements - unlock columns', () =>
  read('player_achievements', supabase.from('player_achievements').select('user_id,achievement_id,unlocked_at,match_id').limit(1)),
);

await check('words - word pack columns', () =>
  read('words', supabase.from('words').select('id,language,word,difficulty,category_id,active').limit(1)),
);

await check('word_categories - seeded categories', async () => {
  const { data, error } = await supabase.from('word_categories').select('slug').limit(50);
  if (error) throw new Error(error.message);
  assert((data ?? []).length >= 8, `expected the 8 seeded categories, found ${(data ?? []).length}`);
  return `${(data ?? []).length} categories`;
});

await check('achievements - seeded catalogue', async () => {
  const { data, error } = await supabase.from('achievements').select('id').limit(100);
  if (error) throw new Error(error.message);
  assert((data ?? []).length >= 9, `expected the 9 seeded achievements, found ${(data ?? []).length}`);
  return `${(data ?? []).length} achievements`;
});

await check('seasons - one active season', async () => {
  const { data, error } = await supabase.from('seasons').select('id,name,is_active').eq('is_active', true).limit(2);
  if (error) throw new Error(error.message);
  assert((data ?? []).length === 1, `expected exactly one active season, found ${(data ?? []).length}`);
  return data[0].name;
});

// -------------------------------------- columns used by the Worker and admin API
await checkColumns('matches - columns the Worker inserts', 'matches', 'room_code,host_id,language,settings,status,total_rounds,winner_id,started_at,finished_at,created_at');
await checkColumns('match_players - columns the engine stores', 'match_players', 'match_id,user_id,score,place,correct_guesses,drawer_points,is_bot');
await checkColumns('player_statistics - columns apply_match_result updates', 'player_statistics', 'correct_guesses,drawings,updated_at');
await checkColumns('rankings - columns apply_match_result updates', 'rankings', 'season_id,user_id,period,points,wins,rank,previous_rank,country,updated_at');
await checkColumns('profiles - competitive columns the server updates', 'profiles', 'xp,level,points,country,role,status');
await checkColumns('achievements - unlock columns', 'achievements', 'id,xp,active');
await checkColumns('words - admin insert column', 'words', 'created_by');
await checkColumns('reports - admin resolve columns', 'reports', 'resolved_at,resolved_by');
await checkColumns('moderation_actions - admin insert column', 'moderation_actions', 'reason');
await checkColumns('user_settings - owner column', 'user_settings', 'user_id');
await checkColumns('friendships - created_at', 'friendships', 'created_at');
await checkColumns('friend_requests - responded_at', 'friend_requests', 'responded_at');
await checkColumns('admin_audit_logs - ordering column', 'admin_audit_logs', 'created_at');

// ------------------------------------------------------------ storage
await check('avatars bucket - public read endpoint', async () => {
  const publicUrl = supabase.storage.from('avatars').getPublicUrl('integration-probe/none.png').data.publicUrl;
  const response = await fetch(publicUrl);
  const body = await response.text();
  assert(!/bucket not found/i.test(body), 'the avatars bucket does not exist');
  // A missing object in an existing public bucket is the expected answer.
  assert(response.status === 400 || response.status === 404, `unexpected status ${response.status}`);
  return 'bucket exists and is publicly readable';
});

await check('avatars bucket - anonymous upload is refused', async () => {
  const response = await fetch(`${url}/storage/v1/object/avatars/integration-probe/anon.png`, {
    method: 'POST',
    headers: { ...anonHeaders, 'content-type': 'image/png' },
    body: new Uint8Array([137, 80, 78, 71]),
  });
  assert(response.status >= 400, 'anonymous upload was accepted - the storage policy is too open');
  return `refused with HTTP ${response.status}`;
});

// ------------------------------------------------------------ auth service
await check('auth service reachable', async () => {
  const response = await fetch(`${url}/auth/v1/settings`, { headers: anonHeaders });
  assert(response.ok, `auth settings returned HTTP ${response.status}`);
  const settings = await response.json();
  const email = settings?.external?.email === true;
  return `email provider ${email ? 'enabled' : 'disabled'}, signups ${settings?.disable_signup ? 'disabled' : 'enabled'}, email confirmation ${settings?.mailer_autoconfirm ? 'off' : 'on'}`;
});

await check('auth JWKS endpoint - Worker JWT verification', async () => {
  const response = await fetch(`${url}/auth/v1/.well-known/jwks.json`);
  assert(response.ok, `JWKS returned HTTP ${response.status}`);
  const body = await response.json();
  const keys = Array.isArray(body?.keys) ? body.keys : [];
  assert(keys.length > 0, 'no signing keys published');
  return `${keys.length} signing key(s): ${keys.map((key) => `${key.alg}/${key.kty}`).join(', ')}`;
});

await check('auth rejects invalid credentials', async () => {
  const response = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { ...anonHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'integration-probe@example.com', password: 'not-a-real-password' }),
  });
  const body = await response.json().catch(() => ({}));
  assert(response.status === 400, `expected HTTP 400, got ${response.status}`);
  assert(/invalid/i.test(body?.msg ?? body?.error_description ?? ''), 'unexpected error message');
  return 'invalid login rejected with 400';
});

// ------------------------------------------------ optional signed-in checks
// Set SUPABASE_TEST_EMAIL / SUPABASE_TEST_PASSWORD to a confirmed account to
// run these. Without it nothing is written and the checks are reported SKIP.
const testEmail = (process.env.SUPABASE_TEST_EMAIL ?? '').trim();
const testPassword = process.env.SUPABASE_TEST_PASSWORD ?? '';
const sessionHint = 'needs a confirmed test account: set SUPABASE_TEST_EMAIL and SUPABASE_TEST_PASSWORD';
let testUserId = null;
let testSignedIn = false;

if (testEmail && testPassword) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: testEmail, password: testPassword });
  if (error) {
    record('test account sign-in', 'FAIL', error.message);
  } else {
    testUserId = data.user.id;
    testSignedIn = true;
    record('test account sign-in', 'PASS', `signed in as ${data.user.email}`);
  }
} else {
  record('test account sign-in', 'SKIP', sessionHint);
}

await check(
  'profile, settings and statistics rows exist for the test account',
  async () => {
    const profile = await supabase.from('profiles').select('id,username').eq('id', testUserId).maybeSingle();
    if (profile.error) throw new Error(`profiles: ${profile.error.message}`);
    assert(profile.data, 'no profile row - the handle_new_user trigger did not create one');
    const settings = await supabase.from('user_settings').select('user_id').eq('user_id', testUserId).maybeSingle();
    if (settings.error) throw new Error(`user_settings: ${settings.error.message}`);
    assert(settings.data, 'no user_settings row - the handle_new_user trigger did not create one');
    const stats = await supabase.from('player_statistics').select('user_id').eq('user_id', testUserId).maybeSingle();
    if (stats.error) throw new Error(`player_statistics: ${stats.error.message}`);
    assert(stats.data, 'no player_statistics row - the handle_new_user trigger did not create one');
    return `profile ${profile.data.username} with settings and statistics`;
  },
  { skip: testSignedIn ? undefined : sessionHint },
);

await check(
  'avatar upload, public read and delete as the signed-in player',
  async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
      'base64',
    );
    const path = `${testUserId}/integration-probe-${Date.now()}.png`;
    const uploaded = await supabase.storage
      .from('avatars')
      .upload(path, new Blob([png], { type: 'image/png' }), { contentType: 'image/png', upsert: true });
    if (uploaded.error) throw new Error(`upload: ${uploaded.error.message}`);
    const publicUrl = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
    const response = await fetch(publicUrl);
    const removed = await supabase.storage.from('avatars').remove([path]);
    if (removed.error) throw new Error(`delete: ${removed.error.message}`);
    assert(response.ok, `the uploaded avatar is not publicly readable (HTTP ${response.status})`);
    return 'uploaded, publicly readable and deleted';
  },
  { skip: testSignedIn ? undefined : sessionHint },
);

await check(
  'profile and settings writes are accepted for the signed-in player',
  async () => {
    const profile = await supabase.from('profiles').select('display_name').eq('id', testUserId).single();
    if (profile.error) throw new Error(`profiles: ${profile.error.message}`);
    // A no-op update: it exercises the RLS policy and column grant without
    // changing anything the person cares about.
    const profileWrite = await supabase
      .from('profiles')
      .update({ display_name: profile.data.display_name })
      .eq('id', testUserId);
    if (profileWrite.error) throw new Error(`profiles update: ${profileWrite.error.message}`);
    const settings = await supabase.from('user_settings').select('language').eq('user_id', testUserId).single();
    if (settings.error) throw new Error(`user_settings: ${settings.error.message}`);
    const settingsWrite = await supabase
      .from('user_settings')
      .update({ language: settings.data.language })
      .eq('user_id', testUserId);
    if (settingsWrite.error) throw new Error(`user_settings update: ${settingsWrite.error.message}`);
    return 'both no-op updates accepted';
  },
  { skip: testSignedIn ? undefined : sessionHint },
);

await check(
  'friends, requests and rankings read as the signed-in player',
  async () => {
    const friends = await supabase
      .from('friendships')
      .select('id,user_a,user_b')
      .or(`user_a.eq.${testUserId},user_b.eq.${testUserId}`)
      .limit(1);
    if (friends.error) throw new Error(`friendships: ${friends.error.message}`);
    const requests = await supabase
      .from('friend_requests')
      .select('id')
      .or(`sender_id.eq.${testUserId},receiver_id.eq.${testUserId}`)
      .limit(1);
    if (requests.error) throw new Error(`friend_requests: ${requests.error.message}`);
    const ladder = await supabase.from('rankings').select('id,points,rank').limit(1);
    if (ladder.error) throw new Error(`rankings: ${ladder.error.message}`);
    return 'friendships, friend requests and rankings readable';
  },
  { skip: testSignedIn ? undefined : sessionHint },
);

if (testSignedIn) await supabase.auth.signOut();

// ------------------------------------------------- optional service-role probe
// The service-role key must stay server-side. Pass it through the shell
// environment only, never app/.env and never a VITE_ variable.
const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
const serviceHint = 'set SUPABASE_SERVICE_ROLE_KEY in the shell environment (never in app/.env or a VITE_ variable)';

await check(
  'apply_match_result - Worker persistence function',
  async () => {
    const response = await fetch(`${url}/rest/v1/rpc/apply_match_result`, {
      method: 'POST',
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        p_external_id: null,
        p_room_code: null,
        p_host_id: null,
        p_language: null,
        p_settings: null,
        p_total_rounds: null,
        p_winner_id: null,
        p_started_at: null,
        p_finished_at: null,
        p_players: null,
      }),
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 404) throw new Error('function not found - apply supabase/migrations/0002_match_results.sql');
    // All-null arguments fail the function's own validation before writing.
    if (/external id required/i.test(body?.message ?? '')) return 'function exists and the service role can execute it';
    throw new Error(`unexpected answer ${response.status}: ${body?.message ?? 'no message'}`);
  },
  { skip: serviceKey ? undefined : serviceHint },
);

await check(
  'matches.external_id - idempotency column (service role)',
  async () => {
    const response = await fetch(`${url}/rest/v1/matches?select=external_id&limit=0`, {
      headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.message ?? `HTTP ${response.status}`);
    }
    return 'column exists';
  },
  { skip: serviceKey ? undefined : serviceHint },
);

// ------------------------------------------------------------ report
const width = Math.max(...results.map((entry) => entry.name.length));
for (const entry of results) {
  console.log(`${entry.status.padEnd(4)}  ${entry.name.padEnd(width)}  ${entry.detail}`);
}
const count = (status) => results.filter((entry) => entry.status === status).length;
console.log('');
console.log(`${count('PASS')} passed, ${count('FAIL')} failed, ${count('SKIP')} skipped.`);
process.exit(count('FAIL') ? 1 : 0);
