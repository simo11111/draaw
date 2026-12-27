-- 0016_system_settings.sql
-- Additive: admin-editable system settings (key/value JSON), a soft-delete
-- account status, and seeded defaults. Applied by the repo owner tooling;
-- safe to run more than once.

alter type public.account_status add value if not exists 'deleted';

create table if not exists public.system_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

alter table public.system_settings enable row level security;

drop policy if exists "system settings readable" on public.system_settings;
create policy "system settings readable" on public.system_settings for select
  to anon, authenticated
  using (true);

revoke all on public.system_settings from anon, authenticated;
grant select on public.system_settings to anon, authenticated;

insert into public.system_settings (key, value) values
  ('default_round_seconds', '80'::jsonb),
  ('default_points_goal', '4000'::jsonb),
  ('default_max_players', '20'::jsonb),
  ('guess_points', '[300,200,150,100,50]'::jsonb),
  ('drawer_per_guess', '15'::jsonb),
  ('drawer_all_bonus', '30'::jsonb),
  ('choosing_seconds', '12'::jsonb),
  ('round_end_seconds', '6'::jsonb),
  ('host_grace_seconds', '30'::jsonb),
  ('chat_enabled', 'true'::jsonb),
  ('dm_enabled', 'true'::jsonb),
  ('reports_enabled', 'true'::jsonb),
  ('registrations_open', 'true'::jsonb),
  ('maintenance_mode', 'false'::jsonb),
  ('announcement_enabled', 'false'::jsonb),
  ('announcement_text', '""'::jsonb)
on conflict (key) do nothing;
