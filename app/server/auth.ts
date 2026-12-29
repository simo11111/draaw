/**
 * Supabase access-token verification for the room server.
 *
 * Browsers cannot set custom headers on a WebSocket handshake, so the client
 * sends its short-lived Supabase access token with the `join` message. The
 * Durable Object verifies it here before a player is allowed in:
 *
 *  - HS256 tokens are checked with SUPABASE_JWT_SECRET (legacy Supabase projects).
 *  - RS256 / ES256 tokens are checked against the project's public JWKS
 *    (`<SUPABASE_URL>/auth/v1/.well-known/jwks.json`), cached for 10 minutes.
 *
 * Issuer, audience, expiry and not-before are all validated. The caller may
 * never choose its own identity: the room derives the player id from `sub`.
 */

export interface AuthEnv {
  SUPABASE_URL?: string;
  /** Legacy projects only. Asymmetric JWKS is preferred. */
  SUPABASE_JWT_SECRET?: string;
  SUPABASE_JWT_AUDIENCE?: string;
  SUPABASE_JWT_ISSUER?: string;
}

export interface AuthUser {
  id: string;
  role: string;
  email?: string;
}

export type AuthResult =
  | { ok: true; user: AuthUser }
  | { ok: false; code: 'auth_unavailable' | 'invalid_token' | 'expired_token'; message: string };

interface JwtHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface JwtPayload {
  sub?: string;
  exp?: number;
  nbf?: number;
  iat?: number;
  aud?: string | string[];
  iss?: string;
  role?: string;
  email?: string;
}

interface Jwk {
  kid?: string;
  alg?: string;
  kty?: string;
  [key: string]: unknown;
}

interface JwksCacheEntry {
  at: number;
  keys: Jwk[];
}

const JWKS_TTL_MS = 10 * 60 * 1000;
const jwksCache = new Map<string, JwksCacheEntry>();
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJson<T>(part: string): T | null {
  try {
    return JSON.parse(decoder.decode(base64UrlToBytes(part))) as T;
  } catch {
    return null;
  }
}

function audienceMatches(aud: JwtPayload['aud'], expected: string): boolean {
  if (Array.isArray(aud)) return aud.includes(expected);
  return aud === expected;
}

async function fetchJwks(url: string, fetchImpl: typeof fetch, forceRefresh = false): Promise<Jwk[] | null> {
  const cached = jwksCache.get(url);
  if (!forceRefresh && cached && Date.now() - cached.at < JWKS_TTL_MS) return cached.keys;
  try {
    const response = await fetchImpl(url, { headers: { accept: 'application/json' } });
    if (!response.ok) return null;
    const body = (await response.json()) as { keys?: Jwk[] };
    if (!Array.isArray(body.keys)) return null;
    jwksCache.set(url, { at: Date.now(), keys: body.keys });
    return body.keys;
  } catch {
    return null;
  }
}

async function verifySignature(
  alg: string,
  jwk: Jwk,
  signature: Uint8Array,
  data: Uint8Array,
): Promise<boolean> {
  try {
    if (alg === 'RS256') {
      const key = await crypto.subtle.importKey(
        'jwk',
        jwk as JsonWebKey,
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify'],
      );
      return crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, data);
    }
    if (alg === 'ES256') {
      const key = await crypto.subtle.importKey(
        'jwk',
        jwk as JsonWebKey,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify'],
      );
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, data);
    }
  } catch {
    return false;
  }
  return false;
}

async function verifyHs256(secret: string, signature: Uint8Array, data: Uint8Array): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify'],
  );
  return crypto.subtle.verify('HMAC', key, signature, data);
}

