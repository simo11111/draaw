import { afterEach, describe, expect, it, vi } from 'vitest';
import { effectivePresence, PRESENCE_STALE_MS, type SocialState } from './social';
import { normalizeUsername, usernameProblem } from './avatar';
import { refreshFriendPresence, socialErrorText, stateToStore, withoutSelf, type Friend } from '../store';

const now = Date.parse('2026-12-25T12:00:00.000Z');
const ago = (ms: number) => new Date(now - ms).toISOString();

describe('username validation', () => {
  it('accepts 3-16 lowercase letters, numbers and underscores', () => {
    expect(normalizeUsername('  Alice_99 ')).toBe('alice_99');
    expect(usernameProblem('abc')).toBeNull();
    expect(usernameProblem('a'.repeat(16))).toBeNull();
    expect(usernameProblem('a'.repeat(17))).toBe('long');
    expect(usernameProblem('ab')).toBe('short');
    expect(usernameProblem('bad name!')).toBe('chars');
    expect(usernameProblem('   ')).toBe('empty');
  });
});

describe('presence freshness', () => {
  it('shows fresh heartbeats as online or in_room', () => {
    expect(effectivePresence('online', ago(10_000), now)).toBe('online');
    expect(effectivePresence('in_room', ago(20_000), now)).toBe('in_room');
  });

  it('treats stale heartbeats as offline after the stale window', () => {
    expect(effectivePresence('online', ago(PRESENCE_STALE_MS), now)).toBe('online');
    expect(effectivePresence('online', ago(PRESENCE_STALE_MS + 1), now)).toBe('offline');
    expect(effectivePresence('in_room', ago(120_000), now)).toBe('offline');
    expect(effectivePresence('offline', ago(1_000), now)).toBe('offline');
    expect(effectivePresence(null, ago(1_000), now)).toBe('offline');
    expect(effectivePresence('online', null, now)).toBe('offline');
  });

  it('locally expires friends whose last heartbeat went stale', () => {
    const friends: Friend[] = [
      {
        id: 'f1',
        userId: 'u1',
        username: 'alice',
        displayName: 'Alice',
        avatar: 'owl',
        level: 2,
        online: true,
        presence: 'online',
        lastSeenAt: ago(PRESENCE_STALE_MS + 5_000),
        status: 'online',
        country: 'FR',
      },
      {
        id: 'f2',
        userId: 'u2',
        username: 'bob',
        displayName: 'Bob',
        avatar: 'cat',
        level: 1,
        online: true,
        presence: 'in_room',
        lastSeenAt: ago(5_000),
        status: 'in_room',
        country: 'MA',
      },
    ];
    const refreshed = refreshFriendPresence(friends, now);
    expect(refreshed).not.toBe(friends);
    expect(refreshed[0].online).toBe(false);
    expect(refreshed[0].presence).toBe('offline');
    expect(refreshed[1].online).toBe(true);
    expect(refreshed[1].presence).toBe('in_room');
    // Nothing changed on a second pass: same reference, no re-render.
    expect(refreshFriendPresence(refreshed, now)).toBe(refreshed);
  });
});

