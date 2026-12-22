import { RoomEngine } from './engine';
import type { EngineEvent, Language, RoomSettings, WordCategory } from './types';
import { wordPool } from './words';

export interface PracticeOptions {
  playerId: string;
  playerName: string;
  avatar: string;
  rounds: number;
  roundSeconds: number;
  language: Language;
  categories: WordCategory[];
}

interface Bot {
  id: string;
  name: string;
  avatar: string;
  skill: number;
  nextGuessAt: number;
  attempts: number;
  nextChatAt: number;
}

const BOT_NAMES = ['Nova', 'Pixie', 'Kito', 'Lumi', 'Zaid', 'Mina'];
const BOT_AVATARS = ['fox', 'owl', 'ghost', 'robot', 'cat', 'blob'];
const WRONG_GUESSES = ['a house?', 'is it a fruit?', 'hmm... a star', 'no idea yet', 'looks like a boat'];

/**
 * A single-player practice room. The bots are clearly labelled computer
 * opponents: they never pretend to be remote humans, and the engine still
 * validates every guess. Real multiplayer runs through the WebSocket room.
 */
export class PracticeRoom {
  engine: RoomEngine;
  humanId: string;
  bots: Bot[] = [];
  private started = false;

  constructor(opts: PracticeOptions) {
    const settings: RoomSettings = {
      name: 'Practice sketchpad',
      isPublic: false,
      maxPlayers: 8,
      rounds: opts.rounds,
      roundSeconds: opts.roundSeconds,
      pointsGoal: 0,
      language: opts.language,
      categories: opts.categories,
    };
    this.engine = new RoomEngine('PRACTICE', settings);
    this.humanId = opts.playerId;
    this.engine.addPlayer(opts.playerId, opts.playerName, opts.avatar, { isHost: true });
    const count = 3;
    for (let i = 0; i < count; i++) {
      const id = `bot-${i + 1}`;
      const name = BOT_NAMES[i % BOT_NAMES.length];
      this.engine.addPlayer(id, name, BOT_AVATARS[i % BOT_AVATARS.length], { isBot: true });
      this.bots.push({
        id,
        name,
        avatar: BOT_AVATARS[i % BOT_AVATARS.length],
        skill: 0.55 + i * 0.12,
        nextGuessAt: 0,
        attempts: 0,
        nextChatAt: 0,
      });
    }
  }

  start(now = Date.now()): EngineEvent[] {
    if (this.started) return [];
    this.started = true;
    return this.engine.startGame(this.humanId, now);
  }

  tick(now = Date.now()): EngineEvent[] {
    const events = this.engine.tick(now);
    const { phase, drawerId } = this.engine;
    if (phase === 'drawing' && drawerId === this.humanId) {
      for (const bot of this.bots) {
        const player = this.engine.players.get(bot.id);
        if (!player || player.guessed) continue;
        if (!bot.nextGuessAt) {
          const wait = (6 + Math.random() * 22) * 1000;
          bot.nextGuessAt = now + wait;
          bot.nextChatAt = now + 4000 + Math.random() * 12000;
        }
        if (bot.nextChatAt && now >= bot.nextChatAt) {
          bot.nextChatAt = now + 9000 + Math.random() * 16000;
          if (Math.random() < 0.5) {
            const emoji = ['❤️', '😂', '👏', '🔥'][Math.floor(Math.random() * 4)];
            events.push(...this.engine.reaction(bot.id, emoji));
          } else {
            const lines = ['nice lines!', 'i know this one', 'wait... hmm', 'the colours!', 'so close'];
            events.push(...this.engine.chat(bot.id, lines[Math.floor(Math.random() * lines.length)], now));
          }
        }
        if (now >= bot.nextGuessAt) {
          bot.attempts++;
          const willGuess = Math.random() < bot.skill || bot.attempts > 2;
          if (willGuess && this.engine.word) {
            events.push(...this.engine.guess(bot.id, this.engine.word, now));
            bot.nextGuessAt = 0;
          } else {
            const wrong = WRONG_GUESSES[Math.floor(Math.random() * WRONG_GUESSES.length)];
            events.push(...this.engine.guess(bot.id, wrong, now));
            bot.nextGuessAt = now + 7000 + Math.random() * 8000;
          }
        }
      }
    } else if (phase !== 'drawing') {
      for (const bot of this.bots) {
        bot.nextGuessAt = 0;
        bot.attempts = 0;
      }
    }
    return events;
  }

  choices(): string[] {
    const pool = wordPool(this.engine.settings.language, this.engine.settings.categories);
    return this.engine.wordChoices.length ? this.engine.wordChoices : pool.slice(0, 3).map((w) => w.word);
  }
}
