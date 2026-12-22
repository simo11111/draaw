/** Session-expiry helpers. Kept pure so the rules can be unit tested. */

export const SESSION_EXPIRED_MESSAGE = 'Your session expired, please sign in again.';

export interface SessionLike {
  expires_at?: number | null;
  access_token?: string | null;
}

/**
 * True when the stored session is expired, or expires within `skewMs`.
 * `expires_at` is in seconds (the Supabase format).
 */
export function sessionIsExpired(
  session: SessionLike | null | undefined,
  now = Date.now(),
  skewMs = 30_000,
): boolean {
  if (!session) return false;
  const expiresAt = typeof session.expires_at === 'number' ? session.expires_at * 1000 : 0;
  if (!expiresAt) return false;
  return expiresAt <= now + skewMs;
}

/** A saved session that cannot be refreshed is useless: sign out instead of a half-logged-in UI. */
export function shouldEndSession(input: {
  session: SessionLike | null;
  refreshFailed: boolean;
  wasSignedIn: boolean;
}): { end: boolean; notice: string | null } {
  if (input.refreshFailed) return { end: true, notice: SESSION_EXPIRED_MESSAGE };
  if (input.wasSignedIn && !input.session) return { end: true, notice: SESSION_EXPIRED_MESSAGE };
  return { end: false, notice: null };
}