export async function verifySupabaseJwt(
  token: string,
  env: AuthEnv,
  options: { now?: number; fetchImpl?: typeof fetch } = {},
): Promise<AuthResult> {
  const now = options.now ?? Date.now();
  const fetchImpl = options.fetchImpl ?? fetch;
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, code: 'invalid_token', message: 'That sign-in token is malformed.' };
  }
  const header = decodeJson<JwtHeader>(parts[0]);
  const payload = decodeJson<JwtPayload>(parts[1]);
  if (!header?.alg || !payload) {
    return { ok: false, code: 'invalid_token', message: 'That sign-in token is malformed.' };
  }

  let signature: Uint8Array;
  try {
    signature = base64UrlToBytes(parts[2]);
  } catch {
    return { ok: false, code: 'invalid_token', message: 'That sign-in token is malformed.' };
  }
  const signedData = encoder.encode(`${parts[0]}.${parts[1]}`);
  let valid = false;

  if (header.alg === 'HS256') {
    if (!env.SUPABASE_JWT_SECRET) {
      return {
        ok: false,
        code: 'auth_unavailable',
        message: 'Sign-in is not configured on this server yet (missing JWT secret).',
      };
    }
    valid = await verifyHs256(env.SUPABASE_JWT_SECRET, signature, signedData);
  } else if (header.alg === 'RS256' || header.alg === 'ES256') {
    const base = env.SUPABASE_URL?.replace(/\/+$/, '');
    if (!base) {
      return {
        ok: false,
        code: 'auth_unavailable',
        message: 'Sign-in is not configured on this server yet (missing Supabase URL).',
      };
    }
    const jwksUrl = `${base}/auth/v1/.well-known/jwks.json`;
    let keys = await fetchJwks(jwksUrl, fetchImpl);
    if (!keys) {
      return { ok: false, code: 'auth_unavailable', message: 'Could not load the sign-in keys. Try again.' };
    }
    // MD-39: unknown kid likely means key rotation; refresh once instead of
    // rejecting valid logins until the 10-minute cache expires.
    if (header.kid && !keys.some((key) => key.kid === header.kid)) {
      keys = (await fetchJwks(jwksUrl, fetchImpl, true)) ?? keys;
    }
    const candidates = keys.filter(
      (key) =>
        (!header.kid || key.kid === header.kid) &&
        (key.alg ? key.alg === header.alg : true) &&
        (header.alg === 'RS256' ? key.kty === 'RSA' : key.kty === 'EC'),
    );
    for (const jwk of candidates) {
      if (await verifySignature(header.alg, jwk, signature, signedData)) {
        valid = true;
        break;
      }
    }
  } else {
    return { ok: false, code: 'invalid_token', message: 'Unsupported sign-in token algorithm.' };
  }

  if (!valid) {
    return { ok: false, code: 'invalid_token', message: 'That sign-in token is not valid.' };
  }

  const nowSeconds = Math.floor(now / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
    return { ok: false, code: 'expired_token', message: 'Your session expired. Sign in again.' };
  }
  if (typeof payload.nbf === 'number' && payload.nbf > nowSeconds + 60) {
    return { ok: false, code: 'invalid_token', message: 'That sign-in token is not active yet.' };
  }

  const audience = env.SUPABASE_JWT_AUDIENCE ?? 'authenticated';
  if (!audienceMatches(payload.aud, audience)) {
    return { ok: false, code: 'invalid_token', message: 'That sign-in token is for another audience.' };
  }
  if (payload.role !== 'authenticated') {
    return { ok: false, code: 'invalid_token', message: 'That sign-in token is not a user session.' };
  }

  const base = env.SUPABASE_URL?.replace(/\/+$/, '');
  const expectedIssuer = env.SUPABASE_JWT_ISSUER ?? (base ? `${base}/auth/v1` : undefined);
  if (expectedIssuer && payload.iss !== expectedIssuer) {
    return { ok: false, code: 'invalid_token', message: 'That sign-in token came from another issuer.' };
  }

  if (!payload.sub || !/^[0-9a-fA-F-]{36}$/.test(payload.sub)) {
    return { ok: false, code: 'invalid_token', message: 'That sign-in token has no user.' };
  }

  return {
    ok: true,
    user: { id: payload.sub.toLowerCase(), role: payload.role, email: payload.email },
  };
}
