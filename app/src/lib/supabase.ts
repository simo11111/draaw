import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config, isSupabaseConfigured } from '../config';

/**
 * The publishable (anon) key is safe in the browser; RLS policies protect the
 * data. The service-role key must never be shipped to the client - the
 * Cloudflare Worker holds it as a server-side secret.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(config.supabaseUrl as string, config.supabaseKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export interface CloudProfile {
  id: string;
  username: string;
  display_name: string;
  avatar: string;
  country: string | null;
  bio: string | null;
  xp: number;
  level: number;
  points: number;
}

export async function fetchCloudProfile(userId: string): Promise<CloudProfile | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error) return null;
  return data as CloudProfile | null;
}

export async function fetchLeaderboard(limit = 25) {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('rankings')
    .select('*, profiles(username, display_name, avatar, level)')
    .order('points', { ascending: false })
    .limit(limit);
  if (error) return null;
  return data;
}

export async function saveCloudProfile(profile: Partial<CloudProfile> & { id: string }) {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { id, ...patch } = profile;
  const { error } = await supabase.from('profiles').update(patch).eq('id', id);
  return { error: error?.message ?? null };
}

export async function signInWithEmail(email: string, password: string) {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return { error: error?.message ?? null };
}

export async function signUpWithEmail(email: string, password: string, username: string) {
  if (!supabase) return { error: 'Supabase is not configured yet.' };
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { username } },
  });
  return { error: error?.message ?? null };
}

export async function signOutCloud() {
  if (!supabase) return;
  await supabase.auth.signOut();
}
