import { useCallback, useEffect, useRef, useState } from 'react';
import type { Stroke } from '../game/types';
import { Icon } from './ui';

export interface StrokeStart {
  id: string;
  tool: 'pen' | 'eraser';
  color: string;
  width: number;
  point: [number, number];
}

interface DrawingCanvasProps {
  strokes: Stroke[];
  canDraw: boolean;
  tool: 'pen' | 'eraser';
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

function makeStrokeId(): string {
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 9)}`;
}

function strokeColor(stroke: Stroke): string {
  return stroke.tool === 'eraser' ? '#ffffff' : stroke.color;
}

function drawSegment(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  fromIndex: number,
  scale: number,
  width: number,
  height: number,
) {
  const pts = stroke.points;
  const count = Math.floor(pts.length / 2);
  if (count < 1) return;
  ctx.strokeStyle = strokeColor(stroke);
  ctx.fillStyle = strokeColor(stroke);
  ctx.lineWidth = Math.max(0.7, stroke.width * scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const start = Math.max(0, Math.min(count - 1, fromIndex));
  if (start === 0 && count === 1) {
    ctx.beginPath();
    ctx.arc(pts[0] * width, pts[1] * height, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  const x0 = pts[0] * width;
  const y0 = pts[1] * height;
  ctx.moveTo(x0, y0);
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
}

export function DrawingCanvas({ strokes, canDraw, tool, color, width, onBegin, onPoints, onEnd, className = '' }: DrawingCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const cacheRef = useRef<DrawCache>({ strokes: [], lastLength: 0, width: 0, height: 0 });
  const drawingRef = useRef<{ id: string; pending: number[]; lastSent: number; total: number } | null>(null);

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
      strokes.slice(0, -1).every((s, i) => s.id === cache.strokes[i].id && s.points.length === cache.strokes[i].points.length) &&
      last.id === prevLast?.id &&
      last.points.length >= cache.lastLength;

    const scale = size.w / 900;
    if (sameBase) {
      drawSegment(ctx, last, Math.max(0, cache.lastLength / 2 - 1), scale, size.w, size.h);
    } else {
      ctx.clearRect(0, 0, size.w, size.h);
      for (const stroke of strokes) drawSegment(ctx, stroke, 0, scale, size.w, size.h);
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
    if (drawing.pending.length && (force || performance.now() - drawing.lastSent > 55)) {
      onPoints(drawing.id, drawing.pending);
      drawing.pending = [];
      drawing.lastSent = performance.now();
    }
  }, [onPoints]);

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDraw || drawingRef.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = normalize(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
    const id = makeStrokeId();
    drawingRef.current = { id, pending: [], lastSent: performance.now(), total: 1 };
    onBegin({ id, tool, color, width, point });
    event.preventDefault();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drawing = drawingRef.current;
    if (!drawing) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const native = event.nativeEvent;
    const coalesced = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [];
    const samples = coalesced.length ? coalesced : [native];
    for (const sample of samples) {
      const point = normalize(sample.clientX, sample.clientY, rect);
      drawing.pending.push(point[0], point[1]);
      drawing.total++;
    }
    flush();
    event.preventDefault();
  };

  const finish = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drawing = drawingRef.current;
    if (!drawing) return;
    flush(true);
    onEnd(drawing.id);
    drawingRef.current = null;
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
        onPointerLeave={(event) => {
          if (drawingRef.current && event.buttons === 0) finish(event);
        }}
        className="block h-full w-full touch-none select-none"
        style={{ cursor: canDraw ? 'crosshair' : 'default' }}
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
