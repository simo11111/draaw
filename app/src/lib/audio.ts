/**
 * Tiny synthesized game sounds - no audio files, no external service.
 * Every effect is a short Web Audio envelope, so the whole soundscape costs
 * nothing to download and obeys the player's sound setting and group volumes.
 */
export type SoundGroup = 'game' | 'social' | 'tools';

export type SoundName =
  | 'join'
  | 'leave'
  | 'invite'
  | 'chat'
  | 'correct'
  | 'wrong'
  | 'close'
  | 'roundStart'
  | 'turnChange'
  | 'tick'
  | 'roundEnd'
  | 'gameWin'
  | 'gameLose'
  | 'fill'
  | 'undo'
  | 'clear';

export const SOUND_GROUPS: { id: SoundGroup; label: string; description: string }[] = [
  { id: 'game', label: 'Game feedback', description: 'Guesses, hints, round starts and results' },
  { id: 'social', label: 'Social', description: 'Players joining, invites and chat' },
  { id: 'tools', label: 'Drawing tools', description: 'Fill bucket, undo and clear' },
];

export const SOUND_GROUP: Record<SoundName, SoundGroup> = {
  join: 'social',
  leave: 'social',
  invite: 'social',
  chat: 'social',
  correct: 'game',
  wrong: 'game',
  close: 'game',
  roundStart: 'game',
  turnChange: 'game',
  tick: 'game',
  roundEnd: 'game',
  gameWin: 'game',
  gameLose: 'game',
  fill: 'tools',
  undo: 'tools',
  clear: 'tools',
};

export type SoundVolumes = Record<SoundGroup, number>;

export const DEFAULT_SOUND_VOLUMES: SoundVolumes = { game: 0.8, social: 0.6, tools: 0.5 };

/** Clamped group volume for one effect (0 when the group is muted). */
export function volumeForSound(name: SoundName, volumes: SoundVolumes = DEFAULT_SOUND_VOLUMES): number {
  const value = volumes[SOUND_GROUP[name]] ?? DEFAULT_SOUND_VOLUMES[SOUND_GROUP[name]];
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!context) context = new Ctor();
  if (context.state === 'suspended') void context.resume();
  return context;
}

/**
 * Called from the first real tap/key press. Browsers keep the audio context
 * suspended until a user gesture, so every later effect would stay silent.
 */
export function unlockAudio(): void {
  try {
    const ac = audioContext();
    if (!ac) return;
    if (ac.state === 'suspended') void ac.resume();
    // One silent sample is enough to satisfy iOS Safari.
    const buffer = ac.createBuffer(1, 1, 22_050);
    const source = ac.createBufferSource();
    source.buffer = buffer;
    source.connect(ac.destination);
    source.start(0);
  } catch {
    /* audio is a nice-to-have; never break the game for it */
  }
}

/** Installs the one-time audio unlock listeners. Returns a cleanup function. */
export function installAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  const events = ['pointerdown', 'touchstart', 'keydown'] as const;
  const handler = () => {
    unlockAudio();
    for (const event of events) window.removeEventListener(event, handler);
  };
  for (const event of events) window.addEventListener(event, handler, { passive: true });
  return () => {
    for (const event of events) window.removeEventListener(event, handler);
  };
}

interface ToneOptions {
  freq: number;
  start: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  endFreq?: number;
}

function tone(ac: AudioContext, out: AudioNode, { freq, start, duration, type = 'sine', gain = 0.04, endFreq }: ToneOptions): void {
  const at = ac.currentTime + start;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), at + duration);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(amp).connect(out);
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

function notes(ac: AudioContext, out: AudioNode, freqs: number[], step: number, duration: number, type: OscillatorType, gain: number): void {
  freqs.forEach((freq, index) => tone(ac, out, { freq, start: index * step, duration, type, gain }));
}

const SOUNDS: Record<SoundName, (ac: AudioContext, out: AudioNode) => void> = {
  join: (ac, out) => notes(ac, out, [392, 523], 0.09, 0.14, 'triangle', 0.03),
  leave: (ac, out) => notes(ac, out, [392, 294], 0.09, 0.16, 'triangle', 0.022),
  invite: (ac, out) => notes(ac, out, [660, 880, 990], 0.07, 0.14, 'sine', 0.03),
  chat: (ac, out) => tone(ac, out, { freq: 640, start: 0, duration: 0.05, type: 'sine', gain: 0.012 }),
  correct: (ac, out) => notes(ac, out, [523, 659, 784], 0.08, 0.18, 'sine', 0.045),
  wrong: (ac, out) => tone(ac, out, { freq: 190, start: 0, duration: 0.24, type: 'sawtooth', gain: 0.02, endFreq: 120 }),
  close: (ac, out) => notes(ac, out, [440, 554], 0.1, 0.12, 'sine', 0.028),
  roundStart: (ac, out) => notes(ac, out, [392, 523, 659], 0.07, 0.16, 'triangle', 0.032),
  turnChange: (ac, out) => notes(ac, out, [523, 440], 0.1, 0.14, 'triangle', 0.026),
  tick: (ac, out) => tone(ac, out, { freq: 880, start: 0, duration: 0.055, type: 'square', gain: 0.012 }),
  roundEnd: (ac, out) => notes(ac, out, [660, 523, 392], 0.1, 0.18, 'triangle', 0.032),
  gameWin: (ac, out) => notes(ac, out, [523, 659, 784, 1046], 0.11, 0.26, 'triangle', 0.04),
  gameLose: (ac, out) => notes(ac, out, [392, 349, 294], 0.12, 0.24, 'sine', 0.03),
  fill: (ac, out) => tone(ac, out, { freq: 300, start: 0, duration: 0.16, type: 'sine', gain: 0.028, endFreq: 620 }),
  undo: (ac, out) => tone(ac, out, { freq: 520, start: 0, duration: 0.12, type: 'triangle', gain: 0.022, endFreq: 300 }),
  clear: (ac, out) => tone(ac, out, { freq: 700, start: 0, duration: 0.2, type: 'sawtooth', gain: 0.014, endFreq: 180 }),
};

/**
 * Plays a short effect unless the player muted sound. The group volume is
 * applied on top of each effect's own gain.
 */
export function playSound(name: SoundName, enabled = true, volumes: SoundVolumes = DEFAULT_SOUND_VOLUMES): void {
  if (!enabled) return;
  const groupVolume = volumeForSound(name, volumes);
  if (groupVolume <= 0) return;
  try {
    const ac = audioContext();
    if (!ac) return;
    const master = ac.createGain();
    master.gain.value = Math.max(0.0001, groupVolume);
    master.connect(ac.destination);
    SOUNDS[name](ac, master);
  } catch {
    /* audio is a nice-to-have; never break the game for it */
  }
}
