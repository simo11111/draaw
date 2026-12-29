/**
 * Tiny synthesized game sounds - no audio files, no external service.
 * Every effect is a short Web Audio envelope, so the whole soundscape costs
 * nothing to download and obeys the player's sound setting and group volumes.
 */
export type SoundGroup = 'game' | 'social' | 'tools' | 'ambient';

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
  | 'achievement'
  | 'vipJoin'
  | 'vipJoinFanfare'
  | 'vipJoinSparkle'
  | 'vipJoinDrums'
  | 'vipJoinMagic'
  | 'vipJoinAnime'
  | 'vipJoinHero'
  | 'vipJoinTaiko'
  | 'vipJoinOrchestra'
  | 'vipJoinPhoenix'
  | 'vipInvite'
  | 'clear';

export const SOUND_GROUPS: { id: SoundGroup; label: string; description: string }[] = [
  { id: 'game', label: 'Game feedback', description: 'Guesses, hints, round starts and results' },
  { id: 'social', label: 'Social', description: 'Players joining, invites and chat' },
  { id: 'tools', label: 'Drawing tools', description: 'Fill bucket, undo and clear' },
  { id: 'ambient', label: 'Ambient', description: 'The soft background pad in rooms and the lobby' },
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
  achievement: 'game',
  vipJoin: 'social',
  vipJoinFanfare: 'social',
  vipJoinSparkle: 'social',
  vipJoinDrums: 'social',
  vipJoinMagic: 'social',
  vipJoinAnime: 'social',
  vipJoinHero: 'social',
  vipJoinTaiko: 'social',
  vipJoinOrchestra: 'social',
  vipJoinPhoenix: 'social',
  vipInvite: 'social',
  clear: 'tools',
};

export type SoundVolumes = Record<SoundGroup, number>;

export const DEFAULT_SOUND_VOLUMES: SoundVolumes = { game: 0.8, social: 0.6, tools: 0.5, ambient: 0.35 };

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
  // iOS Safari uses the non-standard 'interrupted' state after calls/lock.
  if (context.state === 'suspended' || (context.state as string) === 'interrupted') void context.resume();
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
    const resumed = ac.state === 'suspended' || (ac.state as string) === 'interrupted' ? ac.resume() : Promise.resolve();
    // One silent sample is enough to satisfy iOS Safari.
    const buffer = ac.createBuffer(1, 1, 22_050);
    const source = ac.createBufferSource();
    source.buffer = buffer;
    source.connect(ac.destination);
    source.start(0);
    // A page that asked for ambient before the first tap can start it now.
    if (ambientRequest) {
      void resumed.then(() => {
        if (ambientRequest) ensureAmbient(ac, ambientRequest.volume);
      }).catch(() => {});
    }
    // A music file that was blocked before the first tap can start now.
    void resumed.then(() => {
      retryBlockedMusic();
    }).catch(() => {});
  } catch {
    /* audio is a nice-to-have; never break the game for it */
  }
}

/**
 * Installs the audio unlock listeners, which stay in place until the audio
 * context is running AND no music is still blocked waiting for a first tap or
 * retrying after a load error. Returns a cleanup function.
 */
export function installAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  const events = ['pointerdown', 'touchend', 'click', 'keydown'] as const;
  const handler = () => {
    // MD-29: keep listening for the page lifetime (passive, cheap). A track
    // can fail long after the first unlock removed these listeners, and the
    // "tap anywhere to retry" toast must actually reach retryBlockedMusic.
    if (context?.state === 'running' && !musicWantsRetry()) return;
    unlockAudio();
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
  filterFreq?: number;
}

function tone(ac: AudioContext, out: AudioNode, { freq, start, duration, type = 'sine', gain = 0.04, endFreq, filterFreq }: ToneOptions): void {
  const at = ac.currentTime + start;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), at + duration);
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), at + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  if (filterFreq) {
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    osc.connect(filter).connect(amp).connect(out);
  } else {
    osc.connect(amp).connect(out);
  }
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

let noiseBuffer: AudioBuffer | null = null;

