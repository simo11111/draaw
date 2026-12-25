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

const DEFAULT_MUSIC_URL = 'https://www.youtube.com/watch?v=34Na4j8AVgA&t=60s';
const musicUrlFromEnv = clean(env.VITE_MUSIC_URL);

export const config = {
  supabaseUrl: clean(env.VITE_SUPABASE_URL),
  supabaseKey: clean(env.VITE_SUPABASE_PUBLISHABLE_KEY),
  apiBaseUrl: clean(env.VITE_API_BASE_URL),
  websocketUrl: clean(env.VITE_WEBSOCKET_URL),
  // Background music: an audio file URL, or a YouTube link (the owner's
  // Starboy track, starting at 1:00). Overridable with VITE_MUSIC_URL - note
  // that a stale VITE_MUSIC_URL in the hosting environment (an old mp3/file)
  // silently overrides the YouTube default, so the resolved source is logged.
  musicUrl: musicUrlFromEnv ?? DEFAULT_MUSIC_URL,
  appName: 'MIMO DRAW',
  supportEmail: clean(env.VITE_SUPPORT_EMAIL) ?? 'support@mimodraw.example',
} as const;

/** Which music source the built bundle resolved: "youtube", "file" or "pad". */
export const resolvedMusicSource: 'youtube' | 'file' | 'pad' = musicUrlFromEnv
  ? /(?:youtube\.com\/(?:watch\?[^#]*v=|embed\/|shorts\/|live\/)|youtu\.be\/)/.test(musicUrlFromEnv)
    ? 'youtube'
    : 'file'
  : 'youtube';

export const musicUrlIsDefault = !musicUrlFromEnv;
if (typeof console !== 'undefined') {
  console.info(
    `[MIMO music] resolved source: ${resolvedMusicSource}` +
      (resolvedMusicSource === 'youtube'
        ? musicUrlIsDefault
          ? ' (built-in Starboy default, VITE_MUSIC_URL unset)'
          : ' (VITE_MUSIC_URL)'
        : ' (VITE_MUSIC_URL overrides the YouTube default)'),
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
