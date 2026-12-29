import { RoomDO, type Env } from './room';
import { LobbyDO } from './lobby';
import { handleAdmin } from './admin';
import { handleSocial } from './social';

export { RoomDO, LobbyDO };

// MD-09: CORS is limited to the production site and local development.
// Bearer/guest tokens are not cookies, but a wildcard origin let any site
// drive the API from a victim's browser.
const ALLOWED_ORIGINS = new Set(['https://mimo-draw.pages.dev']);

export function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return null;
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = allowedOrigin(request.headers.get('Origin'));
  const headers: Record<string, string> = {
    'access-control-allow-headers': 'content-type, authorization, x-guest-token',
    'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    vary: 'Origin',
  };
  if (origin) headers['access-control-allow-origin'] = origin;
  return headers;
}

function withCors(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(corsHeaders(request))) headers.set(key, value);
  if (!allowedOrigin(request.headers.get('Origin'))) headers.delete('access-control-allow-origin');
  return new Response(response.body, { status: response.status, headers });
}

interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/**
 * MD-09: per-IP edge rate limit (Cloudflare ratelimit binding) for the
 * abusable route groups. Graceful when the binding is absent (local dev)
 * or errors — in-room per-socket limits still apply.
 */
export async function rateLimited(
  env: Env & { RATE_LIMITER?: RateLimitBinding },
  request: Request,
  bucket: string,
): Promise<boolean> {
  if (!env.RATE_LIMITER) return false;
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  try {
    const { success } = await env.RATE_LIMITER.limit({ key: `${bucket}:${ip}` });
    return !success;
  } catch {
    return false;
  }
}

/**
 * MIMO DRAW API Worker.
 *
 * Routes:
 *   GET  /health            - liveness probe
 *   GET  /lobby/rooms       - the public room directory (one snapshot)
 *   WS   /lobby/ws          - the same directory, pushed live on every change
 *   GET  /room/:code        - public room summary (no secrets)
 *   WS   /room/:code        - the authoritative room connection
 *
 * Each room code maps to exactly one RoomDO instance. The worker never keeps
 * game state itself; it only forwards to the right coordinator.
 */
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const bucket = url.pathname.startsWith('/admin')
      ? 'admin'
      : url.pathname.startsWith('/social')
        ? 'social'
        : url.pathname.startsWith('/lobby')
          ? 'lobby'
          : url.pathname.startsWith('/room/')
            ? 'room'
            : null;
    if (bucket && (await rateLimited(env, request, bucket))) {
      return withCors(request, new Response(JSON.stringify({ error: 'rate_limited' }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '60' },
      }));
    }

    if (url.pathname === '/health') {
      return withCors(request, new Response(JSON.stringify({ ok: true, service: 'mimo-draw-api' }), {
        headers: { 'content-type': 'application/json' },
      }));
    }

    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
      return withCors(request, await handleAdmin(request, env));
    }

    if (url.pathname === '/social' || url.pathname.startsWith('/social/')) {
      return withCors(request, await handleSocial(request, env, url));
    }

    if (url.pathname === '/lobby/ws') {
      if (!env.LOBBY) {
        return withCors(request, new Response(JSON.stringify({ error: 'lobby_unavailable' }), { status: 503, headers: { 'content-type': 'application/json' } }));
      }
      const stub = env.LOBBY.get(env.LOBBY.idFromName('global'));
      return stub.fetch(request);
    }

    if (url.pathname === '/lobby/rooms' || url.pathname === '/lobby/rooms/') {
      if (request.method !== 'GET') {
        return withCors(request, new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers: { 'content-type': 'application/json' } }));
      }
      if (!env.LOBBY) {
        return withCors(request, new Response(JSON.stringify({ rooms: [], error: 'lobby_unavailable' }), { status: 503, headers: { 'content-type': 'application/json' } }));
      }
      const stub = env.LOBBY.get(env.LOBBY.idFromName('global'));
      return withCors(request, await stub.fetch('https://lobby/rooms'));
    }

    const match = url.pathname.match(/^\/room\/([A-Za-z0-9]{3,12})\/?$/);
    if (!match) {
      return withCors(request, new Response(JSON.stringify({ error: 'not_found' }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      }));
    }

    const code = match[1].toUpperCase();
    const id = env.ROOMS.idFromName(code);
    const stub = env.ROOMS.get(id);
    const response = await stub.fetch(request);
    return request.headers.get('Upgrade') === 'websocket' ? response : withCors(request, response);
  },
};
