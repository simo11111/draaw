import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, RoomEngine, levenshtein, maskSecret, maskWord, normalizeAnswer } from './engine';
import type { RoomSettings } from './types';

function makeEngine(overrides: Partial<RoomSettings> = {}) {
  const engine = new RoomEngine(
    'TEST01',
    { ...DEFAULT_SETTINGS, roundSeconds: 60, language: 'en', categories: ['animals'], ...overrides },
    () => 0.42,
  );
  engine.addPlayer('a', 'Alice', 'fox', { isHost: true });
  engine.addPlayer('b', 'Bob', 'owl');
  engine.addPlayer('c', 'Cara', 'ghost');
  return engine;
}

function startTurn(engine: RoomEngine) {
  const now = Date.now();
  engine.startGame('a', now);
  const drawer = engine.drawerId as string;
  const word = engine.wordChoices[0];
  engine.chooseWord(drawer, word, now + 1000);
  return { drawer, word, now: now + 1000 };
}

describe('word helpers', () => {
  it('normalizes case, accents, punctuation and Arabic variants', () => {
    expect(normalizeAnswer('  Café! ')).toBe('cafe');
    expect(normalizeAnswer('ÉLÉPHANT')).toBe('elephant');
    expect(normalizeAnswer('أرنب')).toBe('ارنب');
    expect(normalizeAnswer('قِطَّة')).toBe('قطه');
  });

  it('masks every letter and keeps spaces', () => {
    expect(maskWord('cat', new Set())).toBe('＿\u2009＿\u2009＿');
    expect(maskWord('cat', new Set([1]))).toBe('＿\u2009a\u2009＿');
    expect(maskWord('ice cream', new Set())).toContain('  ');
  });

  it('measures edit distance for close guesses', () => {
    expect(levenshtein('chat', 'chat')).toBe(0);
    expect(levenshtein('chat', 'chta')).toBe(2);
    expect(levenshtein('chat', 'chien')).toBe(3);
  });

  it('masks the secret word inside a sentence but leaves other words alone', () => {
    expect(maskSecret('it is a cat, look', 'cat')).not.toContain('cat');
    expect(maskSecret('it is a cat, look', 'cat')).toContain('•••');
    expect(maskSecret('nothing to see', 'cat')).toBe('nothing to see');
    // Spaced-out or accented attempts are masked as a whole.
    expect(maskSecret('c a t', 'cat')).not.toMatch(/[a-z]/i);
    expect(maskSecret('the elephant', 'éléphant')).not.toContain('elephant');
  });
});

describe('room membership', () => {
  it('makes the first player host and transfers the host when they leave', () => {
    const engine = makeEngine();
    expect(engine.hostId).toBe('a');
    engine.removePlayer('a');
    expect(engine.hostId).toBe('b');
  });

  it('excludes bots from the drawing rotation', () => {
    const engine = makeEngine();
    engine.addPlayer('bot', 'MIMO Bot', 'robot', { isBot: true });
    const now = Date.now();
    engine.startGame('a', now);
    expect(engine.drawerId).not.toBe('bot');
    expect(engine.turnOrder).not.toContain('bot');
  });

  it('reconnects a player without losing their score', () => {
    const engine = makeEngine();
    const { drawer, word } = startTurn(engine);
    const guesser = ['a', 'b', 'c'].find((id) => id !== drawer) as string;
    engine.guess(guesser, word);
    const score = engine.players.get(guesser)?.score ?? 0;
    expect(score).toBeGreaterThan(0);
    engine.removePlayer(guesser);
    engine.reconnect(guesser);
    expect(engine.players.get(guesser)?.score).toBe(score);
    expect(engine.players.get(guesser)?.connected).toBe(true);
  });
});