function noiseBurst(ac: AudioContext, out: AudioNode, opts: { start: number; duration: number; gain?: number; freq: number; type?: BiquadFilterType }): void {
  if (!noiseBuffer) {
    noiseBuffer = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const at = ac.currentTime + opts.start;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  const filter = ac.createBiquadFilter();
  filter.type = opts.type ?? 'highpass';
  filter.frequency.value = opts.freq;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, opts.gain ?? 0.02), at + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + opts.duration);
  src.connect(filter).connect(amp).connect(out);
  src.start(at);
  src.stop(at + opts.duration + 0.02);
}

/** Bell-like tone: fundamental plus inharmonic partials with long decay. */
function bell(ac: AudioContext, out: AudioNode, freq: number, start: number, duration: number, gain = 0.035): void {
  tone(ac, out, { freq, start, duration, type: 'sine', gain });
  tone(ac, out, { freq: freq * 2.76, start, duration: duration * 0.55, type: 'sine', gain: gain * 0.35 });
  tone(ac, out, { freq: freq * 5.4, start, duration: duration * 0.3, type: 'sine', gain: gain * 0.14 });
}

/** Brass-ish tone: detuned saw pair through a lowpass. */
function brass(ac: AudioContext, out: AudioNode, freq: number, start: number, duration: number, gain = 0.024): void {
  tone(ac, out, { freq, start, duration, type: 'sawtooth', gain, filterFreq: 1200 });
  tone(ac, out, { freq: freq * 1.007, start, duration, type: 'sawtooth', gain: gain * 0.7, filterFreq: 1200 });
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
  achievement: (ac, out) => notes(ac, out, [523.25, 659.25, 783.99, 1046.5], 0.09, 0.3, 'triangle', 0.045),
  vipJoin: (ac, out) => {
    // Royal Entry: war-drum timpani rolls into a brass chord stab with a string pad.
    [0, 0.14, 0.28, 0.44].forEach((start, i) => {
      tone(ac, out, { freq: 110 - i * 8, start, duration: 0.22, type: 'sine', gain: 0.07, endFreq: 48 });
      noiseBurst(ac, out, { start, duration: 0.06, gain: 0.016, freq: 1500, type: 'bandpass' });
    });
    [523.25, 659.25, 783.99].forEach((freq) => brass(ac, out, freq, 0.5, 1.3, 0.02));
    [261.63, 329.63, 392, 523.25].forEach((freq) => tone(ac, out, { freq, start: 0.52, duration: 1.5, type: 'sawtooth', gain: 0.011, filterFreq: 1900 }));
    noiseBurst(ac, out, { start: 0.5, duration: 0.4, gain: 0.008, freq: 6000 });
  },
  vipJoinFanfare: (ac, out) => {
    // Victory Horns: heroic horn melody over timpani, ending in a full chord.
    [392, 392, 523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => brass(ac, out, freq, i * 0.11, 0.46, 0.024));
    [0, 0.22, 0.44, 0.66].forEach((start) => tone(ac, out, { freq: 98, start, duration: 0.2, type: 'sine', gain: 0.06, endFreq: 46 }));
    [523.25, 659.25, 783.99, 1046.5].forEach((freq) => brass(ac, out, freq, 0.78, 1.45, 0.017));
    [261.63, 329.63, 392].forEach((freq) => tone(ac, out, { freq, start: 0.8, duration: 1.5, type: 'sawtooth', gain: 0.012, filterFreq: 1700 }));
    noiseBurst(ac, out, { start: 0.78, duration: 0.3, gain: 0.009, freq: 5600 });
  },
  vipJoinSparkle: (ac, out) => {
    // Crystal Storm: fast harp-run over a trembling string pad, sparse crystal pings.
    [1567.98, 1760, 2093, 2349.3, 2637, 3135.96, 3520, 4186].forEach((freq, i) => {
      tone(ac, out, { freq, start: i * 0.05, duration: 0.3, type: 'triangle', gain: 0.026, filterFreq: 6000 });
      if (i % 2 === 1) noiseBurst(ac, out, { start: i * 0.05, duration: 0.09, gain: 0.007, freq: 8200 });
    });
    [523.25, 659.25, 783.99, 1046.5].forEach((freq) => tone(ac, out, { freq, start: 0.3, duration: 1.4, type: 'sawtooth', gain: 0.009, filterFreq: 2100 }));
    [2793.83, 3520].forEach((freq, i) => bell(ac, out, freq, 0.55 + i * 0.18, 0.9, 0.016));
  },
  vipJoinDrums: (ac, out) => {
    [0, 0.17, 0.34, 0.52, 0.78].forEach((start, i) => {
      tone(ac, out, { freq: i === 4 ? 130 : 95, start, duration: i === 4 ? 0.5 : 0.17, type: 'sine', gain: i === 4 ? 0.11 : 0.075, endFreq: 42 });
      noiseBurst(ac, out, { start, duration: 0.07, gain: 0.02, freq: 1600, type: 'bandpass' });
    });
    [196, 261.63, 329.63, 392].forEach((freq, i) => brass(ac, out, freq, i * 0.13, 0.5, 0.022));
    [392, 523.25, 659.25, 783.99].forEach((freq) => tone(ac, out, { freq, start: 0.56, duration: 1.3, type: 'triangle', gain: 0.02 }));
  },
  vipJoinMagic: (ac, out) => {
    // Harp glissando + shimmering noise tail.
    [1318.5, 1567.98, 1760, 2093, 2349.3, 2637, 3135.96, 3520, 4186].forEach((freq, i) => {
      tone(ac, out, { freq, start: i * 0.055, duration: 0.4, type: 'triangle', gain: 0.028, filterFreq: 5200 });
      tone(ac, out, { freq: freq * 2, start: i * 0.055, duration: 0.2, type: 'sine', gain: 0.007 });
    });
    [1046.5, 1318.5, 1567.98, 2093].forEach((freq, i) => bell(ac, out, freq, 0.42 + i * 0.09, 1.3, 0.016));
    noiseBurst(ac, out, { start: 0.45, duration: 1.1, gain: 0.005, freq: 6500 });
  },
  vipJoinAnime: (ac, out) => {
    // Anime-OP entrance: synth arpeggio, filtered lead, sub bass, hats, sparkle tail.
    notes(ac, out, [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98], 0.07, 0.4, 'triangle', 0.03);
    [1046.5, 1174.66, 1318.5, 1567.98, 2093].forEach((freq, i) => {
      tone(ac, out, { freq, start: 0.4 + i * 0.11, duration: 0.55, type: 'square', gain: 0.015, filterFreq: 2600 });
      noiseBurst(ac, out, { start: 0.4 + i * 0.11, duration: 0.06, gain: 0.008, freq: 7500 });
    });
    tone(ac, out, { freq: 130.81, start: 0.4, duration: 1.4, type: 'sawtooth', gain: 0.02, filterFreq: 500 });
    [261.63, 329.63, 392, 523.25].forEach((freq) => tone(ac, out, { freq, start: 0.42, duration: 1.5, type: 'triangle', gain: 0.016 }));
    [3135.96, 3520, 4186].forEach((freq, i) => bell(ac, out, freq, 0.85 + i * 0.12, 0.7, 0.016));
  },
  vipJoinHero: (ac, out) => {
    // Power-up riser into an impact chord with a shimmer tail.
    tone(ac, out, { freq: 180, start: 0, duration: 0.55, type: 'sawtooth', gain: 0.026, endFreq: 920, filterFreq: 3200 });
    noiseBurst(ac, out, { start: 0.1, duration: 0.45, gain: 0.008, freq: 3000 });
    tone(ac, out, { freq: 65, start: 0.52, duration: 0.55, type: 'sine', gain: 0.09, endFreq: 38 });
    noiseBurst(ac, out, { start: 0.52, duration: 0.22, gain: 0.03, freq: 900, type: 'bandpass' });
    [130.81, 196, 261.63].forEach((freq) => brass(ac, out, freq, 0.52, 1.3, 0.02));
    [392, 523.25].forEach((freq) => tone(ac, out, { freq, start: 0.52, duration: 1.35, type: 'triangle', gain: 0.024 }));
    [1567.98, 2093, 2637].forEach((freq, i) => bell(ac, out, freq, 0.72 + i * 0.13, 0.8, 0.02));
  },
  vipJoinTaiko: (ac, out) => {
    // Festival taiko: accelerating deep hits, stick clicks, one huge final blow.
    const hits: Array<[number, number, number]> = [[0, 82, 0.13], [0.16, 96, 0.13], [0.32, 82, 0.13], [0.48, 110, 0.16], [0.68, 82, 0.13], [0.84, 96, 0.13], [1.04, 72, 0.85]];
    hits.forEach(([start, freq, dur], i) => {
      tone(ac, out, { freq, start, duration: dur, type: 'sine', gain: i === hits.length - 1 ? 0.14 : 0.09, endFreq: 38 });
      noiseBurst(ac, out, { start, duration: 0.07, gain: 0.022, freq: 1400, type: 'bandpass' });
    });
    [196, 261.63].forEach((freq) => brass(ac, out, freq, 1.04, 1.1, 0.018));
  },
  vipJoinOrchestra: (ac, out) => {
    // Full orchestra swell: strings rising through a chord progression, timpani, brass crown.
    const chords: number[][] = [[261.63, 329.63, 392], [220, 261.63, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66]];
    chords.forEach((chord, ci) => {
      chord.forEach((freq) => {
        tone(ac, out, { freq, start: ci * 0.34, duration: 0.62, type: 'sawtooth', gain: 0.012, filterFreq: 2000 });
        tone(ac, out, { freq: freq * 1.006, start: ci * 0.34, duration: 0.62, type: 'sawtooth', gain: 0.009, filterFreq: 2000 });
      });
    });
    [0, 0.34, 0.68, 1.02].forEach((start) => tone(ac, out, { freq: 98, start, duration: 0.3, type: 'sine', gain: 0.055, endFreq: 44 }));
    [523.25, 659.25, 783.99, 1046.5].forEach((freq) => brass(ac, out, freq, 1.36, 1.5, 0.02));
    noiseBurst(ac, out, { start: 1.36, duration: 0.5, gain: 0.007, freq: 6400 });
  },
  vipJoinPhoenix: (ac, out) => {
    // Phoenix rising: octave sweep with fire noise into a blazing major chord.
    tone(ac, out, { freq: 392, start: 0, duration: 0.7, type: 'sawtooth', gain: 0.018, endFreq: 1567.98, filterFreq: 3000 });
    noiseBurst(ac, out, { start: 0.05, duration: 0.65, gain: 0.012, freq: 2600, type: 'bandpass' });
    tone(ac, out, { freq: 65, start: 0.68, duration: 0.5, type: 'sine', gain: 0.08, endFreq: 36 });
    [523.25, 659.25, 783.99, 1046.5].forEach((freq) => brass(ac, out, freq, 0.68, 1.4, 0.021));
    [261.63, 329.63, 392].forEach((freq) => tone(ac, out, { freq, start: 0.7, duration: 1.45, type: 'triangle', gain: 0.016 }));
    [2093, 2637, 3135.96].forEach((freq, i) => bell(ac, out, freq, 0.95 + i * 0.14, 0.8, 0.016));
  },
  vipInvite: (ac, out) => notes(ac, out, [1046.5, 1318.5, 1567.98, 2093, 2637], 0.08, 0.4, 'triangle', 0.04),
  fill: (ac, out) => tone(ac, out, { freq: 300, start: 0, duration: 0.16, type: 'sine', gain: 0.028, endFreq: 620 }),
  undo: (ac, out) => tone(ac, out, { freq: 520, start: 0, duration: 0.12, type: 'triangle', gain: 0.022, endFreq: 300 }),
  clear: (ac, out) => tone(ac, out, { freq: 700, start: 0, duration: 0.2, type: 'sawtooth', gain: 0.014, endFreq: 180 }),
};

