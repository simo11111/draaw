import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleSocial, testEffectivePresence } from './social';

const env = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
};
const GUEST_ID = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'a'.repeat(64);

interface RestCall {
  url: string;
  method: string;
  body: unknown;
  headers: Record<string, string>;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function mockRest(responder: (call: RestCall, index: number) => Response | undefined) {
  const calls: RestCall[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers: Record<string, string> = {};
    const rawHeaders = init?.headers as Record<string, string> | undefined;
    if (rawHeaders) for (const [key, value] of Object.entries(rawHeaders)) headers[key.toLowerCase()] = value;
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    const call: RestCall = { url, method: init?.method ?? 'GET', body, headers };
    calls.push(call);
    const custom = responder(call, calls.length - 1);
    if (custom) return custom;
    return jsonResponse([], 200);
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}

function guestRequest(path: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  headers.set('x-guest-token', TOKEN);
  if (init.body) headers.set('content-type', 'application/json');
  return new Request(`https://api.example.com${path}`, { ...init, headers });
}

async function call(request: Request): Promise<{ status: number; body: any }> {
  const url = new URL(request.url);
  const response = await handleSocial(request, env, url);
  const body = await response.json();
  return { status: response.status, body };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('social Worker: configuration and routing', () => {
  it('reports a missing service configuration instead of crashing', async () => {
    const request = new Request('https://api.example.com/social/available?username=alice');
    const response = await handleSocial(request, {}, new URL(request.url));
    expect(response.status).toBe(503);
    expect(((await response.json()) as { error?: string }).error).toBe('social_unavailable');
  });

  it('returns 404 for unknown social routes', async () => {
    mockRest(() => undefined);
    const result = await call(new Request('https://api.example.com/social/nope'));
    expect(result.status).toBe(404);
    expect(result.body.error).toBe('not_found');
  });

  it('serves username availability without an identity and uses the service key', async () => {
    const { calls } = mockRest((call) => {
      if (call.url.includes('/rest/v1/profiles?username=eq.alice')) return jsonResponse([]);
      return undefined;
    });
    const result = await call(new Request('https://api.example.com/social/available?username=Alice'));
    expect(result).toEqual({ status: 200, body: { available: true, username: 'alice' } });
    expect(calls[0].headers.apikey).toBe('service-role-key');
    expect(calls[0].headers.authorization).toBe('Bearer service-role-key');
  });

  it('reports migration_pending (503) when a social table is not created yet', async () => {
    mockRest(() =>
      jsonResponse(
        { code: 'PGRST205', message: "Could not find the table 'public.progress' in the schema cache" },
        404,
      ),
    );
    const result = await call(new Request('https://api.example.com/social/available?username=alice'));
    expect(result.status).toBe(503);
    expect(result.body.error).toBe('migration_pending');
  });

  it('rejects state reads without a guest token or session', async () => {
    mockRest(() => undefined);
    const result = await call(new Request('https://api.example.com/social/state'));
    expect(result.status).toBe(401);
    expect(result.body.error).toBe('missing_token');
  });
});

describe('social Worker: guest registration', () => {
  it('creates a real profile row, hashes the token, and never stores the raw token', async () => {
    const { calls } = mockRest((call, index) => {
      if (call.url.includes('/rest/v1/system_settings')) return jsonResponse([]);
      if (call.url.includes('/rest/v1/guest_accounts?token_hash=eq.') && call.method === 'GET') return jsonResponse([]);
      if (call.url.includes('/rest/v1/guest_accounts?select=profile_id&created_at=gte.')) return jsonResponse([]);
      if (call.url.includes('/rest/v1/profiles?username=eq.newbie') && call.method === 'GET') return jsonResponse([]);
      if (call.url.endsWith('/rest/v1/profiles') && call.method === 'POST') return jsonResponse(null, 201);
      if (call.url.endsWith('/rest/v1/guest_accounts') && call.method === 'POST') return jsonResponse(null, 201);
      throw new Error(`unexpected REST call #${index}: ${call.method} ${call.url}`);
    });

    const request = new Request('https://api.example.com/social/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        token: TOKEN,
        username: 'newbie',
        displayName: 'Newbie',
        avatar: 'panda',
        avatarColor: 'ocean',
      }),
    });
    const result = await call(request);
    expect(result.status).toBe(200);
    expect(result.body.created).toBe(true);
    expect(result.body.username).toBe('newbie');
    expect(result.body.profileId).toMatch(/^[0-9a-f-]{36}$/);

    const profileInsert = calls.find((c) => c.url.endsWith('/rest/v1/profiles') && c.method === 'POST');
    expect(profileInsert?.body).toMatchObject({
      id: result.body.profileId,
      username: 'newbie',
      display_name: 'Newbie',
      avatar_seed: 'panda',
      avatar_color: 'ocean',
      privacy: 'public',
    });
    const linkInsert = calls.find((c) => c.url.endsWith('/rest/v1/guest_accounts') && c.method === 'POST');
    expect(linkInsert?.body).toEqual({
      token_hash: expect.stringMatching(/^[a-f0-9]{64}$/),
      profile_id: result.body.profileId,
    });
    const linkBody = linkInsert?.body as { token_hash: string };
    expect(linkBody.token_hash).not.toBe(TOKEN);
    expect(JSON.stringify(linkBody)).not.toContain(TOKEN);
  });

  it('reuses the existing guest profile for a known token', async () => {
    mockRest((call) => {
      if (call.url.includes('/rest/v1/guest_accounts?token_hash=eq.')) {
        return jsonResponse([{ profile_id: GUEST_ID }]);
      }
      if (call.url.includes('/rest/v1/profiles?') && call.method === 'GET') {
        return jsonResponse([{ id: GUEST_ID, username: 'returning', display_name: 'Returning', avatar_seed: 'fox', avatar_color: null, level: 2, country: 'MA' }]);
      }
      return jsonResponse([], 200);
    });
    const result = await call(
      new Request('https://api.example.com/social/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, username: 'ignored', displayName: 'x', avatar: 'fox' }),
      }),
    );
    expect(result.body).toMatchObject({ profileId: GUEST_ID, created: false, username: 'returning' });
  });

