import { describe, expect, it, vi } from 'vitest';
import {
  canTakeOverSeat,
  isClaimedProfileId,
  sha256Hex,
  shouldRegisterInLobby,
  verifyGuestProfileId,
} from './identity';

const PROFILE_ID = '123e4567-e89b-12d3-a456-426614174000';
const GUEST_TOKEN = 'a'.repeat(64);
const ENV = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-service-key' };

describe('MD-01 private rooms stay out of the public lobby', () => {
  it('registers only public, live, occupied rooms', () => {
    expect(shouldRegisterInLobby({ isPublic: true, phase: 'lobby', connectedPlayers: 2 })).toBe(true);
    expect(shouldRegisterInLobby({ isPublic: true, phase: 'drawing', connectedPlayers: 3 })).toBe(true);
    expect(shouldRegisterInLobby({ isPublic: false, phase: 'lobby', connectedPlayers: 2 })).toBe(false);
    expect(shouldRegisterInLobby({ isPublic: false, phase: 'drawing', connectedPlayers: 3 })).toBe(false);
    expect(shouldRegisterInLobby({ isPublic: true, phase: 'gameEnd', connectedPlayers: 2 })).toBe(false);
    expect(shouldRegisterInLobby({ isPublic: true, phase: 'lobby', connectedPlayers: 0 })).toBe(false);
  });
});

describe('MD-03 guest identity cannot claim a profile', () => {
  it('treats profile UUIDs and signed-in ids as claimed identities', () => {
    expect(isClaimedProfileId(PROFILE_ID)).toBe(true);
    expect(isClaimedProfileId(`u_${PROFILE_ID}`)).toBe(true);
    expect(isClaimedProfileId('guest_abc123')).toBe(false);
    expect(isClaimedProfileId('player_A')).toBe(false);
  });

  it('resolves a guest token to its registered profile by hash, never by claimed id', async () => {
    const fetchFn = vi.fn(async (url: string) => {
      expect(url).toContain(`token_hash=eq.${await sha256Hex(GUEST_TOKEN)}`);
      expect(url).not.toContain(GUEST_TOKEN);
      return new Response(JSON.stringify([{ profile_id: PROFILE_ID }]), { status: 200 });
    });
    await expect(verifyGuestProfileId(ENV, GUEST_TOKEN, fetchFn as typeof fetch)).resolves.toBe(PROFILE_ID);
    expect(fetchFn).toHaveBeenCalledOnce();
  });

  it('rejects unknown, malformed and unconfigured guest credentials', async () => {
    const empty = vi.fn(async () => new Response('[]', { status: 200 }));
    await expect(verifyGuestProfileId(ENV, GUEST_TOKEN, empty as typeof fetch)).resolves.toBeNull();

    const never = vi.fn(async () => new Response('[]', { status: 200 }));
    await expect(verifyGuestProfileId(ENV, 'not-a-token', never as typeof fetch)).resolves.toBeNull();
    expect(never).not.toHaveBeenCalled();

    await expect(verifyGuestProfileId({}, GUEST_TOKEN, empty as typeof fetch)).resolves.toBeNull();
  });

  it('only reconnect-token holders and verified owners may take over a seat', () => {
    const base = { existing: true, connected: false, canReconnect: false, verifiedOwner: false };
    // Bare claim of a disconnected seat: the old impersonation path.
    expect(canTakeOverSeat(base)).toBe(false);
    expect(canTakeOverSeat({ ...base, canReconnect: true })).toBe(true);
    expect(canTakeOverSeat({ ...base, verifiedOwner: true })).toBe(true);
    // A live seat still cannot be stolen, even by a verified owner claim
    // without the reconnect token (second-tab protection).
    expect(canTakeOverSeat({ ...base, connected: true, verifiedOwner: true })).toBe(false);
    expect(canTakeOverSeat({ ...base, existing: false })).toBe(true);
  });
});