/** Master output level (0..1) applied to every sound and the music track. */
let masterVolume = 1;

/**
 * Plays a short effect unless the player muted sound. The group volume is
 * applied on top of each effect's own gain.
 */
/** VIP room-entry sound choices (stored on the profile as `vip_entry_sound`). */
export type VipJoinSoundId = 'chime' | 'fanfare' | 'sparkle' | 'drums' | 'magic' | 'anime' | 'hero' | 'taiko' | 'orchestra' | 'phoenix';

export const VIP_JOIN_SOUNDS: Record<VipJoinSoundId, SoundName> = {
  chime: 'vipJoin',
  fanfare: 'vipJoinFanfare',
  sparkle: 'vipJoinSparkle',
  drums: 'vipJoinDrums',
  magic: 'vipJoinMagic',
  anime: 'vipJoinAnime',
  hero: 'vipJoinHero',
  taiko: 'vipJoinTaiko',
  orchestra: 'vipJoinOrchestra',
  phoenix: 'vipJoinPhoenix',
};

/** Plays the entry sound a VIP player picked for their room arrivals. */
export function playVipJoinSound(id: string | undefined | null, enabled = true, volumes: SoundVolumes = DEFAULT_SOUND_VOLUMES): void {
  const sound = VIP_JOIN_SOUNDS[id as VipJoinSoundId] ?? 'vipJoin';
  playSound(sound, enabled, volumes);
}