describe('social snapshot mapping', () => {
  const state: SocialState = {
    friends: [
      {
        id: 'u1',
        username: 'alice',
        displayName: 'Alice',
        avatar: 'owl',
        avatarColor: 'ocean',
        level: 4,
        country: 'FR',
        presence: 'in_room',
        roomCode: 'ABCDE',
        lastSeenAt: ago(3_000),
      },
      {
        id: 'me-id',
        username: 'me',
        displayName: 'Me',
        avatar: 'fox',
        avatarColor: null,
        level: 1,
        country: null,
        presence: 'online',
        lastSeenAt: ago(1_000),
      },
      {
        id: 'u3',
        username: 'stale',
        displayName: 'Stale',
        avatar: 'cat',
        avatarColor: null,
        level: 1,
        country: null,
        presence: 'online',
        lastSeenAt: ago(PRESENCE_STALE_MS + 10_000),
      },
    ],
    incoming: [
      {
        id: 'r1',
        createdAt: ago(60_000),
        profile: { id: 'u4', username: 'carol', displayName: 'Carol', avatar: 'frog', avatarColor: null, level: 2, country: 'MA' },
      },
      {
        id: 'r-self',
        createdAt: ago(60_000),
        profile: { id: 'me-id', username: 'me', displayName: 'Me', avatar: 'fox', avatarColor: null, level: 1, country: null },
      },
    ],
    outgoing: [
      {
        id: 'r2',
        createdAt: ago(30_000),
        profile: { id: 'u5', username: 'dave', displayName: 'Dave', avatar: 'robot', avatarColor: 'emerald', level: 3, country: 'US' },
      },
    ],
    invites: [
      {
        id: 'i1',
        sender: { id: 'u1', username: 'alice', displayName: 'Alice', avatar: 'owl', avatarColor: 'ocean', level: 4, country: 'FR' },
        roomCode: 'ABCDE',
        roomName: 'Friday night',
        createdAt: ago(10_000),
        expiresAt: new Date(now + 500_000).toISOString(),
      },
      {
        id: 'i-self',
        sender: { id: 'me-id', username: 'me', displayName: 'Me', avatar: 'fox', avatarColor: null, level: 1, country: null },
        roomCode: 'ZZZZZ',
        roomName: 'Self invite',
        createdAt: ago(10_000),
        expiresAt: new Date(now + 500_000).toISOString(),
      },
    ],
    blocked: [
      { id: 'u6', username: 'eve', displayName: 'Eve', avatar: 'ghost', avatarColor: null, level: 1, country: null },
      { id: 'me-id', username: 'me', displayName: 'Me', avatar: 'fox', avatarColor: null, level: 1, country: null },
    ],
    missingTables: [],
  };

  it('maps real friends, requests, invites and blocks, never including self', () => {
    const mapped = stateToStore(state, { id: 'me-id', username: 'me' }, now);
    expect(mapped.friends.map((f) => f.username)).toEqual(['alice', 'stale']);
    const alice = mapped.friends[0];
    expect(alice).toMatchObject({
      userId: 'u1',
      presence: 'in_room',
      roomCode: 'ABCDE',
      online: true,
      avatarColor: 'ocean',
      level: 4,
      country: 'FR',
    });
    expect(mapped.friends[1]).toMatchObject({ username: 'stale', presence: 'offline', online: false });
    expect(mapped.requests.map((r) => [r.id, r.direction, r.username])).toEqual([
      ['r1', 'in', 'carol'],
      ['r2', 'out', 'dave'],
    ]);
    expect(mapped.requests[0]).toMatchObject({ cloudId: 'r1', userId: 'u4', avatar: 'frog' });
    expect(mapped.roomInvites.map((i) => i.id)).toEqual(['i1']);
    expect(mapped.roomInvites[0]).toMatchObject({ senderId: 'u1', senderAvatarColor: 'ocean', roomCode: 'ABCDE' });
    expect(mapped.blocked.map((b) => b.userId)).toEqual(['u6']);
  });

  it('drops the player from any list even when the server sent the row', () => {
    const me = { id: 'me-id', username: 'ME' };
    expect(
      withoutSelf(
        [
          { id: 'u1', username: 'alice' },
          { id: 'me-id', username: 'other' },
          { id: 'u2', username: 'Me' },
        ],
        me,
      ),
    ).toEqual([{ id: 'u1', username: 'alice' }]);
  });
});

describe('social error messages', () => {
  it('explains pending migrations and localized errors', () => {
    expect(socialErrorText({ code: 'migration_pending', message: '' }, 'en')).toMatch(/0009/);
    expect(socialErrorText({ code: 'migration_pending', message: '' }, 'fr')).toMatch(/0009/);
    expect(socialErrorText({ code: 'username_taken', message: '' }, 'ar')).toContain('مستخدم');
    expect(socialErrorText({ code: 'not_friends', message: '' }, 'fr')).toMatch(/amis/);
    expect(socialErrorText({ code: 'network', message: '' }, 'en')).toMatch(/connection/i);
    expect(socialErrorText({ code: 'mystery', message: 'Boom' }, 'en')).toBe('Boom');
  });
});

describe('guest token registration client', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('creates a persistent 64-hex token only once', async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });
    const social = await import('./social');
    const first = social.ensureGuestToken();
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(social.ensureGuestToken()).toBe(first);
    expect(social.readGuestToken()).toBe(first);
  });
});
