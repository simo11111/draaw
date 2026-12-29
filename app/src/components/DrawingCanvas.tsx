import { useCallback, useEffect, useRef, useState } from 'react';
import type { Stroke } from '../game/types';
import { FILL_RASTER_HEIGHT, FILL_RASTER_WIDTH, floodFillRegion } from '../game/fill';
import { Icon } from './ui';

export interface StrokeStart {
  id: string;
  tool: 'pen' | 'eraser' | 'fill';
  color: string;
  width: number;
  point: [number, number];
}

interface DrawingCanvasProps {
  strokes: Stroke[];
  canDraw: boolean;
  tool: 'pen' | 'eraser' | 'fill';
  color: string;
  width: number;
  onBegin: (stroke: StrokeStart) => void;
  onPoints: (strokeId: string, points: number[]) => void;
  onEnd: (strokeId: string) => void;
  className?: string;
}

interface DrawCache {
  strokes: Stroke[];
  lastLength: number;
  width: number;
  height: number;
}

/**
 * Every client renders fills on the same logical raster (see game/fill.ts),
 * whatever its screen size or device pixel ratio. The canvas bitmap stays
 * crisp at display resolution, but the flood fill is computed once on the
 * fixed grid, so a bucket click produces the same region on a phone, a tablet
 * and a desktop.
 */
const RASTER_W = FILL_RASTER_WIDTH;
const RASTER_H = FILL_RASTER_HEIGHT;
/** Colour distance that still counts as the same region (anti-aliased edges). */
const FILL_TOLERANCE = 48;
// Each mask is 1024x768x4 = 3 MB; cap the cache at ~48 MB (MD-27).
const FILL_CACHE_LIMIT = 16;

function makeStrokeId(): string {
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
}

/**
 * `eraserMode` decides how an eraser stroke is painted:
 * - `erase` (the visible canvas): destination-out, so only the pixels under
 *   this stroke's own path are removed - never the whole canvas, and the
 *   stroke list itself (other players' strokes included) stays untouched.
 * - `paper` (the hidden raster used to compute fills): paint the paper white,
 *   which is what an eraser reveals.
 */