export function playSound(name: SoundName, enabled = true, volumes: SoundVolumes = DEFAULT_SOUND_VOLUMES): void {
  if (!enabled || masterVolume <= 0) return;
  const groupVolume = volumeForSound(name, volumes);
  if (groupVolume <= 0) return;
  try {
    const ac = audioContext();
    if (!ac) return;
    const master = ac.createGain();
    master.gain.value = Math.max(0.0001, groupVolume * masterVolume);
    master.connect(ac.destination);
    SOUNDS[name](ac, master);
  } catch {
    /* audio is a nice-to-have; never break the game for it */
  }
}

// ---------------------------------------------------------------- ambient pad

interface AmbientNode {
  gain: GainNode;
  stop: () => void;
}

let ambient: AmbientNode | null = null;
/** What the current page wants to hear; kept so the first tap can start it. */
let ambientRequest: { volume: number } | null = null;

const MUSIC_LEVEL = 0.18;
const BEAT = 0.42;
/** A minor pentatonic phrase; 0 is a rest. */
const MELODY = [440, 0, 523.25, 587.33, 659.25, 0, 587.33, 523.25, 392, 0, 440, 523.25, 440, 0, 0, 0];

/**
 * A very quiet three-voice pad with a slow filter sweep. No audio file, so it
 * loops forever without a seam and costs nothing to download.
 */
