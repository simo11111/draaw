import { RoomDO, type Env } from './room';
import { LobbyDO } from './lobby';
import { handleAdmin } from './admin';
import { handleSocial } from './social';

export { RoomDO, LobbyDO };

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization, x-guest-token',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE, OPTIONS',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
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
      return new Response(null, { status: 204, headers: CORS });
    }

    if (url.pathname === '/health') {
      return withCors(new Response(JSON.stringify({ ok: true, service: 'mimo-draw-api' }), {
        headers: { 'content-type': 'application/json' },
      }));
    }

    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) {
      return withCors(await handleAdmin(request, env));
    }

    if (url.pathname === '/social' || url.pathname.startsWith('/social/')) {
      return withCors(await handleSocial(request, env, url));
    }

    if (url.pathname === '/lobby/ws') {
      if (!env.LOBBY) {
        return withCors(new Response(JSON.stringify({ error: 'lobby_unavailable' }), { status: 503, headers: { 'content-type': 'application/json' } }));
      }
      const stub = env.LOBBY.get(env.LOBBY.idFromName('global'));
      return stub.fetch(request);
    }

    if (url.pathname === '/lobby/rooms' || url.pathname === '/lobby/rooms/') {
      if (request.method !== 'GET') {
        return withCors(new Response(JSON.stringify({ error: 'method_not_allowed' }), { status: 405, headers: { 'content-type': 'application/json' } }));
      }
      if (!env.LOBBY) {
        return withCors(new Response(JSON.stringify({ rooms: [], error: 'lobby_unavailable' }), { status: 503, headers: { 'content-type': 'application/json' } }));
      }
      const stub = env.LOBBY.get(env.LOBBY.idFromName('global'));
      return withCors(await stub.fetch('https://lobby/rooms'));
    }

    const match = url.pathname.match(/^\/room\/([A-Za-z0-9]{3,12})\/?$/);
    if (!match) {
      return withCors(new Response(JSON.stringify({ error: 'not_found' }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      }));
    }

    const code = match[1].toUpperCase();
    const id = env.ROOMS.idFromName(code);
    const stub = env.ROOMS.get(id);
    const response = await stub.fetch(request);
    return request.headers.get('Upgrade') === 'websocket' ? response : withCors(response);
  },
};