  it('suffixes a username taken in a race instead of failing the guest', async () => {
    let profileChecks = 0;
    mockRest((call) => {
      if (call.url.includes('/rest/v1/guest_accounts?token_hash=eq.') && call.method === 'GET') return jsonResponse([]);
      if (call.url.includes('/rest/v1/guest_accounts?select=profile_id&created_at=gte.')) return jsonResponse([]);
      if (call.url.includes('/rest/v1/profiles?username=eq.') && call.method === 'GET') {
        profileChecks += 1;
        return jsonResponse(profileChecks === 1 ? [{ id: 'taken' }] : []);
      }
      return jsonResponse(null, call.method === 'POST' ? 201 : 200);
    });
    const result = await call(
      new Request('https://api.example.com/social/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: TOKEN, username: 'popular', displayName: 'Popular', avatar: 'fox' }),
      }),
    );
    expect(result.status).toBe(200);
    expect(result.body.username).toMatch(/^popular_[0-9a-f]{4}$/);
    expect(result.body.created).toBe(true);
  });
});

describe('social Worker: requests and presence', () => {
  it('refuses a friend request to your own username', async () => {
    const { calls } = mockRest((call) => {
      if (call.url.includes('/rest/v1/guest_accounts?token_hash=eq.')) return jsonResponse([{ profile_id: GUEST_ID }]);
      if (call.url.includes('/rest/v1/profiles?') && call.method === 'GET') {
        return jsonResponse([{ id: GUEST_ID, username: 'myself', display_name: 'Myself', avatar_seed: 'fox', level: 1 }]);
      }
      throw new Error(`unexpected call ${call.method} ${call.url}`);
    });
    const result = await call(
      guestRequest('/social/request', {
        method: 'POST',
        body: JSON.stringify({ username: 'myself' }),
      }),
    );
    expect(result.status).toBe(400);
    expect(result.body.error).toBe('invalid_target');
    expect(calls.some((c) => c.url.includes('/rest/v1/friend_requests'))).toBe(false);
  });

  it('sends a pending request to another real profile', async () => {
    const targetId = '22222222-2222-4222-8222-222222222222';
    const { calls } = mockRest((call) => {
      if (call.url.includes('/rest/v1/guest_accounts?token_hash=eq.')) return jsonResponse([{ profile_id: GUEST_ID }]);
      if (call.url.includes('/rest/v1/profiles?') && call.method === 'GET') {
        if (call.url.includes(`id=eq.${GUEST_ID}`)) {
          return jsonResponse([{ id: GUEST_ID, username: 'myself', display_name: 'Myself', avatar_seed: 'fox', level: 1 }]);
        }
        return jsonResponse([{ id: targetId, username: 'alice', display_name: 'Alice', avatar_seed: 'owl', level: 2 }]);
      }
      if (call.url.includes('/rest/v1/friendships?')) return jsonResponse([]);
      if (call.url.includes('/rest/v1/profile_blocks?')) return jsonResponse([]);
      if (call.url.includes('/rest/v1/friend_requests?')) return jsonResponse([]);
      if (call.url.endsWith('/rest/v1/friend_requests') && call.method === 'POST') return jsonResponse(null, 201);
      throw new Error(`unexpected call ${call.method} ${call.url}`);
    });
    const result = await call(
      guestRequest('/social/request', { method: 'POST', body: JSON.stringify({ username: 'alice' }) }),
    );
    expect(result).toEqual({ status: 200, body: { ok: true } });
    const insert = calls.find((c) => c.url.endsWith('/rest/v1/friend_requests') && c.method === 'POST');
    expect(insert?.body).toEqual({ sender_id: GUEST_ID, receiver_id: targetId, status: 'pending' });
  });

  it('upserts the caller presence heartbeat with room code', async () => {
    const { calls } = mockRest((call) => {
      if (call.url.includes('/rest/v1/guest_accounts?token_hash=eq.')) return jsonResponse([{ profile_id: GUEST_ID }]);
      if (call.url.includes('/rest/v1/presence?on_conflict=profile_id')) return jsonResponse(null, 201);
      return jsonResponse([], 200);
    });
    const result = await call(
      guestRequest('/social/presence', {
        method: 'POST',
        body: JSON.stringify({ status: 'in_room', roomCode: 'abcde' }),
      }),
    );
    expect(result).toEqual({ status: 200, body: { ok: true } });
    const upsert = calls.find((c) => c.url.includes('/rest/v1/presence?on_conflict=profile_id'));
    expect(upsert?.headers.prefer).toContain('resolution=merge-duplicates');
    expect(upsert?.body).toMatchObject({ profile_id: GUEST_ID, status: 'in_room', room_code: 'ABCDE' });
    expect(new Date((upsert?.body as any).last_seen_at).getTime()).toBeGreaterThan(Date.now() - 5000);
  });

  it('computes effective presence for stale rows', () => {
    const now = Date.now();
    expect(testEffectivePresence({ status: 'online', last_seen_at: new Date(now - 1000).toISOString() }, now)).toBe('online');
    expect(testEffectivePresence({ status: 'online', last_seen_at: new Date(now - 60000).toISOString() }, now)).toBe('offline');
    expect(testEffectivePresence(undefined, now)).toBe('offline');
  });
});