function buildAmbient(ac: AudioContext, volume: number): AmbientNode {
  const master = ac.createGain();
  master.gain.setValueAtTime(0.0001, ac.currentTime);
  master.connect(ac.destination);
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 520;
  filter.Q.value = 0.6;
  filter.connect(master);
  const oscillators: OscillatorNode[] = [];
  const voices: { freq: number; type: OscillatorType; level: number; detune: number }[] = [
    { freq: 110, type: 'sine', level: 0.5, detune: -4 },
    { freq: 164.81, type: 'sine', level: 0.3, detune: 3 },
    { freq: 220, type: 'triangle', level: 0.1, detune: 0 },
  ];
  for (const voice of voices) {
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = voice.type;
    osc.frequency.value = voice.freq;
    osc.detune.value = voice.detune;
    amp.gain.value = voice.level;
    osc.connect(amp).connect(filter);
    osc.start();
    oscillators.push(osc);
  }
  const lfo = ac.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = ac.createGain();
  lfoGain.gain.value = 160;
  lfo.connect(lfoGain).connect(filter.frequency);
  lfo.start();
  master.gain.exponentialRampToValueAtTime(Math.max(0.0001, MUSIC_LEVEL * volume), ac.currentTime + 2);

  // A soft original loop: one note per beat, scheduled slightly ahead.
  let step = 0;
  let next = ac.currentTime + 0.1;
  const schedule = () => {
    if (ac.state !== 'running') return;
    if (next < ac.currentTime) next = ac.currentTime + 0.1;
    while (next < ac.currentTime + 2) {
      const freq = MELODY[step % MELODY.length];
      if (freq) tone(ac, master, { freq, start: next - ac.currentTime, duration: BEAT * 1.6, type: 'triangle', gain: 0.45 });
      next += BEAT;
      step += 1;
    }
  };
  schedule();
  const timer = setInterval(schedule, 500);

  return {
    gain: master,
    stop: () => {
      clearInterval(timer);
      try {
        const now = ac.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
        for (const osc of oscillators) osc.stop(now + 1);
        lfo.stop(now + 1);
      } catch {
        /* already stopped */
      }
    },
  };
}

function ensureAmbient(ac: AudioContext, volume: number): void {
  if (volume <= 0) {
    stopAmbient();
    return;
  }
  if (!ambient) {
    ambient = buildAmbient(ac, volume);
    return;
  }
  ambient.gain.gain.setTargetAtTime(Math.max(0.0001, MUSIC_LEVEL * volume), ac.currentTime, 0.5);
}

