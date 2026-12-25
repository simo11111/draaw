import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND_VOLUMES, MUSIC_SOURCE, SOUND_GROUP, getMusicStatus, parseMusicSource, volumeForSound } from './audio';

describe('sound group volumes', () => {
  it('assigns every effect to one of the three groups', () => {
    expect(SOUND_GROUP.correct).toBe('game');
    expect(SOUND_GROUP.invite).toBe('social');
    expect(SOUND_GROUP.fill).toBe('tools');
  });

  it('reads the volume of the effect group', () => {
    expect(volumeForSound('correct', { game: 0.5, social: 0.1, tools: 0.2, ambient: 0.3 })).toBe(0.5);
    expect(volumeForSound('invite', { game: 0.5, social: 0.1, tools: 0.2, ambient: 0.3 })).toBe(0.1);
  });

  it('clamps bad values so a group can be muted but never amplified', () => {
    expect(volumeForSound('undo', { ...DEFAULT_SOUND_VOLUMES, tools: 0 })).toBe(0);
    expect(volumeForSound('undo', { ...DEFAULT_SOUND_VOLUMES, tools: 4 })).toBe(1);
    expect(volumeForSound('undo', { ...DEFAULT_SOUND_VOLUMES, tools: Number.NaN })).toBe(0);
  });
});

describe('music source parsing', () => {
  it('always resolves the background track as a plain audio file', () => {
    expect(MUSIC_SOURCE).toBe('file');
    expect(parseMusicSource('/audio/theme.mp3')).toEqual({ kind: 'file', src: '/audio/theme.mp3' });
    expect(parseMusicSource('https://cdn.example.com/track.mp3')).toEqual({
      kind: 'file',
      src: 'https://cdn.example.com/track.mp3',
    });
  });

  it('never treats a video page link as a playable source kind', () => {
    const source = parseMusicSource('https://www.youtube.com/watch?v=34Na4j8AVgA&t=60s');
    // Even a pasted video URL is only ever handled as a file URL (which then
    // fails loudly instead of embedding an iframe player); no iframe path exists.
    expect(source?.kind).toBe('file');
  });

  it('ignores empty values and reports a clean initial status', () => {
    expect(parseMusicSource('')).toBeNull();
    expect(parseMusicSource('   ')).toBeNull();
    expect(parseMusicSource(null)).toBeNull();
    expect(getMusicStatus()).toEqual({ source: 'none', playing: false, failed: false });
  });
});
