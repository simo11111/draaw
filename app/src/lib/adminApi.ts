import { config } from '../config';
import { supabase } from './supabase';
import type { SystemSettings } from './social';

/**
 * Client for the Worker admin API. Every call carries the current Supabase
 * access token; the Worker (not this code) decides whether the caller is an
 * administrator. When no API is configured the calls return null and the
 * dashboard keeps its clearly-labelled demo data.
 */
export interface AdminOverview {
  users: number;
  matches: number;
  openReports: number;
  words: number;
  auditLogs: AuditRow[];
}

export interface AdminUserRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_seed: string | null;
  avatar_frame: string | null;
  country: string | null;
  role: 'player' | 'moderator' | 'admin';
  status: 'active' | 'suspended' | 'banned' | 'deleted';
  level: number;
  xp: number;
  points: number;
  created_at: string;
  email?: string | null;
  authProvider?: string | null;
  lastSignInAt?: string | null;
  reportCount?: number;
  openReports?: number;
  is_vip?: boolean;
  vip_until?: string | null;
}

export interface AdminReportRow {
  id: string;
  reporter_id: string;
  reported_user_id: string | null;
  room_code: string | null;
  reason: string;
  details: string | null;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  created_at: string;
  reporter?: { id: string; username: string; display_name: string } | null;
  reported?: { id: string; username: string; display_name: string } | null;
}

export interface AuditRow {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface AdminWordRow {
  id: string;
  word: string;
  language: string;
  difficulty: string;
  active: boolean;
  created_at: string;
  word_categories?: { slug: string; name_en: string } | null;
}

async function token(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T | null> {
  const base = config.apiBaseUrl?.replace(/\/+$/, '');
  if (!base) return null;
  const headers: Record<string, string> = { accept: 'application/json' };
  const accessToken = await token();
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  const response = await fetch(`${base}/admin${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  const body = text ? (JSON.parse(text) as unknown) : null;
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && 'message' in body
        ? String((body as { message: unknown }).message)
        : `Admin request failed (${response.status})`;
    throw new Error(message);
  }
  return body as T;
}

export const adminApi = {
  overview: () => call<AdminOverview>('/overview'),
  users: (search = '') => call<{ users: AdminUserRow[] }>(`/users?limit=100${search ? `&search=${encodeURIComponent(search)}` : ''}`),
  updateUser: (id: string, patch: { status?: AdminUserRow['status']; role?: AdminUserRow['role']; reason?: string; is_vip?: boolean; vip_until?: string | null }) =>
    call<{ ok: boolean }>(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }),
  reports: (status = '') => call<{ reports: AdminReportRow[] }>(`/reports${status ? `?status=${encodeURIComponent(status)}` : ''}`),
  updateReport: (id: string, status: 'reviewing' | 'resolved' | 'dismissed') =>
    call<{ ok: boolean }>(`/reports/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }),
  audit: () => call<{ logs: AuditRow[] }>('/audit'),
  words: (language = '') => call<{ words: AdminWordRow[] }>(`/words${language ? `?language=${encodeURIComponent(language)}` : ''}`),
  addWord: (word: { word: string; language: string; difficulty?: string; category_id?: string }) =>
    call<{ ok: boolean }>('/words', { method: 'POST', body: word }),
  updateWord: (id: string, patch: { active?: boolean; difficulty?: string; category_id?: string }) =>
    call<{ ok: boolean }>(`/words/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }),
  matches: () => call<{ matches: unknown[] }>('/matches'),
  settings: () => call<{ settings: SystemSettings }>('/settings'),
  updateSettings: (settings: Partial<SystemSettings>) =>
    call<{ settings: SystemSettings }>('/settings', { method: 'POST', body: { settings } }),
  purgeUser: (id: string) => call<{ ok: boolean }>(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  achievements: () => call<{ achievements: AdminAchievementRow[] }>('/achievements'),
  updateAchievement: (id: string, patch: { xp?: number; active?: boolean }) =>
    call<{ ok: boolean }>(`/achievements/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch }),
};

export interface AdminAchievementRow {
  id: string;
  title: string;
  description: string;
  icon: string;
  rarity: string;
  xp: number;
  color: string;
  active: boolean;
}
