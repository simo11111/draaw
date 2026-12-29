/**
 * Admin API Worker routes.
 *
 * Every request is authorised on the server before touching data:
 *  1. `Authorization: Bearer <ADMIN_TOKEN>` is accepted only when the
 *     deployment configured ADMIN_TOKEN (bootstrap / automation).
 *  2. Otherwise a Supabase access token is verified and the caller's profile
 *     must have role = 'admin' and status = 'active' in the database. A role
 *     claim sent by a browser is never trusted.
 *
 * All data access uses the service-role key, which never leaves the Worker.
 */
import { verifySupabaseJwt, type AuthEnv } from './auth';
import { fetchSystemSettings, sanitizeSystemSettings, SYSTEM_KEY_MAP, type SystemSettings } from './systemSettings';

export interface AdminEnv extends AuthEnv {
  SUPABASE_SERVICE_ROLE_KEY?: string;
  ADMIN_TOKEN?: string;
}

type Actor = { id: string | null; via: 'token' | 'jwt' };

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function requireServiceKey(env: AdminEnv): string {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new HttpError(503, 'The admin API needs SUPABASE_SERVICE_ROLE_KEY as a Worker secret.');
  return key;
}

function apiBase(env: AdminEnv): string {
  const url = env.SUPABASE_URL?.replace(/\/+$/, '');
  if (!url) throw new HttpError(503, 'The admin API needs SUPABASE_URL as a Worker secret.');
  return `${url}/rest/v1`;
}

async function rest<T = unknown>(
  env: AdminEnv,
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<T> {
  const key = requireServiceKey(env);
  const response = await fetch(`${apiBase(env)}/${path}`, {
    method: init.method ?? 'GET',
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      ...init.headers,
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!response.ok) {
    const detail =
      data && typeof data === 'object' && 'message' in data
        ? String((data as { message: unknown }).message)
        : `Supabase request failed (${response.status})`;
    throw new HttpError(response.status >= 500 ? 502 : 400, detail);
  }
  return data as T;
}

async function countRows(env: AdminEnv, table: string, filter = ''): Promise<number> {
  const key = requireServiceKey(env);
  const response = await fetch(`${apiBase(env)}/${table}?select=id${filter ? `&${filter}` : ''}`, {
    method: 'HEAD',
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      prefer: 'count=exact',
      range: '0-0',
    },
  });
  if (!response.ok) return 0;
  const range = response.headers.get('content-range') ?? '';
  const total = Number(range.split('/')[1]);
  return Number.isFinite(total) ? total : 0;
}

/** MD-39: constant-time token comparison (hash both sides first). */
export async function timingSafeEqualString(a: string, b: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(digestA);
  const bytesB = new Uint8Array(digestB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) diff |= bytesA[i] ^ bytesB[i];
  return diff === 0;
}

async function authenticate(request: Request, env: AdminEnv): Promise<Actor> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new HttpError(401, 'Sign in as an administrator first.');

  if (env.ADMIN_TOKEN && (await timingSafeEqualString(token, env.ADMIN_TOKEN))) {
    return { id: null, via: 'token' };
  }

  const auth = await verifySupabaseJwt(token, env);
  if (!auth.ok) throw new HttpError(401, auth.message);

  const rows = await rest<Array<{ id: string; role: string; status: string }>>(
    env,
    `profiles?id=eq.${encodeURIComponent(auth.user.id)}&select=id,role,status`,
  );
  const profile = rows[0];
  if (!profile || profile.role !== 'admin' || profile.status !== 'active') {
    throw new HttpError(403, 'This account is not an active administrator.');
  }
  return { id: profile.id, via: 'jwt' };
}

async function audit(env: AdminEnv, actor: Actor, action: string, targetType: string, targetId: string, details: unknown = {}) {
  await rest(env, 'admin_audit_logs', {
    method: 'POST',
    headers: { prefer: 'return=minimal' },
    body: { actor_id: actor.id, action, target_type: targetType, target_id: targetId, details },
  });
}

function stringParam(value: unknown, max = 100): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function intParam(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

const MAX_ADMIN_BODY_BYTES = 262_144;

async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.includes('application/json')) return {};
  // MD-21: cap before parsing so an oversized body is never materialised
  // as JSON. Admin payloads are small settings/word records.
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(declared) && declared > MAX_ADMIN_BODY_BYTES) {
    throw new HttpError(413, 'The request body is too large.');
  }
  const text = await request.text();
  if (text.length > MAX_ADMIN_BODY_BYTES) {
    throw new HttpError(413, 'The request body is too large.');
  }
  try {
    const body = text ? JSON.parse(text) : {};
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    throw new HttpError(400, 'The request body is not valid JSON.');
  }
}

