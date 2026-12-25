import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND_VOLUMES, MUSIC_START_SECONDS, SOUND_GROUP, parseMusicSource, volumeForSound } from './audio';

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
  it('reads the start offset from a YouTube link', () => {
    expect(parseMusicSource('https://www.youtube.com/watch?v=34Na4j8AVgA&t=60s')).toEqual({
      kind: 'youtube',
      videoId: '34Na4j8AVgA',
      startSeconds: 60,
    });
    expect(parseMusicSource('https://www.youtube.com/watch?v=34Na4j8AVgA&list=RD34Na4j8AVgA&start_radio=1')).toEqual({
      kind: 'youtube',
      videoId: '34Na4j8AVgA',
      startSeconds: MUSIC_START_SECONDS,
    });
  });

  it('recognizes short, embed and plain file sources', () => {
    expect(parseMusicSource('https://youtu.be/dQw4w9WgXcQ?t=42')?.kind).toBe('youtube');
    expect(parseMusicSource('https://www.youtube.com/embed/dQw4w9WgXcQ?start=7')).toEqual({
      kind: 'youtube',
      videoId: 'dQw4w9WgXcQ',
      startSeconds: 7,
    });
    expect(parseMusicSource('https://cdn.example.com/track.mp3')).toEqual({
      kind: 'file',
      src: 'https://cdn.example.com/track.mp3',
    });
    expect(parseMusicSource('')).toBeNull();
    expect(parseMusicSource(null)).toBeNull();
  });
});
