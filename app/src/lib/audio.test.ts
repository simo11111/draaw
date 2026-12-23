import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND_VOLUMES, SOUND_GROUP, volumeForSound } from './audio';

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
