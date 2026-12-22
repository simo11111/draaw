/**
 * Tiny synthesized game sounds - no audio files, no external service.
 * Every effect is a short Web Audio envelope, so the whole soundscape costs
 * nothing to download and obeys the player's "Sound effects" setting.
 */
export type SoundName = 'join' | 'correct' | 'wrong' | 'roundEnd' | 'gameEnd' | 'warning';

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

interface ToneOptions {
  freq: number;
  start: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  endFreq?: number;
}

function tone(ac: AudioContext, { freq, start, duration, type = 'sine', gain = 0.04, endFreq }: ToneOptions): void {
  const at = ac.currentTime + start;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, at + duration);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(amp).connect(ac.destination);
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

const SOUNDS: Record<SoundName, (ac: AudioContext) => void> = {
  join: (ac) => {
    tone(ac, { freq: 440, start: 0, duration: 0.12, type: 'triangle', gain: 0.03 });
    tone(ac, { freq: 660, start: 0.1, duration: 0.16, type: 'triangle', gain: 0.03 });
  },
  correct: (ac) => {
    [523, 659, 784].forEach((freq, index) =>
      tone(ac, { freq, start: index * 0.08, duration: 0.18, gain: 0.045 }),
    );
  },
  wrong: (ac) => {
    tone(ac, { freq: 190, start: 0, duration: 0.24, type: 'sawtooth', gain: 0.02, endFreq: 120 });
  },
  roundEnd: (ac) => {
    [660, 523, 392].forEach((freq, index) =>
      tone(ac, { freq, start: index * 0.1, duration: 0.2, type: 'triangle', gain: 0.035 }),
    );
  },
  gameEnd: (ac) => {
    [523, 659, 784, 1046].forEach((freq, index) =>
      tone(ac, { freq, start: index * 0.12, duration: 0.3, type: 'triangle', gain: 0.04 }),
    );
  },
  warning: (ac) => {
    tone(ac, { freq: 880, start: 0, duration: 0.06, type: 'square', gain: 0.015 });
  },
};

/** Plays a short effect unless the player muted game sounds. */
export function playSound(name: SoundName, enabled = true): void {
  if (!enabled) return;
  try {
    const ac = audioContext();
    if (ac) SOUNDS[name](ac);
  } catch {
    /* audio is a nice-to-have; never break the game for it */
  }
}
