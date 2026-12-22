import { RoomDO, type Env } from './room';

export { RoomDO };

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-allow-methods': 'GET, OPTIONS',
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
