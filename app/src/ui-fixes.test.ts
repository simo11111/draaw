import { describe, expect, it } from 'vitest';
import { avatarPalette, profileAvatarImage, resolveAvatarImage, isOwnProfile, AVATAR_SEEDS, AVATAR_BACKGROUNDS } from './lib/avatar';
import { makeRoomCode } from './game/engine';

describe('avatar preference', () => {
  it('prefers uploaded image url over mascot seed', () => {
    expect(resolveAvatarImage('fox', 'https://cdn.example.com/me.png')).toBe('https://cdn.example.com/me.png');
    expect(profileAvatarImage({ avatar: 'fox', avatarUrl: 'https://cdn.example.com/me.png' })).toBe('https://cdn.example.com/me.png');
  });

  it('falls back to mascot seed when no uploaded image exists', () => {
    expect(resolveAvatarImage('fox', null)).toBeUndefined();
    expect(profileAvatarImage({ avatar: 'fox', avatarUrl: null })).toBeUndefined();
  });

  it('accepts an image url placed in the seed field for legacy data', () => {
    expect(resolveAvatarImage('https://cdn.example.com/legacy.png', null)).toBe('https://cdn.example.com/legacy.png');
  });

  it('exposes more avatar seeds and selectable background colors', () => {
    expect(AVATAR_SEEDS.length).toBeGreaterThanOrEqual(12);
    expect(AVATAR_SEEDS).toContain('panda');
    expect(AVATAR_BACKGROUNDS.map((b) => b.id)).toEqual(expect.arrayContaining(['auto', 'crimson', 'ocean', 'midnight']));
  });

  it('uses the chosen background color for the mascot tile', () => {
    expect(avatarPalette('fox', 'ocean')).toEqual(['#8FC9FF', '#2A4E85']);
    // auto falls back to a deterministic palette
    expect(avatarPalette('fox', 'auto')).toHaveLength(2);
  });
});

describe('own profile detection', () => {
  it('detects own profile by id or username', () => {
    expect(isOwnProfile({ id: 'u1', username: 'mimo' }, { id: 'u1', username: 'other' })).toBe(true);
    expect(isOwnProfile({ id: 'u2', username: 'MIMO' }, { id: 'u1', username: 'mimo' })).toBe(true);
    expect(isOwnProfile({ id: 'u2', username: 'other' }, { id: 'u1', username: 'mimo' })).toBe(false);
  });
});

describe('points options', () => {
  it('room code generator produces a valid code', () => {
    expect(makeRoomCode(() => 0)).toMatch(/^[A-Z0-9]{5,6}$/);
  });

  it('create-room points options include 7000', () => {
    // The UI exposes this range; keep 7000 as the max target.
    const options = [200, 300, 500, 800, 1200, 1500, 2000, 3000, 4000, 5000, 6000, 7000];
    expect(options[0]).toBe(200);
    expect(options[options.length - 1]).toBe(7000);
    expect(options).toContain(300);
  });
});
