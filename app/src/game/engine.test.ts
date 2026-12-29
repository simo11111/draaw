import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, MAX_POINTS_PER_STROKE, MAX_STROKES_PER_TURN, RoomEngine, clampScoringSettings, levenshtein, maskSecret, maskWord, normalizeAnswer } from './engine';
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
    const now = Date.now();
    engine.removePlayer('a', now);
    // Grace window: a refreshing host reclaims the crown before transfer.
    expect(engine.hostId).toBe('a');
    engine.tick(now + 31_000);
    expect(engine.hostId).toBe('b');
  });

  it('lets a returning host reclaim the crown during the grace window', () => {
    const engine = makeEngine();
    const now = Date.now();
    engine.removePlayer('a', now);
    engine.addPlayer('a', 'Ana', 'cat');
    expect(engine.hostId).toBe('a');
  });

  it('excludes bots from the drawing rotation', () => {
    const engine = makeEngine();
    engine.addPlayer('bot', 'MIMO Bot', 'robot', { isBot: true });
    const now = Date.now();
    engine.startGame('a', now);
    expect(engine.drawerId).not.toBe('bot');
    expect(engine.turnOrder).not.toContain('bot');
  });

  it('keeps a kicked player out until the host allows them back', () => {
    const engine = makeEngine();
    engine.kick('a', 'b');
    expect(engine.players.has('b')).toBe(false);
    expect(engine.isKicked('b')).toBe(true);
    expect(engine.snapshot('a').kickedPlayers).toEqual([{ id: 'b', name: 'Bob' }]);
    // Only the host sees the removed list.
    expect(engine.snapshot('c').kickedPlayers).toBeUndefined();

    expect(engine.addPlayer('b', 'Bob', 'owl')).toHaveLength(0);
    expect(engine.players.has('b')).toBe(false);

    // A non-host cannot undo it; the host can, from the lobby.
    expect(engine.unkick('c', 'b')).toHaveLength(0);
    expect(engine.unkick('a', 'b').length).toBeGreaterThan(0);
    expect(engine.isKicked('b')).toBe(false);
    expect(engine.addPlayer('b', 'Bob', 'owl').length).toBeGreaterThan(0);
    expect(engine.players.has('b')).toBe(true);
  });

  it('persists the kicked list with the room', () => {
    const engine = makeEngine();
    engine.kick('a', 'b');
    const restored = RoomEngine.deserialize(engine.serialize());
    expect(restored.isKicked('b')).toBe(true);
    expect(restored.addPlayer('b', 'Bob', 'owl')).toHaveLength(0);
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
    expect(engine.players.get(guesser)?.score).toBe(300);
    expect(engine.players.get(guesser)?.guessed).toBe(true);
  });

  it('scores correct guesses by order: 300, 200, 150, 100, then 50', () => {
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
    expect(scored).toEqual([300, 200, 150, 100, 50, 50, 50, 50, 50, 50, 50, 50]);
  });

  it('skips a drawer who does not choose a word in time, silently', () => {
    const engine = makeEngine();
    const now = Date.now();
    engine.startGame('a', now);
    const firstDrawer = engine.drawerId;
    engine.tick(now + 13_000);
    expect(engine.phase).toBe('choosing');
    expect(engine.drawerId).not.toBe(firstDrawer);
    expect(engine.word).toBe('');
    // The skipped choice is shown on the canvas, never written to chat.
    expect(engine.messages.some((message) => /did not choose|is drawing/i.test(message.text))).toBe(false);
  });

  it('auto-picks a word after a full cycle of missed choices', () => {
    const engine = makeEngine();
    const now = Date.now();
    engine.startGame('a', now);
    let at = now;
    for (let index = 0; index < 3; index++) {
      at += 13_000;
      engine.tick(at);
    }
    // Three connected players timed out once each: the server picks instead.
    expect(engine.phase).toBe('drawing');
    expect(engine.word).toBeTruthy();
    expect(engine.wordChoices).toContain(engine.word);
  });

  it('offers the drawer exactly two words and nobody else any choice', () => {
    const engine = makeEngine();
    const now = Date.now();
    engine.startGame('a', now);
    const drawer = engine.drawerId as string;
    const guesser = ['a', 'b', 'c'].find((id) => id !== drawer) as string;
    expect(engine.wordChoices).toHaveLength(2);
    expect(engine.snapshot(drawer).wordChoices).toHaveLength(2);
    expect(engine.snapshot(guesser).wordChoices).toBeUndefined();
  });

  it('hides the word in the recap and the chat when nobody guessed it', () => {
    const engine = makeEngine({ roundSeconds: 30 });
    const now = Date.now();
    engine.startGame('a', now);
    const drawer = engine.drawerId as string;
    const word = engine.wordChoices[0];
    engine.chooseWord(drawer, word, now + 500);
    engine.tick(now + 31_000);
    expect(engine.phase).toBe('roundEnd');
    expect(engine.lastRound?.word).toBe('');
    expect(engine.lastRound?.guesses).toHaveLength(0);
    expect(engine.messages.some((message) => message.text.includes(word))).toBe(false);
    expect(engine.messages.some((message) => message.text.includes('Nobody guessed'))).toBe(true);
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
    const engine = makeEngine({ pointsGoal: 0 });
    const { drawer, word } = startTurn(engine);
    const guessers = ['a', 'b', 'c'].filter((id) => id !== drawer);
    for (const guesser of guessers) engine.guess(guesser, word);
    expect(engine.phase).toBe('roundEnd');
    expect(engine.lastRound?.guesses.length).toBe(2);
    // Drawer earns +15 per correct guesser and +30 when everyone guessed.
    expect(engine.players.get(drawer)?.score).toBe(60);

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

describe('room settings', () => {
  it('applies one validated snapshot for every field', () => {
    const engine = makeEngine();
    expect(engine.setSettings('b', { pointsGoal: 500 })).toHaveLength(0);
    engine.setSettings('a', { pointsGoal: 500, roundSeconds: 45, maxPlayers: 6, language: 'fr', password: 'secret42', categories: ['food'] });
    expect(engine.settings).toMatchObject({ pointsGoal: 500, roundSeconds: 45, maxPlayers: 6, language: 'fr', password: 'secret42', categories: ['food'] });
    const view = engine.snapshot('a');
    expect(view.settings.pointsGoal).toBe(500);
    expect(view.settings.roundSeconds).toBe(45);
    expect(view.hasPassword).toBe(true);
    // The password never leaves the server.
    expect(JSON.stringify(view)).not.toContain('secret42');

    engine.setSettings('a', { password: '' });
    expect(engine.settings.password).toBeUndefined();
    expect(engine.snapshot('a').hasPassword).toBe(false);
  });

  it('clamps out-of-range values and never drops below the current players', () => {
    const engine = makeEngine();
    engine.setSettings('a', { maxPlayers: 1, roundSeconds: 5, pointsGoal: 99_999 });
    expect(engine.settings.maxPlayers).toBe(3);
    expect(engine.settings.roundSeconds).toBe(30);
    expect(engine.settings.pointsGoal).toBe(7000);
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

  it('MD-04: masks the answer when an already-guessed player chats it', () => {
    const engine = makeEngine();
    const { drawer, word } = startTurn(engine);
    const [guesser, other] = ['a', 'b', 'c'].filter((id) => id !== drawer);
    engine.guess(guesser, word);
    expect(engine.players.get(guesser)?.guessed).toBe(true);
    expect(engine.players.get(other)?.guessed).toBe(false);
    const events = engine.chat(guesser, `psst, it is ${word}`);
    const message = events[0]?.type === 'chat' ? events[0].message : null;
    expect(message).not.toBeNull();
    expect(normalizeAnswer(message?.text ?? '')).not.toContain(normalizeAnswer(word));
    expect(message?.text).toContain('•');
    // Ordinary chat from a guessed player stays readable.
    const plain = engine.chat(guesser, 'nice drawing');
    const plainMessage = plain[0]?.type === 'chat' ? plain[0].message : null;
    expect(plainMessage?.text).toBe('nice drawing');
  });

  it('MD-04: never exposes custom words or the password in snapshots', () => {
    const engine = makeEngine({ customWords: ['secretcustomword'], password: 'roompass' });
    const { drawer } = startTurn(engine);
    for (const viewer of ['a', 'b', 'c', drawer, null]) {
      const snapshot = engine.snapshot(viewer);
      expect(snapshot.settings.customWords).toBeUndefined();
      expect(JSON.stringify(snapshot.settings)).not.toContain('secretcustomword');
      expect(JSON.stringify(snapshot.settings)).not.toContain('roompass');
    }
    // The pool itself is retained server-side for word selection/persistence.
    expect(engine.settings.customWords).toEqual(['secretcustomword']);
    expect(RoomEngine.deserialize(engine.serialize()).settings.customWords).toEqual(['secretcustomword']);
  });
});

describe('a room that empties ends its match', () => {
  it('ends the match when a kick leaves a single player', () => {
    const engine = makeEngine();
    engine.startGame('a', Date.now());
    engine.kick('a', 'b');
    expect(engine.phase).not.toBe('gameEnd');
    engine.kick('a', 'c');
    expect(engine.phase).toBe('gameEnd');
    expect(engine.messages.some((message) => message.text.includes('ending the match'))).toBe(true);
  });

  it('ends the match after the last other player stays away past the grace period', () => {
    const engine = makeEngine();
    let now = Date.now();
    engine.startGame('a', now);
    const host = engine.hostId;
    for (const id of ['a', 'b', 'c']) if (id !== host) engine.removePlayer(id, now);
    now += 1000;
    engine.tick(now); // starts the grace window
    expect(engine.phase).not.toBe('gameEnd');
    now += 21_000;
    engine.tick(now);
    expect(engine.phase).toBe('gameEnd');
  });
});

describe('permanent leave', () => {
  it('removes the player for good and hands over host immediately', () => {
    const engine = makeEngine();
    engine.leavePlayer('a', Date.now());
    expect(engine.players.has('a')).toBe(false);
    expect(engine.hostId).toBe('b');
    expect(engine.snapshot('b').players.map((player) => player.id)).not.toContain('a');
  });

  it('ends the round at once when the drawer leaves mid-turn', () => {
    const engine = makeEngine();
    const { drawer } = startTurn(engine);
    expect(engine.phase).toBe('drawing');
    engine.leavePlayer(drawer, Date.now());
    expect(engine.players.has(drawer)).toBe(false);
    expect(engine.phase).toBe('roundEnd');
    expect(engine.lastRound?.reason).toBe('drawer-left');
  });

  it('ends the match when a departure drops the room below the minimum', () => {
    const engine = new RoomEngine('TEST02', { ...DEFAULT_SETTINGS, language: 'en', categories: ['animals'] }, () => 0.42);
    engine.addPlayer('a', 'Alice', 'fox', { isHost: true });
    engine.addPlayer('b', 'Bob', 'owl');
    const now = Date.now();
    engine.startGame('a', now);
    const drawer = engine.drawerId as string;
    engine.chooseWord(drawer, engine.wordChoices[0], now + 1000);
    const other = drawer === 'a' ? 'b' : 'a';
    engine.leavePlayer(other, now + 2000);
    expect(engine.players.has(other)).toBe(false);
    expect(engine.phase).toBe('gameEnd');
  });

  it('keeps disconnect grace separate: removePlayer only marks disconnected mid-game', () => {
    const engine = makeEngine();
    startTurn(engine);
    const drawer = engine.drawerId as string;
    engine.removePlayer(drawer, Date.now());
    expect(engine.players.has(drawer)).toBe(true);
    expect(engine.players.get(drawer)?.connected).toBe(false);
  });
});


describe('MD-17/MD-22 drawing budgets and scoring caps', () => {
  it('caps strokes per turn and rejects duplicate stroke ids', () => {
    const engine = makeEngine();
    const { drawer } = startTurn(engine);
    const begin = (id: string) =>
      engine.beginStroke(drawer, { id, tool: 'pen', color: '#000000', width: 6, point: [0.1, 0.1] });
    expect(begin('stroke_000001')).toHaveLength(1);
    expect(begin('stroke_000001')).toHaveLength(0);
    for (let i = 2; i <= MAX_STROKES_PER_TURN; i++) begin(`stroke_${String(i).padStart(6, '0')}`);
    expect(engine.strokes).toHaveLength(MAX_STROKES_PER_TURN);
    expect(begin('stroke_overflow')).toHaveLength(0);
    // Undo frees budget again.
    engine.undoStroke(drawer);
    expect(begin('stroke_overflow')).toHaveLength(1);
  });

  it('truncates points at the per-stroke budget', () => {
    const engine = makeEngine();
    const { drawer } = startTurn(engine);
    engine.beginStroke(drawer, { id: 'stroke_points', tool: 'pen', color: '#000000', width: 6, point: [0, 0] });
    const batch = Array.from({ length: 128 }, () => 0.5);
    for (let i = 0; i < 200; i++) engine.addStrokePoints(drawer, 'stroke_points', batch);
    const stroke = engine.strokes.find((s) => s.id === 'stroke_points');
    expect(stroke).toBeDefined();
    expect((stroke?.points.length ?? 0) / 2).toBeLessThanOrEqual(MAX_POINTS_PER_STROKE);
    expect(engine.addStrokePoints(drawer, 'stroke_points', batch)).toHaveLength(0);
  });

  it('clamps host scoring settings to ranked caps', () => {
    const clamped = clampScoringSettings({
      ...DEFAULT_SETTINGS,
      guessPoints: [5000, 4000, -5, 300],
      drawerPerGuess: 500,
      drawerAllBonus: 1000,
    });
    expect(clamped.guessPoints).toEqual([500, 500, 0, 300]);
    expect(clamped.drawerPerGuess).toBe(50);
    expect(clamped.drawerAllBonus).toBe(100);

    const engine = makeEngine({ guessPoints: [9999], drawerPerGuess: 999, drawerAllBonus: 999 });
    expect(engine.settings.guessPoints).toEqual([500]);
    expect(engine.settings.drawerPerGuess).toBe(50);
    engine.setSettings('a', { guessPoints: [5000, 5000], drawerAllBonus: 5000 });
    expect(engine.settings.guessPoints).toEqual([500, 500]);
    expect(engine.settings.drawerAllBonus).toBe(100);
    // Defaults stay untouched.
    expect(makeEngine().settings.guessPoints).toBeUndefined();
  });
});
