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

export const config = {
  supabaseUrl: clean(env.VITE_SUPABASE_URL),
  supabaseKey: clean(env.VITE_SUPABASE_PUBLISHABLE_KEY),
  apiBaseUrl: clean(env.VITE_API_BASE_URL),
  websocketUrl: clean(env.VITE_WEBSOCKET_URL),
  appName: 'MIMO DRAW',
  supportEmail: clean(env.VITE_SUPPORT_EMAIL) ?? 'support@mimodraw.example',
} as const;

export const isSupabaseConfigured = Boolean(config.supabaseUrl && config.supabaseKey);
export const isRealtimeConfigured = Boolean(config.websocketUrl);

export interface MissingConfig {
  key: string;
  neededFor: string;
}

export function missingConfig(): MissingConfig[] {
  const missing: MissingConfig[] = [];
  if (!config.supabaseUrl) missing.push({ key: 'VITE_SUPABASE_URL', neededFor: 'accounts, saved profiles and rankings' });
  if (!config.supabaseKey) missing.push({ key: 'VITE_SUPABASE_PUBLISHABLE_KEY', neededFor: 'accounts, saved profiles and rankings' });
  if (!config.websocketUrl) missing.push({ key: 'VITE_WEBSOCKET_URL', neededFor: 'live multiplayer rooms' });
  if (!config.apiBaseUrl) missing.push({ key: 'VITE_API_BASE_URL', neededFor: 'server-side room and admin requests' });
  return missing;
}

export function configReport(): string {
  const missing = missingConfig();
  if (!missing.length) return 'All external services are configured.';
  return [
    'Running in local demo mode. Still needed:',
    ...missing.map((m) => `- ${m.key} (for ${m.neededFor})`),
  ].join('\n');
}
