import { readFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Static pins for Phase 2+ DB remediation (MD-05/06/22/23/26/35/39/40).
// No database is contacted; these guard the exact protections in the SQL.
const read = (name: string) =>
  readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8').toLowerCase();
const m34 = read('0034_auth_and_social_write_lockdown.sql');
const m35 = read('0035_privacy_and_lookup.sql');
const m36 = read('0036_match_result_and_rankings.sql');
const m37 = read('0037_indexes_settings_storage.sql');

describe('MD-05/06/26 migration 0034', () => {
  it('hardens handle_new_user and enforces registrations_open', () => {
    expect(m34).toContain('registrations_closed');
    expect(m34).toContain('unique_violation');
    expect(m34).toContain('left(base, 20)');
    expect(m34).toContain('nullif(trim(');
  });
  it('revokes direct social writes, keeps select', () => {
    for (const t of ['friendships', 'friend_requests', 'room_invites']) {
      expect(m34).toContain(`revoke insert, update, delete on public.${t} from anon, authenticated`);
      expect(m34).toContain(`grant select on public.${t} to authenticated`);
    }
    expect(m34).toContain("old.status <> 'pending'");
  });
  it('reports column grant + avatar checks + VIP trigger coverage', () => {
    expect(m34).toContain('grant insert (reporter_id, reported_user_id, room_code, reason, details)');
    expect(m34).toContain('profiles_avatar_url_https');
    expect(m34).toContain('profiles_avatar_config_size');
    expect(m34).toContain('new.is_vip is distinct from old.is_vip');
    expect(m34).toContain('new.vip_entry_sound is distinct from old.vip_entry_sound');
  });
});

describe('MD-23 migration 0035 privacy + lookup', () => {
  it('privacy predicate guards stats/achievements/rankings/match players', () => {
    expect(m35).toContain('function public.can_view_profile');
    expect(m35).toContain('can_view_profile(user_id)');
    expect(m35).toContain("p.privacy <> 'private'");
  });
  it('lookup is prefix-only, escaped and capped', () => {
    expect(m35).toContain("ilike q.t || '%'");
    expect(m35).not.toContain("ilike '%' ||");
    expect(m35).toContain('[1:50]');
  });
});

describe('MD-22 migration 0036 match result + rankings', () => {
  it('period-keys rankings and backfills legacy', () => {
    expect(m36).toContain('add column if not exists period_key');
    expect(m36).toContain("period_key = 'legacy'");
    expect(m36).toContain('rankings_period_key_unique');
    expect(m36).toContain("'iyyy-\"w\"iw'");
  });
  it('validates, dedupes, clamps and recomputes places', () => {
    expect(m36).toContain('distinct on (user_id)');
    expect(m36).toContain('row_number() over (order by score desc');
    expect(m36).toContain('least(100000, greatest(0,');
    expect(m36).toContain('unknown player in match result');
    expect(m36).toMatch(/revoke all on function public\.apply_match_result/);
    expect(m36).toContain('to service_role');
  });
});

describe('MD-35/39/40 migration 0037 + package', () => {
  it('indexes, settings allowlist, raster-only avatars', () => {
    expect(m37).toContain('create extension if not exists pg_trgm');
    expect(m37).toContain('dm_receiver_unread_idx');
    expect(m37).toContain('revoke all on public.system_settings from anon, authenticated');
    expect(m37).toContain('grant select (key, value) on public.system_settings to authenticated');
    expect(m37).toContain("array['image/png', 'image/jpeg', 'image/webp']");
  });
  it('remediation package is complete and copies match canonical migrations', () => {
    const pkg = new URL('../../MIMO_DRAW_SUPABASE_REMEDIATION/', import.meta.url);
    for (const f of ['README.md', '00_pre_checks.sql', '99_post_checks.sql',
      'OPENCODE_SUPABASE_EXECUTION_GUIDE.md',
      'migrations/0033_phase1_rls_and_word_secrecy.sql',
      'migrations/0034_auth_and_social_write_lockdown.sql',
      'migrations/0035_privacy_and_lookup.sql',
      'migrations/0036_match_result_and_rankings.sql',
      'migrations/0037_indexes_settings_storage.sql',
      'rollback/0034_rollback.sql']) {
      expect(existsSync(new URL(f, pkg)), f).toBe(true);
    }
    const canonical = readFileSync(new URL('../supabase/migrations/0036_match_result_and_rankings.sql', import.meta.url), 'utf8');
    const copy = readFileSync(new URL('migrations/0036_match_result_and_rankings.sql', pkg), 'utf8');
    expect(copy).toBe(canonical);
    expect(existsSync(new URL('../../OPENCODE_SUPABASE_EXECUTION_GUIDE.md', import.meta.url))).toBe(true);
  });
});