/**
 * Starts or retunes the looping ambient sound (room and lobby). It respects
 * the master mute and the ambient volume group, and only sounds after the
 * first tap: `unlockAudio` starts the pending pad once the browser allows it.
 */
export function setAmbient(enabled: boolean, volumes: SoundVolumes = DEFAULT_SOUND_VOLUMES): void {
  const volume = Math.max(0, Math.min(1, volumes.ambient ?? 0));
  if (!enabled || volume <= 0 || masterVolume <= 0) {
    stopAmbient();
    return;
  }
  const ac = audioContext();
  if (!ac) return;
  ambientRequest = { volume };
  if (ac.state === 'running') ensureAmbient(ac, volume * masterVolume);
}

/** Fades the ambient pad out and forgets it (called when leaving a page). */
export function stopAmbient(): void {
  ambientRequest = null;
  ambient?.stop();
  ambient = null;
}

// ---------------------------------------------------------------- background music loop

/**
 * Background music is always a plain looping audio file (the local
 * /audio/theme.mp3 by default). Iframes and external players were removed.
 */
export const MUSIC_SOURCE = 'file' as const;

export type MusicSource = { kind: 'file'; src: string };

/** Any non-empty source is treated as an audio file URL; empty means no track. */
export function parseMusicSource(src: string | null | undefined): MusicSource | null {
  if (!src) return null;
  const clean = src.trim();
  if (!clean) return null;
  return { kind: 'file', src: clean };
}

export interface MusicStatus {
  source: 'file' | 'pad' | 'none';
  playing: boolean;
  failed: boolean;
}

let musicAudio: HTMLAudioElement | null = null;
/** A track the browser refused to autoplay until the next user gesture. */
let musicPending: { src: string; volume: number } | null = null;
/** What setMusic last asked to play, so the volume can be retuned in place. */
let musicCurrent: { src: string; volume: number } | null = null;
/** Signature of the active source ("file:<src>" or "pad"). */
let musicKey: string | null = null;
let musicFailed = false;
let lastFailureNotice = 0;

/** Sets the master output level (0..1) for effects, pad and music file. */
export function setMasterVolume(value: number): void {
  masterVolume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
  if (musicAudio && musicCurrent) {
    musicAudio.volume = Math.max(0, Math.min(1, musicCurrent.volume * masterVolume));
  }
  if (ambient && ambientRequest) {
    try {
      ambient.gain.gain.setTargetAtTime(
        Math.max(0.0001, MUSIC_LEVEL * ambientRequest.volume * masterVolume),
        ambient.gain.context.currentTime,
        0.3,
      );
    } catch {
      /* pad retunes on next setMusic */
    }
  }
}
const musicFailureListeners = new Set<(failed: boolean) => void>();

/**
 * Subscribes to real load/playback failures (missing file, decode error...).
 * An autoplay refusal is NOT a failure: it waits silently for the first tap.
 */
export function onMusicFailure(listener: (failed: boolean) => void): () => void {
  musicFailureListeners.add(listener);
  return () => {
    musicFailureListeners.delete(listener);
  };
}

function setMusicFailed(failed: boolean, notify = true): void {
  const changed = musicFailed !== failed;
  musicFailed = failed;
  if (!notify || !changed || !failed) return;
  // Do not stack identical toasts while the browser retries every tap.
  const now = Date.now();
  if (now - lastFailureNotice < 4000) return;
  lastFailureNotice = now;
  for (const listener of musicFailureListeners) {
    try {
      listener(true);
    } catch {
      /* a listener must never break playback */
    }
  }
}

/** True while a blocked/failed track still needs a later user gesture. */
export function musicWantsRetry(): boolean {
  return Boolean(musicPending) || musicFailed;
}

export function getMusicStatus(): MusicStatus {
  if (musicFailed) return { source: 'file', playing: false, failed: true };
  if (musicAudio) return { source: 'file', playing: !musicAudio.paused, failed: false };
  if (ambientRequest) return { source: 'pad', playing: Boolean(ambient), failed: false };
  return { source: 'none', playing: false, failed: false };
}

