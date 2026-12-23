/**
 * Text helpers shared by the browser and the room servers.
 *
 * Player names, chat lines, guesses and reactions arrive from the network.
 * They must stay valid Unicode and must never be cut in the middle of an
 * emoji or a letter: a UTF-16 `slice` can split a surrogate pair, which turns
 * one emoji into two broken halves ("�") and shifts regional-indicator pairs
 * so flags render as nonsense Latin letters. Bidi control characters are also
 * removed so a name cannot visually reorder the rest of a chat line.
 */

/** Replaces unpaired surrogates with U+FFFD (String.prototype.toWellFormed). */
export function toWellFormed(value: string): string {
  const native = (value as string & { toWellFormed?: () => string }).toWellFormed;
  if (typeof native === 'function') return native.call(value);
  return value.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    '\uFFFD',
  );
}

/**
 * Explicit bidi embeddings/overrides/isolates and the left/right marks. They
 * are invisible but can flip the visual order of an entire message, which is
 * how a chat line ends up looking garbled. ZWJ/ZWNJ are kept: emoji and Arabic
 * shaping need them.
 */
const BIDI_CONTROLS = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
/** C0/C1 controls except tab and newline. */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;

/**
 * Makes an untrusted string safe to display and store:
 * valid Unicode, no bidi overrides, no control characters, and cut at a
 * grapheme boundary within `max` UTF-16 code units.
 */
export function cleanText(value: unknown, max = Number.POSITIVE_INFINITY): string {
  let text = toWellFormed(String(value ?? '')).replace(BIDI_CONTROLS, '').replace(CONTROL_CHARS, '');
  if (Number.isFinite(max) && text.length > max) text = truncateGraphemes(text, max);
  return text;
}

interface SegmenterLike {
  segment(input: string): Iterable<{ segment: string }>;
}

/**
 * Cuts `value` to at most `max` UTF-16 code units without splitting a
 * user-perceived character (an emoji with modifiers, a family emoji, a letter
 * with combining marks, an Arabic ligature). Falls back to code points when
 * Intl.Segmenter is unavailable.
 */
export function truncateGraphemes(value: string, max: number): string {
  if (max <= 0) return '';
  if (value.length <= max) return value;
  const Segmenter = (Intl as unknown as { Segmenter?: new (locale?: string, options?: { granularity: string }) => SegmenterLike }).Segmenter;
  if (Segmenter) {
    const segmenter = new Segmenter(undefined, { granularity: 'grapheme' });
    let out = '';
    for (const { segment } of segmenter.segment(value)) {
      if (out.length + segment.length > max) break;
      out += segment;
    }
    return out;
  }
  let out = '';
  for (const char of Array.from(value)) {
    if (out.length + char.length > max) break;
    out += char;
  }
  return out;
}
