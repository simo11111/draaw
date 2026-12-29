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
  const newTurn = previous.drawerId !== next.drawerId;
  return newTurn || next.phase === 'lobby' || next.phase === 'gameEnd';
}

/**
 * MD-11 optimistic-stroke echo de-duplication. The drawer applies its own
 * stroke locally at once; the server then echoes start/points/end back.
 * `pendingEcho` maps an optimistic stroke id to how many point pairs the
 * server still owes an echo for. Returns the event to apply, or null when
 * the echo is fully accounted for locally. A reset/clear (undo, clear, turn
 * change) is authoritative: it drops all pending echoes and passes through.
 */
export function consumeOptimisticEcho(
  pendingEcho: Map<string, number>,
  event: StrokeEvent,
): StrokeEvent | null {
  switch (event.op) {
    case 'start':
      return pendingEcho.has(event.stroke.id) ? null : event;
    case 'points': {
      const owed = pendingEcho.get(event.strokeId);
      if (!owed) return event;
      const pairs = Math.floor(event.points.length / 2);
      const skip = Math.min(owed, pairs);
      if (skip >= owed) pendingEcho.delete(event.strokeId);
      else pendingEcho.set(event.strokeId, owed - skip);
      const rest = event.points.slice(skip * 2);
      return rest.length ? { op: 'points', strokeId: event.strokeId, points: rest } : null;
    }
    case 'end':
      pendingEcho.delete(event.strokeId);
      return event;
    default:
      pendingEcho.clear();
      return event;
  }
}

/** MD-31: shape guard for room snapshots arriving over the socket. */
export function isRoomView(value: unknown): value is RoomView {
  if (!value || typeof value !== 'object') return false;
  const room = value as Partial<RoomView>;
  return (
    typeof room.code === 'string' &&
    typeof room.phase === 'string' &&
    Array.isArray(room.players) &&
    Array.isArray(room.ranking) &&
    Array.isArray(room.messages) &&
    !!room.settings &&
    typeof room.settings === 'object'
  );
}
