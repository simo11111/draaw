import { describe, expect, it } from 'vitest';
import { createHmac, generateKeyPairSync, randomUUID, sign as cryptoSign } from 'node:crypto';
import { verifySupabaseJwt } from './auth';

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function basePayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    sub: randomUUID(),
    aud: 'authenticated',
    role: 'authenticated',
    iss: 'https://test.supabase.co/auth/v1',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...overrides,
  };
}

function hs256Token(payload: Record<string, unknown>, secret: string): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const signature = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const rsaJwk = { ...rsa.publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'RS256', use: 'sig' };

function rs256Token(payload: Record<string, unknown>): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'test-key' }));
  const body = b64url(JSON.stringify(payload));
  const signature = cryptoSign('RSA-SHA256', Buffer.from(`${header}.${body}`), rsa.privateKey).toString('base64url');
  return `${header}.${body}.${signature}`;
}

describe('verifySupabaseJwt', () => {
  it('accepts a valid HS256 token and returns the user', async () => {
    const payload = basePayload({ iss: undefined, aud: undefined });
    const result = await verifySupabaseJwt(hs256Token(payload, 'test-secret'), { SUPABASE_JWT_SECRET: 'test-secret' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.user.id).toBe(String(payload.sub).toLowerCase());
      expect(result.user.role).toBe('authenticated');
    }
  });

  it('rejects an expired token', async () => {
    const payload = basePayload({ exp: Math.floor(Date.now() / 1000) - 5 });
    const result = await verifySupabaseJwt(hs256Token(payload, 'test-secret'), { SUPABASE_JWT_SECRET: 'test-secret' });
    expect(result).toMatchObject({ ok: false, code: 'expired_token' });
  });

  it('rejects a token signed with another secret', async () => {
    const result = await verifySupabaseJwt(hs256Token(basePayload(), 'wrong'), { SUPABASE_JWT_SECRET: 'test-secret' });
    expect(result).toMatchObject({ ok: false, code: 'invalid_token' });
  });

  it('rejects a token from another audience or issuer', async () => {
    const env = { SUPABASE_JWT_SECRET: 'test-secret', SUPABASE_URL: 'https://test.supabase.co' };
    const wrongAudience = await verifySupabaseJwt(hs256Token(basePayload({ aud: 'anon' }), 'test-secret'), env);
    expect(wrongAudience.ok).toBe(false);
    const wrongIssuer = await verifySupabaseJwt(hs256Token(basePayload({ iss: 'https://evil.example/auth/v1' }), 'test-secret'), env);
    expect(wrongIssuer.ok).toBe(false);
  });

  it('reports auth_unavailable instead of accepting a token it cannot verify', async () => {
    const result = await verifySupabaseJwt(hs256Token(basePayload(), 'secret'), {});
    expect(result).toMatchObject({ ok: false, code: 'auth_unavailable' });
  });

  it('verifies RS256 tokens against the project JWKS and caches the keys', async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response(JSON.stringify({ keys: [rsaJwk] }), { headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    const env = { SUPABASE_URL: 'https://test.supabase.co' };
    const token = rs256Token(basePayload());
    const first = await verifySupabaseJwt(token, env, { fetchImpl });
    expect(first.ok).toBe(true);
    const second = await verifySupabaseJwt(rs256Token(basePayload()), env, { fetchImpl });
    expect(second.ok).toBe(true);
    expect(calls).toBe(1);
  });

  it('rejects a garbage token', async () => {
    const result = await verifySupabaseJwt('not-a-jwt', { SUPABASE_JWT_SECRET: 'test-secret' });
    expect(result).toMatchObject({ ok: false, code: 'invalid_token' });
  });
});