function detachMusicAudio(): void {
  const audio = musicAudio;
  musicAudio = null;
  if (!audio) return;
  audio.onerror = null;
  audio.onplaying = null;
  try {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  } catch {
    /* already stopped */
  }
}

function requestPlay(audio: HTMLAudioElement, src: string, volume: number): void {
  try {
    const result = audio.play();
    if (result && typeof result.catch === 'function') {
      void result.catch((error: unknown) => {
        if (musicAudio !== audio) return;
        const name = (error as { name?: string } | null)?.name;
        // Autoplay refusal: stay silent and wait for a gesture. Any other
        // rejection (unsupported source, decode error...) is a real failure.
        if (name === 'NotAllowedError' || name === 'AbortError') {
          musicPending = { src, volume };
        } else {
          setMusicFailed(true);
        }
      });
    }
  } catch {
    musicPending = { src, volume };
  }
}

function startFileMusic(src: string, volume: number): void {
  detachMusicAudio();
  musicPending = null;
  setMusicFailed(false, false);
  musicCurrent = { src, volume };
  const audio = new Audio();
  audio.loop = true;
  // MD-15/29: metadata only until play() actually starts, so a blocked
  // autoplay does not download the whole track on mobile data.
  audio.preload = 'metadata';
  audio.volume = Math.max(0, Math.min(1, volume * masterVolume));
  audio.src = src;
  musicAudio = audio;
  audio.onerror = () => {
    if (musicAudio !== audio) return;
    musicPending = null;
    setMusicFailed(true);
  };
  audio.onplaying = () => {
    if (musicAudio !== audio) return;
    musicPending = null;
    if (musicFailed) setMusicFailed(false, false);
  };
  requestPlay(audio, src, volume * masterVolume);
}

/**
 * Starts, stops or retunes the looping background music. Respects master mute
 * and the ambient volume group. Playback that the browser blocks before the
 * first tap waits for `unlockAudio` instead of failing. When no source is
 * configured at all, the quiet synthesized pad is the deliberate fallback.
 */
export function setMusic(enabled: boolean, volumes: SoundVolumes = DEFAULT_SOUND_VOLUMES, src: string | null = null): void {
  const rawVolume = Math.max(0, Math.min(1, volumes.ambient ?? 0));
  const volume = rawVolume * masterVolume;
  if (!enabled || rawVolume <= 0 || masterVolume <= 0) {
    stopMusic();
    return;
  }
  const source = parseMusicSource(src);
  const key = source ? `file:${source.src}` : 'pad';
  // Restart guard: settings/volume objects get new identities on unrelated
  // saves, and the app effect re-runs setMusic with the same source. Never
  // restart unchanged music - just retune the volume in place.
  if (key === musicKey && (musicCurrent || ambientRequest)) {
    if (musicCurrent) {
      musicCurrent.volume = rawVolume;
      if (musicAudio) musicAudio.volume = volume;
      if (musicPending) musicPending.volume = rawVolume;
      // MD-29: same-source setMusic must revive a failed/paused element,
      // not early-return leaving music dead until reload.
      if (musicFailed || (musicAudio?.paused && !musicPending)) retryBlockedMusic();
    }
    if (ambientRequest) setAmbient(true, volumes);
    return;
  }
  stopMusic();
  if (source) {
    musicKey = key;
    startFileMusic(source.src, rawVolume);
    return;
  }
  musicKey = 'pad';
  setAmbient(true, volumes);
}

export function stopMusic(): void {
  musicKey = null;
  musicCurrent = null;
  musicPending = null;
  setMusicFailed(false, false);
  detachMusicAudio();
  stopAmbient();
}

/**
 * Retries music that was blocked by the autoplay policy (or failed to load)
 * once a user gesture has unlocked audio. Called by `unlockAudio`.
 */
export function retryBlockedMusic(): void {
  const current = musicCurrent;
  const audio = musicAudio;
  if (!current || !audio) return;
  if (musicFailed) {
    setMusicFailed(false, false);
    try {
      audio.load();
    } catch {
      /* ignore */
    }
    musicPending = { src: current.src, volume: current.volume };
  }
  if (musicPending) requestPlay(audio, musicPending.src, musicPending.volume * masterVolume);
  else if (audio.paused) requestPlay(audio, current.src, current.volume * masterVolume);
}