async function route(request: Request, env: AdminEnv, actor: Actor): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/admin\/?/, '');
  const parts = path.split('/').filter(Boolean);
  const method = request.method.toUpperCase();
  const resource = parts[0] ?? '';

  // ---------------------------------------------------------------- achievements catalogue
  if (resource === 'achievements' && !parts[1] && method === 'GET') {
    const rows = await rest(env, 'achievements?select=id,title,description,icon,rarity,xp,color,active&order=xp.desc');
    return json({ achievements: rows });
  }
  if (resource === 'achievements' && parts[1] && method === 'PATCH') {
    const body = await readBody(request);
    const patch: Record<string, unknown> = {};
    if (typeof body.xp === 'number' && Number.isFinite(body.xp)) patch.xp = Math.max(0, Math.min(10000, Math.floor(body.xp)));
    if (typeof body.active === 'boolean') patch.active = body.active;
    if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing allowed to update.');
    const rows = await rest<Array<{ id: string }>>(env, `achievements?id=eq.${encodeURIComponent(parts[1])}`, {
      method: 'PATCH',
      headers: { prefer: 'return=representation' },
      body: patch,
    });
    if (!rows.length) throw new HttpError(404, 'Achievement not found.');
    await audit(env, actor, 'achievement.update', 'achievement', parts[1], patch);
    return json({ ok: true });
  }

  // ---------------------------------------------------------------- overview
  if (resource === 'overview' && method === 'GET') {
    const [users, matches, openReports, words, auditLogs] = await Promise.all([
      countRows(env, 'profiles'),
      countRows(env, 'matches', 'status=eq.finished'),
      countRows(env, 'reports', 'status=eq.open'),
      countRows(env, 'words', 'active=eq.true'),
      rest(env, 'admin_audit_logs?select=*&order=created_at.desc&limit=8'),
    ]);
    return json({ users, matches, openReports, words, auditLogs });
  }

  // ---------------------------------------------------------------- settings
  if (resource === 'settings' && method === 'GET') {
    return json({ settings: await fetchSystemSettings(env) });
  }
  if (resource === 'settings' && method === 'POST') {
    const body = await readBody(request);
    const patch = sanitizeSystemSettings(body.settings ?? body);
    const keys = Object.keys(patch) as (keyof SystemSettings)[];
    if (!keys.length) throw new HttpError(400, 'Nothing allowed to update.');
    const rows = keys.map((key) => ({ key: SYSTEM_KEY_MAP[key], value: patch[key], updated_by: actor.id }));
    await rest(env, 'system_settings?on_conflict=key', {
      method: 'POST',
      headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
      body: rows,
    });
    await audit(env, actor, 'settings.update', 'system_settings', keys.join(','), { keys });
    return json({ settings: await fetchSystemSettings(env) });
  }

  // ---------------------------------------------------------------- users
  if (resource === 'users' && !parts[1] && method === 'GET') {
    const search = stringParam(url.searchParams.get('search'), 40).replace(/[%,()*]/g, '');
    const limit = intParam(url.searchParams.get('limit'), 25, 1, 100);
    const offset = intParam(url.searchParams.get('offset'), 0, 0, 100_000);
    const filter = search
      ? `&or=(username.ilike.*${encodeURIComponent(search)}*,display_name.ilike.*${encodeURIComponent(search)}*)`
      : '';
    const users = await rest(
      env,
      `profiles?select=id,username,display_name,avatar_url,avatar_seed,avatar_frame,country,role,status,level,xp,points,created_at,is_vip,vip_until&order=created_at.desc&limit=${limit}&offset=${offset}${filter}`,
    );
    const userRows = (users ?? []) as Array<Record<string, unknown>>;
    const reportCounts: Record<string, { total: number; open: number }> = {};
    const ids = userRows.map((u) => String(u.id)).filter((id) => /^[\w-]+$/.test(id));
    if (ids.length) {
      const reps = await rest<Array<{ reported_user_id: string; status: string }>>(
        env,
        `reports?select=reported_user_id,status&reported_user_id=in.(${ids.join(',')})&limit=1000`,
      );
      for (const rep of reps ?? []) {
        const entry = (reportCounts[rep.reported_user_id] ??= { total: 0, open: 0 });
        entry.total += 1;
        if (rep.status === 'open' || rep.status === 'reviewing') entry.open += 1;
      }
    }
    // Sign-in method + last login come from the Auth admin API (the profiles
    // table stores neither). Best-effort per user: guests have no auth user.
    const authInfo: Record<string, { provider: string; lastSignInAt: string | null; email: string | null }> = {};
    const authBase = env.SUPABASE_URL?.replace(/\/+$/, '');
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
    if (authBase && serviceKey && ids.length) {
      await Promise.all(ids.map(async (id) => {
        try {
          const res = await fetch(`${authBase}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
            headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` },
            signal: AbortSignal.timeout(4000),
          });
          if (!res.ok) return;
          const u = (await res.json()) as {
            email?: string | null;
            last_sign_in_at?: string | null;
            app_metadata?: { provider?: unknown };
            identities?: Array<{ provider?: unknown }>;
          };
          const provider =
            (typeof u.app_metadata?.provider === 'string' && u.app_metadata.provider) ||
            (typeof u.identities?.[0]?.provider === 'string' && u.identities[0].provider) ||
            (u.email ? 'email' : 'guest');
          authInfo[id] = { provider: String(provider), lastSignInAt: u.last_sign_in_at ?? null, email: u.email ?? null };
        } catch {
          /* guest profile or auth service hiccup: leave defaults */
        }
      }));
    }
    return json({
      users: userRows.map((u) => ({
        ...u,
        email: authInfo[String(u.id)]?.email ?? null,
        authProvider: authInfo[String(u.id)]?.provider ?? 'guest',
        lastSignInAt: authInfo[String(u.id)]?.lastSignInAt ?? null,
        reportCount: reportCounts[String(u.id)]?.total ?? 0,
        openReports: reportCounts[String(u.id)]?.open ?? 0,
      })),
      limit,
      offset,
    });
  }

  // Permanent purge: removes the profile row (cascades social data) and the
  // Supabase auth user when one exists. Irreversible — the UI confirms first.
  if (resource === 'users' && parts[1] && method === 'DELETE') {
    const id = parts[1];
    if (!/^[\w-]+$/.test(id)) throw new HttpError(400, 'Invalid user id.');
    await rest(env, `profiles?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    try {
      const url = env.SUPABASE_URL?.replace(/\/+$/, '');
      const key = env.SUPABASE_SERVICE_ROLE_KEY;
      if (url && key) {
        await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          headers: { apikey: key, authorization: `Bearer ${key}` },
        });
      }
    } catch {
      /* guest profiles have no auth user */
    }
    await audit(env, actor, 'user.purge', 'user', id, {});
    return json({ ok: true });
  }

  if (resource === 'users' && parts[1] && method === 'PATCH') {
    const id = parts[1];
    const body = await readBody(request);
    const patch: Record<string, unknown> = {};
    if (typeof body.status === 'string' && ['active', 'suspended', 'banned', 'deleted'].includes(body.status)) {
      patch.status = body.status;
    }
    if (typeof body.role === 'string' && ['player', 'moderator', 'admin'].includes(body.role)) {
      patch.role = body.role;
    }
    if (typeof body.is_vip === 'boolean') patch.is_vip = body.is_vip;
    if (body.vip_until === null) patch.vip_until = null;
    else if (typeof body.vip_until === 'string' && body.vip_until && !Number.isNaN(Date.parse(body.vip_until))) {
      patch.vip_until = new Date(body.vip_until).toISOString();
    }
    if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing allowed to update.');
    const rows = await rest<Array<{ id: string }>>(env, `profiles?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { prefer: 'return=representation' },
      body: patch,
    });
    if (!rows.length) throw new HttpError(404, 'Player not found.');
    if (patch.status && patch.status !== 'active') {
      await rest(env, 'moderation_actions', {
        method: 'POST',
        headers: { prefer: 'return=minimal' },
        body: {
          target_user_id: id,
          moderator_id: actor.id,
          action: patch.status === 'banned' ? 'ban' : 'suspend',
          reason: stringParam(body.reason, 500) || `Account set to ${String(patch.status)} from the admin panel.`,
        },
      });
    }
    await audit(env, actor, 'user.update', 'profile', id, patch);
    return json({ ok: true, id });
  }

  // ---------------------------------------------------------------- reports
  if (resource === 'reports' && !parts[1] && method === 'GET') {
    const status = stringParam(url.searchParams.get('status'), 20);
    const filter = status ? `&status=eq.${encodeURIComponent(status)}` : '';
    const reports = await rest(
      env,
      `reports?select=*,reporter:profiles!reports_reporter_id_fkey(id,username,display_name),reported:profiles!reports_reported_user_id_fkey(id,username,display_name)&order=created_at.desc&limit=100${filter}`,
    );
    return json({ reports });
  }

  if (resource === 'reports' && parts[1] && method === 'PATCH') {
    const id = parts[1];
    const body = await readBody(request);
    const status = stringParam(body.status, 20);
    if (!['reviewing', 'resolved', 'dismissed'].includes(status)) {
      throw new HttpError(400, 'Status must be reviewing, resolved or dismissed.');
    }
    const patch: Record<string, unknown> = { status };
    if (status !== 'reviewing') {
      patch.resolved_at = new Date().toISOString();
      patch.resolved_by = actor.id;
    }
    await rest(env, `reports?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: patch,
    });
    await audit(env, actor, 'report.update', 'report', id, { status });
    return json({ ok: true, id, status });
  }

  // ---------------------------------------------------------------- words
  if (resource === 'words' && !parts[1] && method === 'GET') {
    const language = stringParam(url.searchParams.get('language'), 4);
    const filter = language ? `&language=eq.${encodeURIComponent(language)}` : '';
    const words = await rest(
      env,
      `words?select=*,word_categories(slug,name_en,name_fr,name_ar)&order=created_at.desc&limit=200${filter}`,
    );
    return json({ words });
  }

  if (resource === 'words' && !parts[1] && method === 'POST') {
    const body = await readBody(request);
    const word = stringParam(body.word, 40).trim();
    const language = stringParam(body.language, 4);
    if (!word) throw new HttpError(400, 'The word is required.');
    if (!['en', 'fr', 'ar', 'ary'].includes(language)) throw new HttpError(400, 'Choose a supported language.');
    const rows = await rest<Array<{ id: string }>>(env, 'words', {
      method: 'POST',
      headers: { prefer: 'return=representation' },
      body: {
        word,
        language,
        category_id: typeof body.category_id === 'string' ? body.category_id : null,
        difficulty: ['easy', 'medium', 'hard'].includes(String(body.difficulty)) ? body.difficulty : 'medium',
        created_by: actor.id,
      },
    });
    await audit(env, actor, 'word.create', 'word', rows[0]?.id ?? word, { word, language });
    return json({ ok: true, word: rows[0] });
  }

  if (resource === 'words' && parts[1] && (method === 'PATCH' || method === 'DELETE')) {
    const id = parts[1];
    const body = method === 'PATCH' ? await readBody(request) : {};
    const patch: Record<string, unknown> =
      method === 'DELETE'
        ? { active: false }
        : {
            ...(typeof body.active === 'boolean' ? { active: body.active } : {}),
            ...(typeof body.category_id === 'string' ? { category_id: body.category_id } : {}),
            ...(['easy', 'medium', 'hard'].includes(String(body.difficulty)) ? { difficulty: body.difficulty } : {}),
          };
    if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing allowed to update.');
    await rest(env, `words?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: patch,
    });
    await audit(env, actor, method === 'DELETE' ? 'word.disable' : 'word.update', 'word', id, patch);
    return json({ ok: true, id });
  }

  // ---------------------------------------------------------------- achievements
  if (resource === 'achievements' && method === 'GET') {
    const achievements = await rest(env, 'achievements?select=*&order=created_at.asc');
    return json({ achievements });
  }

  if (resource === 'achievements' && parts[1] && method === 'PATCH') {
    const body = await readBody(request);
    const patch: Record<string, unknown> = {};
    for (const field of ['title', 'description', 'rarity', 'color']) {
      if (typeof body[field] === 'string') patch[field] = stringParam(body[field], 120);
    }
    if (typeof body.active === 'boolean') patch.active = body.active;
    if (typeof body.xp === 'number') patch.xp = intParam(body.xp, 50, 0, 5000);
    if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing allowed to update.');
    await rest(env, `achievements?id=eq.${encodeURIComponent(parts[1])}`, {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: patch,
    });
    await audit(env, actor, 'achievement.update', 'achievement', parts[1], patch);
    return json({ ok: true, id: parts[1] });
  }

  // ---------------------------------------------------------------- matches
  if (resource === 'matches' && method === 'GET') {
    const matches = await rest(
      env,
      'matches?select=*,match_players(user_id,score,place)&order=created_at.desc&limit=50',
    );
    return json({ matches });
  }

  // ---------------------------------------------------------------- audit
  if (resource === 'audit' && method === 'GET') {
    const logs = await rest(env, 'admin_audit_logs?select=*&order=created_at.desc&limit=200');
    return json({ logs });
  }

  throw new HttpError(404, 'Unknown admin endpoint.');
}

export async function handleAdmin(request: Request, env: AdminEnv): Promise<Response> {
  try {
    const actor = await authenticate(request, env);
    return await route(request, env, actor);
  } catch (error) {
    if (error instanceof HttpError) return json({ error: 'request_failed', message: error.message }, error.status);
    console.error('admin api failed', error);
    return json({ error: 'server_error', message: 'Something went wrong.' }, 500);
  }
}
