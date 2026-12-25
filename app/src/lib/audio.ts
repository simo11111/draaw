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
    const resumed = ac.state === 'suspended' ? ac.resume() : Promise.resolve();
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
 * context is running AND no music is still blocked waiting for a first tap.
 * (Removing them as soon as the context runs left YouTube playback with no
 * gesture left to retry on, so the track never started in production.)
 * Returns a cleanup function.
 */
export function installAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  const events = ['pointerdown', 'touchend', 'click', 'keydown'] as const;
  const handler = () => {
    unlockAudio();
    if (context?.state === 'running' && !musicWantsRetry()) {
      for (const event of events) window.removeEventListener(event, handler);
    }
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
  achievement: (ac, out) => notes(ac, out, [523.25, 659.25, 783.99, 1046.5], 0.09, 0.3, 'triangle', 0.045),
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
  if (!enabled || volume <= 0) {
    stopAmbient();
    return;
  }
  const ac = audioContext();
  if (!ac) return;
  ambientRequest = { volume };
  if (ac.state === 'running') ensureAmbient(ac, volume);
}

/** Fades the ambient pad out and forgets it (called when leaving a page). */
export function stopAmbient(): void {
  ambientRequest = null;
  ambient?.stop();
  ambient = null;
}

// ---------------------------------------------------------------- background music loop

/** Where the background track starts when its link carries no offset. */
export const MUSIC_START_SECONDS = 60;

export type MusicSource =
  | { kind: 'youtube'; videoId: string; startSeconds: number }
  | { kind: 'file'; src: string };

