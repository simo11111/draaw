import { describe, expect, it } from 'vitest';
import { applyStroke, consumeOptimisticEcho, isRoomView, shouldClearStrokes } from './roomState';
import type { RoomView, Stroke } from './types';

const pen: Stroke = { id: 's1', playerId: 'a', tool: 'pen', color: '#E54858', width: 8, points: [0.1, 0.1] };
const fill: Stroke = { id: 'f1', playerId: 'a', tool: 'fill', color: '#2B5FD9', width: 0, points: [0.5, 0.5] };

function room(overrides: Partial<RoomView> = {}): RoomView {
  return {
    code: 'TEST01',
    settings: { name: 'Test', isPublic: true, maxPlayers: 8, roundSeconds: 60, pointsGoal: 300, language: 'en', categories: [] },
    hasPassword: false,
    phase: 'drawing',
    hostId: 'a',
    turnsPlayed: 1,
    drawerId: 'a',
    players: [],
    ranking: [],
    hint: '',
    wordLength: 0,
    timeLeft: 60,
    roundSeconds: 60,
    messages: [],
    lastRound: null,
    strokes: [],
    serverNow: 0,
    deadline: 0,
    version: 0,
    ...overrides,
  };
}

describe('drawing event mirror', () => {
  it('adds a stroke once and ignores a duplicated start', () => {
    const once = applyStroke([], { op: 'start', stroke: pen });
    expect(once).toHaveLength(1);
    expect(applyStroke(once, { op: 'start', stroke: pen })).toHaveLength(1);
  });

  it('appends points to the right stroke', () => {
    const next = applyStroke([pen], { op: 'points', strokeId: 's1', points: [0.2, 0.2, 0.3, 0.3] });
    expect(next[0].points).toEqual([0.1, 0.1, 0.2, 0.2, 0.3, 0.3]);
  });

  it('treats a fill as a normal stroke so undo removes it', () => {
    const withFill = applyStroke([pen], { op: 'start', stroke: fill });
    expect(withFill).toHaveLength(2);
    expect(withFill[1].tool).toBe('fill');
    expect(applyStroke(withFill, { op: 'undo' })).toEqual([pen]);
  });

  it('clear empties everything and reset replaces the list', () => {
    expect(applyStroke([pen, fill], { op: 'clear' })).toEqual([]);
    expect(applyStroke([pen, fill], { op: 'reset', strokes: [fill] })).toEqual([fill]);
  });
});

describe('when the live canvas is cleared', () => {
  it('never clears on timer, chat or score updates', () => {
    const before = room();
    expect(shouldClearStrokes(before, room({ timeLeft: 12, version: 9 }))).toBe(false);
    expect(shouldClearStrokes(before, room({ messages: [{ id: 'm1', kind: 'chat', text: 'hi', ts: 1 }] }))).toBe(false);
    expect(shouldClearStrokes(before, room({ ranking: [{ id: 'a', name: 'A', avatar: 'fox', score: 10, roundPoints: 10, isHost: true, connected: true, guessed: false, isBot: false }] }))).toBe(false);
  });

  it('clears at a turn boundary or when the game stops', () => {
    const before = room();
    expect(shouldClearStrokes(before, room({ drawerId: 'b' }))).toBe(true);
    expect(shouldClearStrokes(before, room({ phase: 'lobby' }))).toBe(true);
    expect(shouldClearStrokes(before, room({ phase: 'gameEnd' }))).toBe(true);
    expect(shouldClearStrokes(before, room({ phase: 'roundEnd' }))).toBe(false);
    expect(shouldClearStrokes(null, before)).toBe(false);
  });
});

describe('MD-11 optimistic echo de-duplication', () => {
  it('swallows start/points echoes already applied locally', () => {
    const pending = new Map<string, number>([['s1', 0]]);
    expect(consumeOptimisticEcho(pending, { op: 'start', stroke: pen })).toBeNull();
    pending.set('s1', 2);
    expect(consumeOptimisticEcho(pending, { op: 'points', strokeId: 's1', points: [0.2, 0.2, 0.3, 0.3] })).toBeNull();
    expect(pending.has('s1')).toBe(false);
  });

  it('passes through points beyond the optimistic count and other strokes', () => {
    const pending = new Map<string, number>([['s1', 1]]);
    expect(
      consumeOptimisticEcho(pending, { op: 'points', strokeId: 's1', points: [0.2, 0.2, 0.3, 0.3] }),
    ).toEqual({ op: 'points', strokeId: 's1', points: [0.3, 0.3] });
    expect(consumeOptimisticEcho(pending, { op: 'points', strokeId: 'other', points: [0.1, 0.1] })).toEqual({
      op: 'points',
      strokeId: 'other',
      points: [0.1, 0.1],
    });
  });

  it('reset/clear is authoritative and drops pending echoes', () => {
    const pending = new Map<string, number>([['s1', 5]]);
    expect(consumeOptimisticEcho(pending, { op: 'reset', strokes: [] })).toEqual({ op: 'reset', strokes: [] });
    expect(pending.size).toBe(0);
  });
});

describe('MD-31 room snapshot guard', () => {
  it('accepts a real snapshot and rejects malformed payloads', () => {
    expect(isRoomView(room())).toBe(true);
    expect(isRoomView(null)).toBe(false);
    expect(isRoomView({ code: 'X' })).toBe(false);
    expect(isRoomView(room({ players: undefined as never }))).toBe(false);
    expect(isRoomView(room({ messages: 'nope' as never }))).toBe(false);
  });
});
