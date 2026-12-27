import { describe, expect, it } from 'vitest';
import { dedupeFriends, mergeCloudProfile, mergeCloudSettings, type Friend, type PlayerProfile, type UserSettings } from './store';
import type { CloudProfile, CloudSettings } from './lib/supabase';

const localProfile: PlayerProfile = {
  id: 'local_guest',
  username: 'guest',
  displayName: 'Guest',
  avatar: 'fox',
  avatarFrame: 'none',
  background: 'crimson-halo',
  bio: '',
  country: 'MA',
  joinedAt: '2026-01-01',
  level: 1,
  xp: 0,
  points: 0,
  matches: 0,
  wins: 0,
  bestScore: 0,
  streak: 0,
  bestStreak: 0,
  favoriteCategories: ['animals'],
  achievements: [],
  privacy: 'public',
  role: 'player',
};

const cloudProfile: CloudProfile = {
  id: 'u_cloud_1',
  username: 'amine',
  display_name: 'Amine',
  avatar_url: null,
  avatar_seed: 'owl',
  avatar_frame: 'gold',
  country: 'FR',
  bio: 'Draws with two hands.',
  privacy: 'friends',
  role: 'admin',
  status: 'active',
  xp: 1200,
  level: 3,
  points: 400,
  created_at: '2025-05-02T10:00:00Z',
  player_statistics: { matches: 4, wins: 2, total_points: 400, best_score: 200, current_streak: 2, best_streak: 3 },
  player_achievements: [{ achievement_id: 'first-win' }],
};

describe('cloud profile mapping', () => {
  it('takes authoritative identity and stats from the database', () => {
    const merged = mergeCloudProfile(localProfile, cloudProfile);
    expect(merged.id).toBe('u_cloud_1');
    expect(merged.username).toBe('amine');
    expect(merged.displayName).toBe('Amine');
    expect(merged.avatar).toBe('owl');
    expect(merged.avatarFrame).toBe('gold');
    expect(merged.country).toBe('FR');
    expect(merged.level).toBe(3);
    expect(merged.xp).toBe(1200);
    expect(merged.points).toBe(400);
    expect(merged.matches).toBe(4);
    expect(merged.wins).toBe(2);
    expect(merged.streak).toBe(2);
    expect(merged.bestStreak).toBe(3);
    expect(merged.privacy).toBe('friends');
    expect(merged.role).toBe('admin');
    expect(merged.achievements).toEqual(['first-win']);
    expect(merged.joinedAt).toBe('2025-05-02');
  });

  it('keeps local cosmetic choices the database does not own', () => {
    const merged = mergeCloudProfile(localProfile, cloudProfile);
    expect(merged.background).toBe(localProfile.background);
    expect(merged.favoriteCategories).toEqual(['animals']);
  });

  it('falls back to the local value for an unknown frame', () => {
    const merged = mergeCloudProfile(localProfile, { ...cloudProfile, avatar_frame: 'platinum' });
    expect(merged.avatarFrame).toBe('none');
  });
});

describe('friend list dedupe', () => {
  const base: Friend = { id: 'cloud-1', userId: 'u1', username: 'amine', displayName: 'Amine', avatar: 'owl', level: 3, online: false, status: 'Online', country: 'FR' };
  const optimistic: Friend = { id: 'f_req1', username: 'amine', displayName: 'Amine', avatar: 'blob', level: 1, online: true, status: 'Just added', country: '—' };

  it('keeps one card per person and merges the online state', () => {
    const result = dedupeFriends([optimistic, base]);
    expect(result).toHaveLength(1);
    expect(result[0].userId).toBe('u1');
    expect(result[0].id).toBe('cloud-1');
    expect(result[0].online).toBe(true);
    expect(result[0].level).toBe(3);
    expect(result[0].status).toBe('Online');
  });

  it('leaves genuinely different friends alone', () => {
    const other: Friend = { ...base, id: 'cloud-2', userId: 'u2', username: 'sara', displayName: 'Sara' };
    expect(dedupeFriends([base, other])).toHaveLength(2);
  });
});

describe('cloud settings mapping', () => {
  const localSettings: UserSettings = {
    language: 'en',
    sound: true,
    volume: 80,
    soundVolumes: { game: 0.8, social: 0.6, tools: 0.5, ambient: 0.35 },
    music: true,
    notifications: true,
    reducedMotion: false,
    highContrast: false,
    theme: 'crimson',
  };
  const cloudSettings: CloudSettings = {
    language: 'ar',
    sound: false,
    music: false,
    notifications: false,
    reduced_motion: true,
    high_contrast: true,
    theme: 'rose',
  };

  it('restores every saved preference, including Arabic RTL', () => {
    expect(mergeCloudSettings(localSettings, cloudSettings)).toEqual({
      language: 'ar',
      sound: false,
      volume: 80,
      soundVolumes: { game: 0.8, social: 0.6, tools: 0.5, ambient: 0.35 },
      music: false,
      notifications: false,
      reducedMotion: true,
      highContrast: true,
      theme: 'rose',
    });
  });
});
