import { describe, expect, it } from 'vitest';
import { SESSION_EXPIRED_MESSAGE, sessionIsExpired, shouldEndSession } from './session';

describe('session expiry', () => {
  const now = 1_800_000_000_000;

  it('treats a session expiring within the safety window as expired', () => {
    expect(sessionIsExpired({ expires_at: now / 1000 + 10 }, now)).toBe(true);
    expect(sessionIsExpired({ expires_at: now / 1000 - 1 }, now)).toBe(true);
  });

  it('keeps a healthy session', () => {
    expect(sessionIsExpired({ expires_at: now / 1000 + 3600 }, now)).toBe(false);
    expect(sessionIsExpired(null, now)).toBe(false);
    expect(sessionIsExpired({}, now)).toBe(false);
  });

  it('asks for a clean sign-out with a clear message when refresh fails', () => {
    expect(shouldEndSession({ session: null, refreshFailed: true, wasSignedIn: true })).toEqual({
      end: true,
      notice: SESSION_EXPIRED_MESSAGE,
    });
    expect(shouldEndSession({ session: null, refreshFailed: false, wasSignedIn: true }).end).toBe(true);
    expect(shouldEndSession({ session: { expires_at: now / 1000 + 3600 }, refreshFailed: false, wasSignedIn: true })).toEqual({
      end: false,
      notice: null,
    });
    expect(shouldEndSession({ session: null, refreshFailed: false, wasSignedIn: false }).end).toBe(false);
  });
});
