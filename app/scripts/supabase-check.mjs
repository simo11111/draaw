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

await check('profile creation on sign-up and authenticated RLS', () => undefined, {
  skip: 'needs a confirmed test account: email confirmation is enabled and no test credentials were provided',
});

await check('avatar upload as a signed-in player', () => undefined, {
  skip: 'needs a confirmed test account',
});

await check('friends, reports and settings writes', () => undefined, {
  skip: 'needs a confirmed test account',
});

await check('apply_match_result - Worker persistence function', () => undefined, {
  skip: 'needs the service-role key (server secret); cannot be called from the browser configuration',
});

// ------------------------------------------------------------ report
const width = Math.max(...results.map((entry) => entry.name.length));
for (const entry of results) {
  console.log(`${entry.status.padEnd(4)}  ${entry.name.padEnd(width)}  ${entry.detail}`);
}
const count = (status) => results.filter((entry) => entry.status === status).length;
console.log('');
console.log(`${count('PASS')} passed, ${count('FAIL')} failed, ${count('SKIP')} skipped.`);
process.exit(count('FAIL') ? 1 : 0);
