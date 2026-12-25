/**
 * Central runtime configuration.
 *
 * Nothing here fakes a connection: when a value is missing the app runs in
 * local demo mode and the UI says so. Fill app/.env (see .env.example) to
 * connect your own Supabase project and Cloudflare room server.
 */
const env = import.meta.env;

function clean(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : undefined;
}

const LOCAL_MUSIC_URL = '/audio/theme.mp3';
const musicUrlFromEnv = clean(env.VITE_MUSIC_URL);
// Background music is always a plain audio file served by the app. Links to
// YouTube (or any other video page) are ignored so the retired iframe player
// cannot come back through an old hosting variable.
const envMusicIsVideoPage = musicUrlFromEnv ? /(?:youtube\.com|youtu\.be)/i.test(musicUrlFromEnv) : false;
export const defaultMusicUrl = LOCAL_MUSIC_URL;

export const config = {
  supabaseUrl: clean(env.VITE_SUPABASE_URL),
  supabaseKey: clean(env.VITE_SUPABASE_PUBLISHABLE_KEY),
  apiBaseUrl: clean(env.VITE_API_BASE_URL),
  websocketUrl: clean(env.VITE_WEBSOCKET_URL),
  // Background music loops the local file in public/audio/theme.mp3 through a
  // real <audio> element. VITE_MUSIC_URL may point at another audio file, but
  // a video link is never used.
  musicUrl: musicUrlFromEnv && !envMusicIsVideoPage ? musicUrlFromEnv : LOCAL_MUSIC_URL,
  appName: 'MIMO DRAW',
  supportEmail: clean(env.VITE_SUPPORT_EMAIL) ?? 'support@mimodraw.example',
} as const;

/** Music is always played as a file (there is no iframe/YouTube source any more). */
export const resolvedMusicSource = 'file' as const;

if (typeof console !== 'undefined') {
  console.info(
    `[MIMO music] resolved source: file (${config.musicUrl})` +
      (envMusicIsVideoPage ? ' - video link in VITE_MUSIC_URL ignored' : ''),
  );
}

/**
 * True when a Supabase key is a server secret (`sb_secret_...` or a legacy
 * service_role JWT). Such a key must never be shipped to the browser.
 */
export function isServerSupabaseKey(key: string | undefined): boolean {
  if (!key) return false;
  if (key.startsWith('sb_secret_')) return true;
  if (key.startsWith('sb_publishable_')) return false;
  const parts = key.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload?.role === 'service_role';
  } catch {
    return false;
  }
}

export const supabaseKeyIsServerSecret = isServerSupabaseKey(config.supabaseKey);
export const isSupabaseConfigured = Boolean(
  config.supabaseUrl && config.supabaseKey && !supabaseKeyIsServerSecret,
);
export const isRealtimeConfigured = Boolean(config.websocketUrl);

export interface MissingConfig {
  key: string;
  neededFor: string;
}

export function missingConfig(): MissingConfig[] {
  const missing: MissingConfig[] = [];
  if (!config.supabaseUrl) missing.push({ key: 'VITE_SUPABASE_URL', neededFor: 'accounts, saved profiles and rankings' });
  if (!config.supabaseKey) {
    missing.push({ key: 'VITE_SUPABASE_PUBLISHABLE_KEY', neededFor: 'accounts, saved profiles and rankings' });
  } else if (supabaseKeyIsServerSecret) {
    missing.push({
      key: 'VITE_SUPABASE_PUBLISHABLE_KEY',
      neededFor: 'a browser-safe publishable key - the configured key is a server secret and is ignored',
    });
  }
  if (!config.websocketUrl) missing.push({ key: 'VITE_WEBSOCKET_URL', neededFor: 'live multiplayer rooms' });
  if (!config.apiBaseUrl) missing.push({ key: 'VITE_API_BASE_URL', neededFor: 'server-side room and admin requests' });
  return missing;
}

export function configReport(): string {
  const missing = missingConfig();
  if (!missing.length) return 'All external services are configured.';
  return [
    isSupabaseConfigured
      ? 'Supabase is connected for accounts, profiles and rankings.'
      : 'Accounts, profiles and rankings run in local demo mode.',
    isRealtimeConfigured ? 'Live multiplayer rooms are configured.' : 'Rooms run in practice mode with labelled bots.',
    'Still needed:',
    ...missing.map((m) => `- ${m.key} (for ${m.neededFor})`),
  ].join('\n');
}
