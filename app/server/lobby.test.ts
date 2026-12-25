import { describe, expect, it } from 'vitest';
import { liveRooms, sanitizeSummary, ROOM_STALE_MS, type RoomSummary } from './lobby';

describe('lobby directory', () => {
  it('accepts a valid room summary and clamps its values', () => {
    const room = sanitizeSummary({
      code: 'ab12',
      name: '  Test room  ',
      host: 'host',
      hostAvatar: 'owl',
      language: 'fr',
      players: 999,
      maxPlayers: 999,
      pointsGoal: 99999,
      roundSeconds: 1,
      tags: ['food', 42, 'animals'],
      hasPassword: true,
      password: 'must-not-leak',
    });
    expect(room).toMatchObject({
      code: 'AB12',
      name: 'Test room',
      language: 'fr',
      players: 100,
      maxPlayers: 100,
      pointsGoal: 7000,
      roundSeconds: 10,
      tags: ['food', 'animals'],
      hasPassword: true,
    });
    expect(room && 'password' in room).toBe(false);
  });

  it('rejects malformed room codes and unknown shapes', () => {
    expect(sanitizeSummary({ code: 'x' })).toBeNull();
    expect(sanitizeSummary(null)).toBeNull();
    expect(sanitizeSummary('AB12')).toBeNull();
  });

  it('lists only fresh rooms, busiest first', () => {
    const now = Date.now();
    const base: RoomSummary = {
      code: 'AAAA', name: 'A', host: 'h', hostAvatar: 'fox', language: 'en',
      players: 2, maxPlayers: 20, pointsGoal: 300, roundSeconds: 80, tags: [],
      hasPassword: false, phase: 'lobby', updatedAt: now,
    };
    const rooms = {
      AAAA: { ...base, players: 2 },
      BBBB: { ...base, code: 'BBBB', players: 9 },
      OLD1: { ...base, code: 'OLD1', players: 20, updatedAt: now - ROOM_STALE_MS - 1 },
    };
    expect(liveRooms(rooms, now).map((room) => room.code)).toEqual(['BBBB', 'AAAA']);
  });
});
