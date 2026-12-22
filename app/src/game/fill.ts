/**
 * The fixed logical drawing raster shared by every client.
 *
 * Fills are computed on this grid - never on the on-screen canvas - so the
 * same seed and the same strokes produce the same region on any screen size
 * or device pixel ratio.
 */
export const FILL_RASTER_WIDTH = 1024;
export const FILL_RASTER_HEIGHT = 768;

/**
 * Scanline flood fill over RGBA pixel data.
 *
 * Returns a one-byte-per-pixel mask (1 = inside the region) or null when the
 * seed is outside the image. Colour tolerance absorbs anti-aliased stroke
 * edges. Every pixel is visited at most once, so the work is bounded by the
 * raster size and can never loop forever.
 */
export function floodFillRegion(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  seedX: number,
  seedY: number,
  tolerance = 48,
): Uint8Array | null {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) return null;
  const x0 = Math.round(seedX);
  const y0 = Math.round(seedY);
  if (x0 < 0 || x0 >= width || y0 < 0 || y0 >= height) return null;

  const seed = y0 * width + x0;
  const seedOffset = seed * 4;
  const targetR = data[seedOffset];
  const targetG = data[seedOffset + 1];
  const targetB = data[seedOffset + 2];
  const toleranceSq = tolerance * tolerance;

  const matches = (index: number): boolean => {
    const offset = index * 4;
    const dr = data[offset] - targetR;
    const dg = data[offset + 1] - targetG;
    const db = data[offset + 2] - targetB;
    return dr * dr + dg * dg + db * db <= toleranceSq;
  };

  const visited = new Uint8Array(width * height);
  const region = new Uint8Array(width * height);
  const stack: number[] = [x0, y0];
  const maxPixels = width * height;
  let painted = 0;

  while (stack.length && painted < maxPixels) {
    const y = stack.pop() as number;
    const x = stack.pop() as number;
    const row = y * width;
    if (visited[row + x] || !matches(row + x)) continue;

    let left = x;
    while (left > 0 && !visited[row + left - 1] && matches(row + left - 1)) left--;
    let right = x;
    while (right < width - 1 && !visited[row + right + 1] && matches(row + right + 1)) right++;

    for (let xi = left; xi <= right; xi++) {
      visited[row + xi] = 1;
      region[row + xi] = 1;
      painted++;
    }

    for (const ny of [y - 1, y + 1]) {
      if (ny < 0 || ny >= height) continue;
      const nrow = ny * width;
      let inRun = false;
      for (let xi = left; xi <= right; xi++) {
        const ok = !visited[nrow + xi] && matches(nrow + xi);
        if (ok && !inRun) {
          stack.push(xi, ny);
          inRun = true;
        } else if (!ok) {
          inRun = false;
        }
      }
    }
  }

  return painted ? region : null;
}