describe('social Worker: state and invites', () => {
  it('returns a snapshot and reports missing tables without failing', async () => {
    mockRest((call) => {
      if (call.url.includes('/rest/v1/guest_accounts?token_hash=eq.')) return jsonResponse([{ profile_id: GUEST_ID }]);
      if (call.url.includes('/rest/v1/friendships?')) return jsonResponse([]);
      if (call.url.includes('/rest/v1/friend_requests?')) return jsonResponse([]);
      if (call.url.includes('/rest/v1/friend_invites?')) return jsonResponse({ code: '42P01', message: 'relation does not exist' }, 404);
      if (call.url.includes('/rest/v1/profile_blocks?')) return jsonResponse({ code: '42P01', message: 'relation does not exist' }, 404);
      return jsonResponse([], 200);
    });
    const result = await call(guestRequest('/social/state'));
    expect(result.status).toBe(200);
    expect(result.body).toEqual({
      friends: [],
      incoming: [],
      outgoing: [],
      invites: [],
      blocked: [],
      missingTables: ['friend_invites', 'profile_blocks'],
    });
  });

  it('rejects accepting an expired invitation with 410', async () => {
    const inviteId = '33333333-3333-4333-8333-333333333333';
    mockRest((call) => {
      if (call.url.includes('/rest/v1/guest_accounts?token_hash=eq.')) return jsonResponse([{ profile_id: GUEST_ID }]);
      if (call.url.includes('/rest/v1/friend_invites?select=')) {
        return jsonResponse([
          {
            id: inviteId,
            room_code: 'ABCDE',
            room_name: 'Old room',
            expires_at: new Date(Date.now() - 60_000).toISOString(),
          },
        ]);
      }
      if (call.url.includes('/rest/v1/friend_invites?id=eq.')) return jsonResponse(null, 204);
      return jsonResponse([], 200);
    });
    const result = await call(
      guestRequest('/social/invite/respond', { method: 'POST', body: JSON.stringify({ id: inviteId, accept: true }) }),
    );
    expect(result.status).toBe(410);
    expect(result.body.error).toBe('expired');
  });
});