/** Classifies a configured music source: YouTube link, audio file, or none. */
export function parseMusicSource(src: string | null | undefined): MusicSource | null {
  if (!src) return null;
  const clean = src.trim();
  if (!clean) return null;
  const match = clean.match(/(?:youtube\.com\/(?:watch\?[^#]*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,20})/);
  if (match) {
    const t = clean.match(/[?&](?:t|start)=(\d+)s?\b/);
    return { kind: 'youtube', videoId: match[1], startSeconds: t ? Number(t[1]) : MUSIC_START_SECONDS };
  }
  return { kind: 'file', src: clean };
}

interface YtPlayerLike {
  playVideo: () => void;
  pauseVideo: () => void;
  loadVideoById: (args: { videoId: string; startSeconds?: number }) => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
}

interface YtNamespace {
  Player: new (
    targetId: string,
    options: {
      width: string;
      height: string;
      videoId: string;
      host?: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady: () => void;
        onStateChange: (event: { data: number }) => void;
        onError: (event: { data: number }) => void;
      };
    },
  ) => YtPlayerLike;
}

let musicAudio: HTMLAudioElement | null = null;
/** A file track the browser blocked until the first user tap; retried once the
 * audio context is running. */
let musicPending: { src: string; volume: number } | null = null;

let ytPlayer: YtPlayerLike | null = null;
let ytReady = false;
let ytWrap: HTMLDivElement | null = null;
let ytApiPromise: Promise<void> | null = null;
let ytPending: { videoId: string; volume: number; startSeconds: number } | null = null;
let ytCurrentId: string | null = null;
let ytVolumes: SoundVolumes | null = null;
/** Last raw player state (1 = playing, 0 = ended, 2 = paused, 3 = buffering). */
let ytState: number | null = null;
/** Set when the embed/API failed (for example errors 101/150: embedding off). */
let ytFailed = false;
let ytErrorCode: number | null = null;
let ytFailedBadge: HTMLButtonElement | null = null;
/** Signature of what setMusic last started: "kind:id" or "pad" (never restarts on repeats). */
let musicKey: string | null = null;

export interface MusicStatus {
  source: 'youtube' | 'file' | 'pad' | 'none';
  playing: boolean;
  failed: boolean;
  errorCode: number | null;
}

/** True while a blocked track still needs a later user gesture to start. */
export function musicWantsRetry(): boolean {
  if (musicPending) return true;
  return Boolean(ytPending && !ytFailed && ytState !== 1);
}

export function getMusicStatus(): MusicStatus {
  if (ytFailed) return { source: 'youtube', playing: false, failed: true, errorCode: ytErrorCode };
  if (ytPending) return { source: 'youtube', playing: ytState === 1, failed: false, errorCode: null };
  if (musicAudio) return { source: 'file', playing: !musicAudio.paused, failed: false, errorCode: null };
  if (ambientRequest) return { source: 'pad', playing: Boolean(ambient), failed: false, errorCode: null };
  return { source: 'none', playing: false, failed: false, errorCode: null };
}

function hideFailedBadge(): void {
  if (ytFailedBadge) ytFailedBadge.style.display = 'none';
}

function showFailedBadge(code: number | null): void {
  ytFailed = true;
  ytErrorCode = code;
  if (ytWrap) ytWrap.style.display = 'block';
  if (ytFailedBadge) {
    ytFailedBadge.style.display = 'flex';
    const hint = code === 101 || code === 150
      ? 'embedding blocked for this video'
      : code === 153 ? 'player configuration error'
      : code === 100 ? 'video not found'
      : code === 2 ? 'invalid parameter'
      : code === 5 ? 'HTML5 player error'
      : 'playback error';
    ytFailedBadge.textContent = code
      ? `Music failed (${code}: ${hint}) - tap to retry`
      : 'Music failed (network/load) - tap to retry';
    ytFailedBadge.title = `Music error ${code ?? 'unknown'}: ${hint}. If embedding is blocked, set VITE_MUSIC_URL to an embeddable YouTube link or a direct audio file.`;
  }
}

function removeYtGestureRetry(): void {
  if (typeof window === 'undefined') return;
  window.removeEventListener('pointerdown', ytGestureRetry);
  window.removeEventListener('click', ytGestureRetry);
  window.removeEventListener('keydown', ytGestureRetry);
}

/**
 * Browsers refuse unmuted playback that was not requested inside a direct
 * user-gesture handler, so an effect-driven playVideo() is usually blocked.
 * Keep asking on every later tap/key press until the player reports PLAYING
 * (state 1 via onStateChange) - the visible mini-player's own Play button
 * remains as a manual fallback while it is on screen.
 */
function ytGestureRetry(): void {
  if (!ytPending || ytFailed || ytState === 1) return;
  if (ytPlayer && ytReady) applyYtPending();
  else void loadYouTubeApi().then(() => applyYtPending()).catch(() => {});
}

function installYtGestureRetry(): void {
  if (typeof window === 'undefined') return;
  removeYtGestureRetry();
  window.addEventListener('pointerdown', ytGestureRetry, { passive: true });
  window.addEventListener('click', ytGestureRetry);
  window.addEventListener('keydown', ytGestureRetry);
}

function ensureMusicWrap(): HTMLDivElement {
  if (ytWrap) return ytWrap;
  if (!document.getElementById('mimo-music-style')) {
    const style = document.createElement('style');
    style.id = 'mimo-music-style';
    style.textContent =
      '#mimo-music-wrap{position:fixed;left:12px;bottom:84px;width:132px;aspect-ratio:16/9;z-index:60;border-radius:10px;overflow:hidden;background:#000;box-shadow:0 4px 16px rgba(0,0,0,.55)}' +
      '#mimo-music-wrap iframe{width:100%;height:100%;border:0;display:block}' +
      '#mimo-music-failed{position:absolute;inset:0;display:none;align-items:center;justify-content:center;text-align:center;padding:6px;background:rgba(16,9,12,.92);color:#F8F2F3;font:600 11px/1.35 system-ui,sans-serif;cursor:pointer;border:0;width:100%}' +
      '@media(min-width:1024px){#mimo-music-wrap{bottom:16px}}';
    document.head.appendChild(style);
  }
  ytWrap = document.createElement('div');
  ytWrap.id = 'mimo-music-wrap';
  ytWrap.title = 'MIMO DRAW music';
  const target = document.createElement('div');
  target.id = 'mimo-music-target';
  ytWrap.appendChild(target);
  // Small, honest failure state: tapping it is the player's deliberate retry.
  ytFailedBadge = document.createElement('button');
  ytFailedBadge.id = 'mimo-music-failed';
  ytFailedBadge.type = 'button';
  ytFailedBadge.textContent = '♪ Music failed — tap to retry';
  ytFailedBadge.addEventListener('click', () => {
    ytFailed = false;
    ytErrorCode = null;
    hideFailedBadge();
    // Deliberate (never silent) fallback: the synthesized pad, or a fresh play try.
    if (ytPending && ytPlayer && ytReady) {
      try { ytPlayer.playVideo(); } catch { /* player gone */ }
    } else if (ytVolumes) {
      musicKey = 'pad';
      setAmbient(true, ytVolumes);
    }
  });
  ytWrap.appendChild(ytFailedBadge);
  ytWrap.style.display = 'none';
  document.body.appendChild(ytWrap);
  return ytWrap;
}

function loadYouTubeApi(): Promise<void> {
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise<void>((resolve, reject) => {
    const win = window as unknown as { YT?: YtNamespace; onYouTubeIframeAPIReady?: () => void };
    if (win.YT?.Player) {
      resolve();
      return;
    }
    const previous = win.onYouTubeIframeAPIReady;
    win.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => reject(new Error('YouTube API failed to load'));
    document.head.appendChild(script);
  });
  return ytApiPromise;
}

function applyYtPending(): void {
  if (!ytPlayer || !ytReady || !ytPending) return;
  try {
    if (ytWrap) ytWrap.style.display = 'block';
    ytPlayer.setVolume(Math.round(Math.max(0, Math.min(1, ytPending.volume)) * 100));
    if (ytCurrentId !== ytPending.videoId) {
      ytCurrentId = ytPending.videoId;
      ytPlayer.loadVideoById({ videoId: ytPending.videoId, startSeconds: ytPending.startSeconds });
      return;
    }
    ytPlayer.playVideo();
  } catch {
    /* player not ready yet; the first tap retries */
  }
}

function stopOtherMusic(): void {
  if (musicAudio) {
    try {
      musicAudio.pause();
      musicAudio.src = '';
    } catch {
      /* already stopped */
    }
    musicAudio = null;
  }
  musicPending = null;
  stopAmbient();
}

function startYouTubeMusic(videoId: string, volume: number, startSeconds: number): void {
  stopOtherMusic();
  ytFailed = false;
  ytErrorCode = null;
  ytState = null;
  hideFailedBadge();
  ytPending = { videoId, volume, startSeconds };
  ensureMusicWrap();
  // Keep the mini-player visible so its own Play button works as the fallback
  // whenever autoplay was refused.
  if (ytWrap) ytWrap.style.display = 'block';
  installYtGestureRetry();
  console.info(`[MIMO music] YouTube source resolved: video=${videoId} start=${startSeconds}s volume=${Math.round(volume * 100)}%`);
  void loadYouTubeApi()
    .then(() => {
      const win = window as unknown as { YT?: YtNamespace };
      if (!win.YT) throw new Error('YouTube API unavailable');
      if (ytPlayer && ytReady) {
        applyYtPending();
        return;
      }
      if (ytPlayer) return; // constructing; onReady applies the pending track
      ytCurrentId = videoId;
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      ytPlayer = new win.YT.Player('mimo-music-target', {
        width: '100%',
        height: '100%',
        videoId,
        playerVars: {
          start: startSeconds,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          enablejsapi: 1,
          ...(origin && origin !== 'null' ? { origin, widget_referrer: origin } : {}),
        },
        events: {
          onReady: () => {
            ytReady = true;
            applyYtPending();
          },
          onStateChange: (event) => {
            ytState = event.data;
            if (event.data === 1) {
              // Actually playing: the gesture retries can stop now.
              ytFailed = false;
              hideFailedBadge();
              removeYtGestureRetry();
            }
            // Ended: loop from the requested offset, not from the beginning.
            if (event.data === 0 && ytPlayer && ytPending) {
              try {
                ytPlayer.seekTo(ytPending.startSeconds, true);
                ytPlayer.playVideo();
              } catch {
                /* already stopped */
              }
            }
          },
          onError: (event) => {
            const code = typeof event?.data === 'number' ? event.data : null;
            const hint = code === 101 || code === 150
              ? 'embedding is disabled for this video'
              : code === 100 ? 'video not found' : code === 2 ? 'invalid parameter' : 'player error';
            console.error(`[MIMO music] YouTube error ${code ?? 'unknown'} (${hint}); not falling back silently`, code);
            showFailedBadge(code);
          },
        },
      });
    })
    .catch((error) => {
      console.error('[MIMO music] YouTube API failed to load; not falling back silently', error);
      showFailedBadge(null);
    });
}

function startFileMusic(src: string, volume: number): void {
  stopOtherMusic();
  ytPending = null;
  removeYtGestureRetry();
  if (ytPlayer) {
    try { ytPlayer.pauseVideo(); } catch { /* player gone */ }
  }
  if (ytWrap) ytWrap.style.display = 'none';
  musicAudio = new Audio(src);
  musicAudio.loop = true;
  musicAudio.volume = volume;
  musicAudio.muted = false;
  try {
    const promise = musicAudio.play();
    if (promise !== undefined) {
      void promise.catch(() => {
        // Blocked by the browser's autoplay policy until the first tap.
        musicPending = { src, volume };
      });
    }
  } catch {
    musicPending = { src, volume };
  }
}

/**
 * Starts or retunes the continuous background music for the lobby and the
 * game room. When a music file URL is configured (VITE_MUSIC_URL / the owner's
 * Starboy track) it loops that file; otherwise it keeps the synthesized
 * placeholder pad. It respects the master mute, the music toggle and the
 * ambient volume group, and only plays after the first tap.
 */
export function setMusic(enabled: boolean, volumes: SoundVolumes, src: string | null = null): void {
  ytVolumes = volumes;
  if (!enabled) {
    musicKey = null;
    stopMusic();
    return;
  }
  const volume = Math.max(0, Math.min(1, volumes.ambient ?? 0));
  if (volume <= 0) {
    musicKey = null;
    stopMusic();
    return;
  }
  const source = parseMusicSource(src);
  const key = source?.kind === 'youtube'
    ? `youtube:${source.videoId}`
    : source?.kind === 'file' ? `file:${source.src}` : 'pad';
  // Restart guard: settings/volume objects get new identities on unrelated
  // saves, and the app effect re-runs setMusic with the same source. Never
  // restart unchanged music - just retune the volume in place.
  if (key === musicKey && (ytPending || musicAudio || ambientRequest)) {
    if (ytPending) {
      ytPending.volume = volume;
      try { ytPlayer?.setVolume(Math.round(volume * 100)); } catch { /* not ready */ }
    }
    if (musicAudio) musicAudio.volume = volume;
    if (ambientRequest) setAmbient(true, volumes);
    return;
  }
  musicKey = key;
  stopMusic();
  if (source?.kind === 'youtube') {
    startYouTubeMusic(source.videoId, volume, source.startSeconds);
    return;
  }
  if (source?.kind === 'file') {
    startFileMusic(source.src, volume);
    return;
  }
  // Deliberate synthesized-pad fallback when no source is configured at all.
  setAmbient(true, volumes);
}

export function stopMusic(): void {
  if (musicAudio) {
    try {
      musicAudio.pause();
      musicAudio.src = '';
    } catch {
      /* already stopped */
    }
    musicAudio = null;
  }
  musicPending = null;
  ytPending = null;
  ytState = null;
  ytFailed = false;
  ytErrorCode = null;
  hideFailedBadge();
  removeYtGestureRetry();
  if (ytPlayer) {
    try {
      ytPlayer.pauseVideo();
    } catch {
      /* player already gone */
    }
  }
  if (ytWrap) ytWrap.style.display = 'none';
  stopAmbient();
}

/** Call once the audio context is running: retries any music that was blocked
 * by the browser's autoplay policy before the first tap. */
export function retryBlockedMusic(): void {
  applyYtPending();
  if (!musicPending) return;
  const { src, volume } = musicPending;
  musicPending = null;
  startFileMusic(src, volume);
}
