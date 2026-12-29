/**
 * Verified identity helpers for room joins (MD-03).
 *
 * A profile UUID is a public identifier, never a credential: it is broadcast
 * in room snapshots and returned by profile lookups. The only ways a join may
 * claim a profile identity are a verified Supabase JWT (handled in auth.ts)
 * or the persistent guest token whose SHA-256 hash is registered in
 * `guest_accounts` by the social service. Anything else is an ephemeral
 * guest id that must not look like a profile UUID.
 */

export const PROFILE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const GUEST_TOKEN_RE = /^[a-f0-9]{32,128}$/i;

export interface GuestIdentityEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  let out = '';
  for (const byte of new Uint8Array(digest)) out += byte.toString(16).padStart(2, '0');
  return out;
}

/**
 * Resolves a guest token to its registered profile id, or null when the
 * token is malformed, unknown, or the lookup is unavailable. Never falls
 * back to a client-claimed id.
 */
export async function verifyGuestProfileId(
  env: GuestIdentityEnv,
  guestToken: string,
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  if (!GUEST_TOKEN_RE.test(guestToken)) return null;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const hash = await sha256Hex(guestToken.toLowerCase());
    const base = env.SUPABASE_URL.replace(/\/+$/, '');
    const res = await fetchFn(`${base}/rest/v1/guest_accounts?token_hash=eq.${hash}&select=profile_id&limit=1`, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        accept: 'application/json',
      },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as { profile_id?: string }[];
    const profileId = rows?.[0]?.profile_id;
    return profileId && PROFILE_UUID_RE.test(profileId) ? profileId.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** True when an unauthenticated join is trying to claim a profile identity. */
export function isClaimedProfileId(playerId: string): boolean {
  return PROFILE_UUID_RE.test(playerId) || playerId.startsWith('u_');
}

/**
 * Whether a join may take over an existing seat. Reconnect-token holders and
 * verified owners (JWT or guest token resolving to that seat) may; a bare
 * claim of the same id may not, even while the seat is disconnected.
 */
export function canTakeOverSeat(opts: {
  existing: boolean;
  connected: boolean;
  canReconnect: boolean;
  verifiedOwner: boolean;
}): boolean {
  if (!opts.existing) return true;
  if (opts.canReconnect) return true;
  if (opts.connected) return false;
  return opts.verifiedOwner;
}

/** MD-01: only public, live, occupied rooms belong in the public directory. */
export function shouldRegisterInLobby(opts: {
  isPublic: boolean;
  phase: string;
  connectedPlayers: number;
}): boolean {
  return opts.isPublic && opts.phase !== 'gameEnd' && opts.connectedPlayers > 0;
}
