import { describe, expect, it } from 'vitest';
import { floodFillRegion } from './fill';

function raster(width: number, height: number, paint: (x: number, y: number) => [number, number, number, number]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4;
      const [r, g, b, a] = paint(x, y);
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = a;
    }
  }
  return data;
}

function count(region: Uint8Array | null): number {
  if (!region) return 0;
  let total = 0;
  for (const value of region) total += value;
  return total;
}

const WHITE: [number, number, number, number] = [255, 255, 255, 255];
const BLACK: [number, number, number, number] = [0, 0, 0, 255];

describe('fixed-raster flood fill', () => {
  it('fills only the area enclosed by strokes', () => {
    const width = 20;
    const height = 20;
    const data = raster(width, height, (x, y) =>
      (x === 5 || x === 15 || y === 5 || y === 15) && x >= 5 && x <= 15 && y >= 5 && y <= 15 ? BLACK : WHITE,
    );
    const region = floodFillRegion(data, width, height, 10, 10, 48);
    expect(region).not.toBeNull();
    // Interior of a 11x11 outline is 9x9.
    expect(count(region)).toBe(81);
    expect(region?.[2 * width + 2]).toBe(0);
    expect(region?.[10 * width + 10]).toBe(1);
  });

  it('uses tolerance for anti-aliased edges', () => {
    const width = 20;
    const height = 5;
    const data = raster(width, height, (x) => (x === 10 ? [210, 210, 210, 255] : WHITE));
    // The grey edge is too far from white at tolerance 48, so it stops the fill.
    expect(count(floodFillRegion(data, width, height, 2, 2, 48))).toBe(10 * 5);
    // A generous tolerance treats it as part of the background.
    expect(count(floodFillRegion(data, width, height, 2, 2, 100))).toBe(20 * 5);
  });

  it('is deterministic for the same input', () => {
    const width = 16;
    const height = 16;
    const data = raster(width, height, (x, y) => (x === 8 ? BLACK : y === 3 ? [120, 120, 120, 255] : WHITE));
    const first = floodFillRegion(data, width, height, 1, 1, 48);
    const second = floodFillRegion(data, width, height, 1, 1, 48);
    expect(first).not.toBeNull();
    expect(Array.from(first as Uint8Array)).toEqual(Array.from(second as Uint8Array));
  });

  it('returns null for a seed outside the image or an empty region', () => {
    const data = raster(8, 8, () => WHITE);
    expect(floodFillRegion(data, 8, 8, -1, 4, 48)).toBeNull();
    expect(floodFillRegion(data, 8, 8, 8, 4, 48)).toBeNull();
    expect(floodFillRegion(new Uint8ClampedArray(0), 8, 8, 1, 1, 48)).toBeNull();
  });
});
