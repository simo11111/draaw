-- 0017_vip_and_more_settings.sql
-- Additive: VIP columns on profiles, more system settings (XP curve, rate
-- limits, VIP feature switch), and a settings-driven level trigger.

alter table public.profiles add column if not exists is_vip boolean not null default false;
alter table public.profiles add column if not exists vip_until timestamptz;

insert into public.system_settings (key, value) values
  ('xp_base', '500'::jsonb),
  ('xp_exponent', '1.35'::jsonb),
  ('join_rate_per_min', '5'::jsonb),
  ('chat_rate_per_10s', '8'::jsonb),
  ('stroke_rate_per_10s', '300'::jsonb),
  ('empty_room_grace_seconds', '20'::jsonb),
  ('presence_stale_seconds', '55'::jsonb),
  ('invite_ttl_minutes', '10'::jsonb),
  ('report_cooldown_seconds', '10'::jsonb),
  ('maintenance_text', '""'::jsonb),
  ('vip_enabled', 'true'::jsonb)
on conflict (key) do nothing;

create or replace function public.profiles_level_from_xp()
returns trigger
language plpgsql
as $$
declare
  v_base double precision;
  v_exp double precision;
begin
  select coalesce((select (value #>> '{}')::double precision from public.system_settings where key = 'xp_base'), 500) into v_base;
  select coalesce((select (value #>> '{}')::double precision from public.system_settings where key = 'xp_exponent'), 1.35) into v_exp;
  if v_base is null or v_base <= 0 then v_base := 500; end if;
  if v_exp is null or v_exp <= 0 then v_exp := 1.35; end if;
  NEW.level := 1 + floor(power(greatest(NEW.xp, 0)::double precision / v_base, 1.0 / v_exp));
  return NEW;
end;
$$;