describe('authoritative game flow', () => {
  it('validates guesses and awards points only to real guessers', () => {
    const engine = makeEngine();
    const { drawer, word } = startTurn(engine);
    const guesser = ['a', 'b', 'c'].find((id) => id !== drawer) as string;

    engine.guess(guesser, 'definitely wrong');
    expect(engine.players.get(guesser)?.score).toBe(0);

    engine.guess(drawer, word);
    expect(engine.players.get(drawer)?.score).toBe(0);
    expect(engine.phase).toBe('drawing');

    engine.guess(guesser, word.toUpperCase());
    expect(engine.players.get(guesser)?.score).toBe(10);
    expect(engine.players.get(guesser)?.guessed).toBe(true);
  });

  it('scores correct guesses by order: 10, 9, 8 ... and 1 from the eleventh on', () => {
    const engine = new RoomEngine('ORDER1', { ...DEFAULT_SETTINGS, roundSeconds: 60, language: 'en', categories: ['animals'] }, () => 0.42);
    engine.addPlayer('p1', 'P1', 'fox', { isHost: true });
    for (let index = 2; index <= 13; index++) engine.addPlayer(`p${index}`, `P${index}`, 'owl');
    const now = Date.now();
    engine.startGame('p1', now);
    const drawer = engine.drawerId as string;
    engine.chooseWord(drawer, engine.wordChoices[0], now + 100);
    const word = engine.word;
    const guessers = [...engine.players.keys()].filter((id) => id !== drawer);
    const scored: number[] = [];
    for (const id of guessers) {
      engine.guess(id, word, now + 1000);
      scored.push(engine.players.get(id)?.roundPoints ?? 0);
    }
    expect(scored).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1, 1]);
  });

  it('skips a drawer who does not choose a word in time', () => {
    const engine = makeEngine();
    const now = Date.now();
    engine.startGame('a', now);
    const firstDrawer = engine.drawerId;
    engine.tick(now + 13_000);
    expect(engine.phase).toBe('choosing');
    expect(engine.drawerId).not.toBe(firstDrawer);
    expect(engine.word).toBe('');
  });

  it('lets the drawer skip a turn with a system message and no drawer bonus', () => {
    const engine = makeEngine();
    const { drawer, now } = startTurn(engine);
    const other = ['a', 'b', 'c'].find((id) => id !== drawer) as string;
    expect(engine.skipTurn(other, now)).toHaveLength(0);
    const events = engine.skipTurn(drawer, now + 2000);
    expect(engine.phase).toBe('roundEnd');
    expect(engine.lastRound?.reason).toBe('skipped');
    expect(engine.lastRound?.drawerPoints).toBe(0);
    expect(events.some((event) => event.type === 'roundEnd')).toBe(true);
    expect(engine.messages.some((message) => message.text.includes('skipped the turn'))).toBe(true);
  });

  it('ends the turn when every guesser has guessed and awards the drawer', () => {
    const engine = makeEngine();
    const { drawer, word } = startTurn(engine);
    const guessers = ['a', 'b', 'c'].filter((id) => id !== drawer);
    for (const guesser of guessers) engine.guess(guesser, word);
    expect(engine.phase).toBe('roundEnd');
    expect(engine.lastRound?.guesses.length).toBe(2);
    expect(engine.players.get(drawer)?.score).toBeGreaterThan(0);

    const next = engine.tick(Date.now() + 6500);
    expect(next.length).toBeGreaterThan(0);
    expect(engine.phase).toBe('choosing');
    expect(engine.drawerId).not.toBe(drawer);
  });

  it('reveals hints over time and ends the turn when the clock runs out', () => {
    const engine = makeEngine({ roundSeconds: 30 });
    const now = Date.now();
    engine.startGame('a', now);
    const drawer = engine.drawerId as string;
    engine.chooseWord(drawer, engine.wordChoices[0], now);
    engine.tick(now + 21_000);
    expect(engine.revealed.size).toBeGreaterThan(0);
    engine.tick(now + 31_000);
    expect(engine.phase).toBe('roundEnd');
    expect(engine.lastRound?.reason).toBe('time');
  });

  it('keeps rotating the drawer after everybody has drawn', () => {
    const engine = makeEngine({ pointsGoal: 0 });
    const now = Date.now();
    engine.startGame('a', now);
    let guard = 0;
    while (engine.round === 1 && guard < 20) {
      const drawer = engine.drawerId as string;
      engine.chooseWord(drawer, engine.wordChoices[0]);
      for (const id of ['a', 'b', 'c']) if (id !== drawer) engine.guess(id, engine.word);
      engine.tick(Date.now() + 7000);
      guard++;
    }
    expect(engine.round).toBe(2);
  });

  it('ends the match when a player reaches the points target and produces a final ranking', () => {
    const engine = makeEngine({ pointsGoal: 100 });
    let now = Date.now();
    engine.startGame('a', now);
    let guard = 0;
    while (engine.phase !== 'gameEnd' && guard < 40) {
      if (engine.phase === 'choosing' && engine.drawerId) {
        engine.chooseWord(engine.drawerId, engine.wordChoices[0], now);
      } else if (engine.phase === 'drawing') {
        for (const id of ['a', 'b', 'c']) if (id !== engine.drawerId) engine.guess(id, engine.word, now);
      }
      now += 7000;
      engine.tick(now);
      guard++;
    }
    expect(engine.phase).toBe('gameEnd');
    expect(engine.ranking()).toHaveLength(3);
    expect(engine.ranking()[0].score).toBeGreaterThanOrEqual(100);
  });

  it('accepts strokes only from the current drawer', () => {
    const engine = makeEngine();
    const { drawer } = startTurn(engine);
    const other = ['a', 'b', 'c'].find((id) => id !== drawer) as string;
    const stroke = { id: 'stroke_12345', tool: 'pen' as const, color: '#E54858', width: 8, point: [0.2, 0.2] as [number, number] };
    expect(engine.beginStroke(other, stroke)).toHaveLength(0);
    expect(engine.beginStroke(drawer, stroke)).toHaveLength(1);
    engine.addStrokePoints(drawer, 'stroke_12345', [0.3, 0.3, 0.4, 0.4]);
    expect(engine.strokes[0].points.length).toBe(6);
    engine.undoStroke(drawer);
    expect(engine.strokes).toHaveLength(0);
  });

  it('accepts a validated fill only from the drawer, and undo/clear remove it', () => {
    const engine = makeEngine();
    const { drawer } = startTurn(engine);
    const other = ['a', 'b', 'c'].find((id) => id !== drawer) as string;
    const fill = { id: 'fill_abc123', tool: 'fill' as const, color: '#2B5FD9', width: 0, point: [0.5, 0.4] as [number, number] };

    expect(engine.beginStroke(other, fill)).toHaveLength(0);
    expect(engine.beginStroke(drawer, { ...fill, id: 'fill_badcol', color: 'blue' })).toHaveLength(0);
    expect(engine.beginStroke(drawer, { ...fill, id: 'x' })).toHaveLength(0);
    expect(engine.beginStroke(drawer, fill)).toHaveLength(1);
    expect(engine.strokes[0].tool).toBe('fill');
    expect(engine.strokes[0].width).toBe(0);
    // A fill is one seed point: no brush points can be appended to it.
    expect(engine.addStrokePoints(drawer, 'fill_abc123', [0.6, 0.6])).toHaveLength(0);
    expect(engine.strokes[0].points).toEqual([0.5, 0.4]);

    const restored = RoomEngine.deserialize(engine.serialize());
    expect(restored.snapshot(drawer).strokes[0]).toMatchObject({ id: 'fill_abc123', tool: 'fill', color: '#2B5FD9' });

    engine.undoStroke(drawer);
    expect(engine.strokes).toHaveLength(0);
    engine.beginStroke(drawer, fill);
    engine.clearCanvas(drawer);
    expect(engine.strokes).toHaveLength(0);
  });

  it('does not leak the word into public snapshots', () => {
    const engine = makeEngine();
    const { drawer, word } = startTurn(engine);
    const guesser = ['a', 'b', 'c'].find((id) => id !== drawer) as string;
    expect(engine.snapshot(guesser).word).toBeUndefined();
    expect(engine.snapshot(drawer).word).toBe(word);
    expect(engine.snapshot(guesser).hint).not.toContain(word);
  });

  it('persists and restores the whole game', () => {
    const engine = makeEngine();
    const { drawer, word } = startTurn(engine);
    engine.guess(['a', 'b', 'c'].find((id) => id !== drawer) as string, word);
    const restored = RoomEngine.deserialize(engine.serialize());
    expect(restored.code).toBe(engine.code);
    expect(restored.word).toBe(engine.word);
    expect(restored.phase).toBe(engine.phase);
    expect(restored.players.size).toBe(3);
    expect(restored.snapshot(drawer).word).toBe(word);
  });
});