function drawSegment(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  fromIndex: number,
  scale: number,
  width: number,
  height: number,
  eraserMode: 'erase' | 'paper' = 'erase',
) {
  const pts = stroke.points;
  const count = Math.floor(pts.length / 2);
  if (count < 1) return;
  const erasing = stroke.tool === 'eraser' && eraserMode === 'erase';
  const paint = stroke.tool === 'eraser' ? (eraserMode === 'paper' ? '#ffffff' : '#000000') : stroke.color;
  if (erasing) ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = paint;
  ctx.fillStyle = paint;
  ctx.lineWidth = Math.max(0.7, stroke.width * scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const start = Math.max(0, Math.min(count - 1, fromIndex));
  if (start === 0 && count === 1) {
    ctx.beginPath();
    ctx.arc(pts[0] * width, pts[1] * height, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    if (erasing) ctx.globalCompositeOperation = 'source-over';
    return;
  }
  ctx.beginPath();
  if (start > 0) {
    // Continue from the point just before the tail: starting from point 0
    // drew a long straight line from the stroke's origin to the tail every
    // time a few new points arrived.
    ctx.moveTo(pts[(start - 1) * 2] * width, pts[(start - 1) * 2 + 1] * height);
  } else {
    ctx.moveTo(pts[0] * width, pts[1] * height);
  }
  for (let i = Math.max(1, start); i < count; i++) {
    const x = pts[i * 2] * width;
    const y = pts[i * 2 + 1] * height;
    const px = pts[(i - 1) * 2] * width;
    const py = pts[(i - 1) * 2 + 1] * height;
    const mx = (px + x) / 2;
    const my = (py + y) / 2;
    ctx.quadraticCurveTo(px, py, mx, my);
  }
  const lastX = pts[(count - 1) * 2] * width;
  const lastY = pts[(count - 1) * 2 + 1] * height;
  ctx.lineTo(lastX, lastY);
  ctx.stroke();
  if (erasing) ctx.globalCompositeOperation = 'source-over';
}

/**
 * Scanline flood fill on the fixed raster. `base` already contains every
 * stroke (and every earlier fill) before this one. It returns a transparent
 * canvas holding only the filled region in the requested colour.
 */
function computeFillMask(base: HTMLCanvasElement, stroke: Stroke): HTMLCanvasElement | null {
  const ctx = base.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const image = ctx.getImageData(0, 0, RASTER_W, RASTER_H);
  const data = image.data;
  const seedX = Math.max(0, Math.min(RASTER_W - 1, Math.round((stroke.points[0] ?? 0) * (RASTER_W - 1))));
  const seedY = Math.max(0, Math.min(RASTER_H - 1, Math.round((stroke.points[1] ?? 0) * (RASTER_H - 1))));
  const seed = seedY * RASTER_W + seedX;
  const so = seed * 4;
  const [fillR, fillG, fillB] = hexToRgb(stroke.color);
  // Clicking a region that already has this colour changes nothing.
  if (Math.abs(data[so] - fillR) + Math.abs(data[so + 1] - fillG) + Math.abs(data[so + 2] - fillB) < 12) return null;

  const region = floodFillRegion(data, RASTER_W, RASTER_H, seedX, seedY, FILL_TOLERANCE);
  if (!region) return null;
  const mask = document.createElement('canvas');
  mask.width = RASTER_W;
  mask.height = RASTER_H;
  const maskCtx = mask.getContext('2d');
  if (!maskCtx) return null;
  const out = maskCtx.createImageData(RASTER_W, RASTER_H);
  for (let i = 0; i < region.length; i++) {
    if (!region[i]) continue;
    const offset = i * 4;
    out.data[offset] = fillR;
    out.data[offset + 1] = fillG;
    out.data[offset + 2] = fillB;
    out.data[offset + 3] = 255;
  }
  maskCtx.putImageData(out, 0, 0);
  return mask;
}

/**
 * Identifies everything a fill depends on: the colour, the seed and the exact
 * geometry of every earlier stroke. Points only ever grow, so the length of
 * each stroke's point list is enough to tell two versions apart.
 */
function fillCacheKey(strokes: Stroke[], index: number, stroke: Stroke): string {
  const parts: string[] = [stroke.color, String(stroke.points[0] ?? 0), String(stroke.points[1] ?? 0)];
  for (let i = 0; i < index; i++) parts.push(`${strokes[i].id}:${strokes[i].tool}:${strokes[i].points.length}`);
  return parts.join('|');
}

function renderScene(
  ctx: CanvasRenderingContext2D,
  strokes: Stroke[],
  width: number,
  height: number,
  fillCache: Map<string, HTMLCanvasElement>,
): void {
  ctx.clearRect(0, 0, width, height);
  const scale = width / 900;
  const hasFill = strokes.some((stroke) => stroke.tool === 'fill');
  let raster: HTMLCanvasElement | null = null;
  let rasterCtx: CanvasRenderingContext2D | null = null;
  if (hasFill) {
    raster = document.createElement('canvas');
    raster.width = RASTER_W;
    raster.height = RASTER_H;
    rasterCtx = raster.getContext('2d', { willReadFrequently: true });
    if (rasterCtx) {
      // The paper is white in the UI, so the fill sees the same background.
      rasterCtx.fillStyle = '#ffffff';
      rasterCtx.fillRect(0, 0, RASTER_W, RASTER_H);
    }
  }
  const rasterScale = RASTER_W / 900;

  strokes.forEach((stroke, index) => {
    if (stroke.tool === 'fill') {
      if (!raster || !rasterCtx) return;
      const key = fillCacheKey(strokes, index, stroke);
      let mask = fillCache.get(key);
      if (mask) {
        // LRU refresh so hot fills survive eviction.
        fillCache.delete(key);
        fillCache.set(key, mask);
      }
      if (!mask) {
        mask = computeFillMask(raster as HTMLCanvasElement, stroke) ?? undefined;
        if (mask) {
          fillCache.set(key, mask);
          if (fillCache.size > FILL_CACHE_LIMIT) {
            const oldest = fillCache.keys().next().value;
            if (oldest !== undefined) fillCache.delete(oldest);
          }
        }
      }
      if (mask) {
        ctx.drawImage(mask, 0, 0, width, height);
        rasterCtx.drawImage(mask, 0, 0);
      }
      return;
    }
    drawSegment(ctx, stroke, 0, scale, width, height);
    if (rasterCtx) drawSegment(rasterCtx, stroke, 0, rasterScale, RASTER_W, RASTER_H, 'paper');
  });
}

export function DrawingCanvas({ strokes, canDraw, tool, color, width, onBegin, onPoints, onEnd, className = '' }: DrawingCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const cacheRef = useRef<DrawCache>({ strokes: [], lastLength: 0, width: 0, height: 0 });
  const fillCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const drawingRef = useRef<{
    id: string;
    pending: number[];
    lastSent: number;
    total: number;
    pointerId: number;
    pointerType: string;
    lastPoint: [number, number];
    lastRawPoint: [number, number];
    startedAt: number;
    flushTimer: number | null;
  } | null>(null);

  // keep the canvas bitmap in sync with its container
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const apply = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const bitmapW = Math.round(w * dpr);
      const bitmapH = Math.round(h * dpr);
      // Assigning canvas.width/height clears the bitmap, so do it only when
      // the size really changed. A ResizeObserver can fire with the same
      // size (mobile address bar, keyboard, orientation) and used to wipe
      // the drawing while the strokes state stayed intact.
      if (canvas.width === bitmapW && canvas.height === bitmapH && canvas.style.width === `${w}px`) return;
      canvas.width = bitmapW;
      canvas.height = bitmapH;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cacheRef.current = { strokes: [], lastLength: 0, width: 0, height: 0 };
      setSize({ w, h });
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  // render strokes, appending only the new tail of the current stroke when possible
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size.w || !size.h) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const cache = cacheRef.current;
    const last = strokes[strokes.length - 1];
    const prevLast = cache.strokes[cache.strokes.length - 1];
    const sameBase =
      cache.width === size.w &&
      cache.height === size.h &&
      strokes.length === cache.strokes.length &&
      strokes.length > 0 &&
      last.tool !== 'fill' &&
      strokes.slice(0, -1).every((s, i) => s.id === cache.strokes[i].id && s.points.length === cache.strokes[i].points.length) &&
      last.id === prevLast?.id &&
      last.points.length >= cache.lastLength;

    if (sameBase) {
      const scale = size.w / 900;
      drawSegment(ctx, last, Math.max(0, cache.lastLength / 2 - 1), scale, size.w, size.h);
    } else {
      renderScene(ctx, strokes, size.w, size.h, fillCacheRef.current);
    }
    cacheRef.current = {
      strokes: strokes.map((s) => ({ ...s, points: [...s.points] })),
      lastLength: last?.points.length ?? 0,
      width: size.w,
      height: size.h,
    };
  }, [strokes, size]);

  const normalize = useCallback((clientX: number, clientY: number, rect: DOMRect): [number, number] => {
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    return [Number(x.toFixed(4)), Number(y.toFixed(4))];
  }, []);

  const flush = useCallback((force = false) => {
    const drawing = drawingRef.current;
    if (!drawing) return;
    if (!force && performance.now() - drawing.lastSent <= 55) return;
    // MD-27: never send more than 64 points (128 numbers) per message, the
    // engine cap; chunk instead of letting the tail be truncated.
    while (drawing.pending.length) {
      onPoints(drawing.id, drawing.pending.splice(0, 128));
    }
    drawing.lastSent = performance.now();
  }, [onPoints]);

  const scheduleFlush = useCallback(() => {
    const drawing = drawingRef.current;
    if (!drawing || drawing.flushTimer !== null) return;
    // MD-27: flush the tail on a timer even if the pointer stops moving.
    drawing.flushTimer = window.setTimeout(() => {
      if (drawingRef.current) drawingRef.current.flushTimer = null;
      flush(true);
    }, 60);
  }, [flush]);

  const cancelActiveStroke = useCallback((finalize: boolean) => {
    const drawing = drawingRef.current;
    if (!drawing) return;
    if (drawing.flushTimer !== null) window.clearTimeout(drawing.flushTimer);
    if (finalize) {
      flush(true);
      onEnd(drawing.id);
    }
    drawingRef.current = null;
  }, [flush, onEnd]);

  // MD-28: turn/phase change or undo/clear removing the active stroke must
  // not strand the pointer sending points for a dead stroke id.
  useEffect(() => {
    if (!canDraw) cancelActiveStroke(true);
  }, [canDraw, cancelActiveStroke]);
  useEffect(() => {
    const drawing = drawingRef.current;
    if (drawing && Date.now() - drawing.startedAt > 300 && !strokes.some((stroke) => stroke.id === drawing.id)) {
      cancelActiveStroke(false);
    }
  }, [strokes, cancelActiveStroke]);
  useEffect(() => () => cancelActiveStroke(false), [cancelActiveStroke]);

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw) return;
    // MD-28: primary pointer only; a pen takes over from a resting palm,
    // touch never interrupts an active pen/mouse stroke.
    if (!event.isPrimary && event.pointerType !== 'pen') return;
    if (drawingRef.current) {
      if (event.pointerType === 'pen' && drawingRef.current.pointerType !== 'pen') {
        cancelActiveStroke(true);
      } else {
        return;
      }
    }
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const point = normalize(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
    if (tool === 'fill') {
      onBegin({ id: makeStrokeId(), tool: 'fill', color, width: 0, point });
      event.preventDefault();
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const id = makeStrokeId();
    drawingRef.current = {
      id,
      pending: [],
      lastSent: performance.now(),
      total: 1,
      pointerId: event.pointerId,
      pointerType: event.pointerType,
      lastPoint: point,
      lastRawPoint: point,
      startedAt: Date.now(),
      flushTimer: null,
    };
    onBegin({ id, tool, color, width, point });
    event.preventDefault();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drawing = drawingRef.current;
    if (!drawing || event.pointerId !== drawing.pointerId) return;
    if (!canDraw) {
      cancelActiveStroke(true);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const native = event.nativeEvent;
    const coalesced = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const samples = coalesced.length ? coalesced : [native];
    for (const sample of samples) {
      const point = normalize(sample.clientX, sample.clientY, rect);
      drawing.lastRawPoint = point;
      // MD-27: min-distance simplification (~2px on the 900-wide stage).
      const dx = point[0] - drawing.lastPoint[0];
      const dy = (point[1] - drawing.lastPoint[1]) * 0.75;
      if (Math.hypot(dx, dy) < 0.0022) continue;
      drawing.lastPoint = point;
      drawing.pending.push(point[0], point[1]);
      drawing.total++;
    }
    if (drawing.pending.length >= 128) flush(true);
    else {
      flush();
      scheduleFlush();
    }
    event.preventDefault();
  };

  const finish = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drawing = drawingRef.current;
    if (!drawing || event.pointerId !== drawing.pointerId) return;
    // Keep the exact final point even if simplification skipped it.
    if (drawing.lastRawPoint[0] !== drawing.lastPoint[0] || drawing.lastRawPoint[1] !== drawing.lastPoint[1]) {
      drawing.pending.push(drawing.lastRawPoint[0], drawing.lastRawPoint[1]);
    }
    cancelActiveStroke(true);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      /* pointer may already be released */
    }
  };

  return (
    <div ref={wrapRef} className={`relative h-full w-full overflow-hidden ${className}`}>
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
        onContextMenu={(event) => event.preventDefault()}
        onPointerLeave={(event) => {
          if (drawingRef.current && event.buttons === 0) finish(event);
        }}
        className="block h-full w-full touch-none select-none"
        style={{ cursor: canDraw ? (tool === 'fill' ? 'copy' : 'crosshair') : 'default' }}
        aria-label={canDraw ? 'Drawing canvas - draw with mouse, finger or stylus' : 'Drawing canvas'}
        role="img"
      />
      {!canDraw && (
        <div className="pointer-events-none absolute end-3 top-3 flex items-center gap-1.5 rounded-full border border-line bg-ink/70 px-2.5 py-1 text-[10px] font-medium text-muted backdrop-blur">
          <Icon name="eye" size={11} /> {strokes.length ? 'watching' : 'waiting'}
        </div>
      )}
    </div>
  );
}
