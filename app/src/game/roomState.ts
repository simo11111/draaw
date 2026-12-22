import type { RoomView, Stroke, StrokeEvent } from './types';

/**
 * Applies one drawing event to the local stroke list. The room server is the
 * authority: this only mirrors what it broadcasts, and it is written so a
 * duplicated event can never draw the same thing twice.
 */
export function applyStroke(strokes: Stroke[], event: StrokeEvent): Stroke[] {
  switch (event.op) {
    case 'start':
      // A repeated start (reconnect replay, duplicated event) must not
      // create a second copy of the same stroke.
      return strokes.some((stroke) => stroke.id === event.stroke.id) ? strokes : [...strokes, event.stroke];
    case 'points':
      return strokes.map((stroke) =>
        stroke.id === event.strokeId ? { ...stroke, points: [...stroke.points, ...event.points] } : stroke,
      );
    case 'end':
      return strokes;
    case 'reset':
      return event.strokes;
    case 'undo':
      return strokes.slice(0, -1);
    case 'clear':
      return [];
    default:
      return strokes;
  }
}

/**
 * Whether an incoming room snapshot ends the current drawing. Ordinary timer,
 * chat, guess and score updates keep the same round and drawer, so they must
 * never wipe the canvas. A new turn (or leaving the game) does.
 */
export function shouldClearStrokes(previous: RoomView | null, next: RoomView): boolean {
  if (!previous) return false;
  const newTurn = previous.round !== next.round || previous.drawerId !== next.drawerId;
  return newTurn || next.phase === 'lobby' || next.phase === 'gameEnd';
}