describe('fair drawing rotation', () => {
  it('gives every player exactly one turn per rotation', () => {
    const engine = makeEngine({ pointsGoal: 0 });
    let now = Date.now();
    engine.startGame('a', now);
    const seen: string[][] = [[], []];
    let guard = 0;
    while (engine.round <= 2 && guard < 40) {
      if (engine.phase === 'choosing' && engine.drawerId) {
        const turned = seen[Math.min(1, engine.round - 1)];
        if (turned && !turned.includes(engine.drawerId)) turned.push(engine.drawerId);
        engine.chooseWord(engine.drawerId, engine.wordChoices[0], now);
      } else if (engine.phase === 'drawing') {
        for (const id of ['a', 'b', 'c']) if (id !== engine.drawerId) engine.guess(id, engine.word, now);
      }
      now += 7000;
      engine.tick(now);
      guard++;
    }
    expect(engine.phase).not.toBe('gameEnd');
    expect(seen[0]).toHaveLength(3);
    expect(new Set(seen[0]).size).toBe(3);
    expect(seen[1]).toHaveLength(3);
    expect(new Set(seen[1]).size).toBe(3);
  });

  it('emits an explicit canvas reset when a turn starts and a word is chosen', () => {
    const engine = makeEngine();
    const now = Date.now();
    const isReset = (event: { type: string; event?: { op?: string } }) => event.type === 'stroke' && event.event?.op === 'reset';
    expect(engine.startGame('a', now).some(isReset)).toBe(true);
    const drawer = engine.drawerId as string;
    expect(engine.chooseWord(drawer, engine.wordChoices[0], now + 1000).some(isReset)).toBe(true);
  });

  it('keeps the drawing when the drawer disconnects and comes back', () => {
    const engine = makeEngine();
    const { drawer } = startTurn(engine);
    const stroke = { id: 'stroke_abc123', tool: 'pen' as const, color: '#E54858', width: 8, point: [0.2, 0.2] as [number, number] };
    engine.beginStroke(drawer, stroke);
    engine.addStrokePoints(drawer, 'stroke_abc123', [0.3, 0.3]);
    engine.removePlayer(drawer);
    engine.addPlayer(drawer, 'Alice', 'fox');
    expect(engine.strokes).toHaveLength(1);
    expect(engine.snapshot(drawer).strokes).toHaveLength(1);
  });

  it('ends the match instead of looping forever when nobody chooses a word', () => {
    const engine = makeEngine();
    let now = Date.now();
    engine.startGame('a', now);
    let guard = 0;
    while (engine.phase !== 'gameEnd' && guard < 12) {
      now += 13_000; // past the 12 s word-choice deadline
      engine.tick(now);
      guard++;
    }
    expect(engine.phase).toBe('gameEnd');
    expect(guard).toBeLessThan(12);
  });
});

describe('chat guards', () => {
  it('masks the secret word when the drawer types it', () => {
    const engine = makeEngine();
    const { drawer, word } = startTurn(engine);
    const events = engine.chat(drawer, `look, ${word}!`);
    const message = events[0]?.type === 'chat' ? events[0].message : null;
    expect(message).not.toBeNull();
    expect(normalizeAnswer(message?.text ?? '')).not.toContain(normalizeAnswer(word));
    expect(message?.text).toContain('•');
  });

  it('keeps ordinary drawer chat readable', () => {
    const engine = makeEngine();
    const { drawer } = startTurn(engine);
    const events = engine.chat(drawer, 'nice colours everyone');
    const message = events[0]?.type === 'chat' ? events[0].message : null;
    expect(message?.text).toBe('nice colours everyone');
  });

  it('still blocks a guesser from pasting the answer into chat', () => {
    const engine = makeEngine();
    const { drawer, word } = startTurn(engine);
    const guesser = ['a', 'b', 'c'].find((id) => id !== drawer) as string;
    const events = engine.chat(guesser, word);
    const message = events[0]?.type === 'chat' ? events[0].message : null;
    expect(message?.kind).toBe('system');
  });
});
