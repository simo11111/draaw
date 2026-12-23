import { describe, expect, it } from 'vitest';
import { cleanText, toWellFormed, truncateGraphemes } from './text';

describe('text safety', () => {
  it('replaces unpaired surrogates instead of showing broken halves', () => {
    const halfEmoji = `Alex ${'\uD83D'}`;
    expect(toWellFormed(halfEmoji)).toBe('Alex \uFFFD');
    expect(cleanText(halfEmoji)).toBe('Alex \uFFFD');
  });

  it('never cuts through an emoji', () => {
    // The family emoji is 11 UTF-16 units: a plain slice(0, 5) would break it.
    expect(truncateGraphemes('Nova👨‍👩‍👧‍👦', 5)).toBe('Nova');
    expect(truncateGraphemes('ab😂cd', 4)).toBe('ab😂');
    expect(truncateGraphemes('abc', 10)).toBe('abc');
  });

  it('strips bidi overrides and controls so a name cannot reorder a chat line', () => {
    expect(cleanText('Alex\u202Eevil\u202C')).toBe('Alexevil');
    expect(cleanText('\u0007hello\u0000')).toBe('hello');
  });

  it('keeps Arabic letters, diacritics and emoji intact', () => {
    expect(cleanText('مرحبا')).toBe('مرحبا');
    expect(cleanText('قِطَّة')).toBe('قِطَّة');
    expect(cleanText('😂❤️')).toBe('😂❤️');
  });
});
