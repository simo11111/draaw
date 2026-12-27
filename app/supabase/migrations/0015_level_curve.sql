-- 0015_level_curve.sql
-- Additive: exponential level curve. Reaching level L needs
-- 500 * (L-1)^1.35 cumulative XP, so every level is harder than the last.
-- A trigger recomputes profiles.level from xp on every xp change (the
-- apply_match_result function still sets a linear value, which the trigger
-- overrides), and existing rows are backfilled to the new curve.
-- Mirrors xpForLevel/levelProgress in app/src/store.tsx.

create or replace function public.profiles_level_from_xp()
returns trigger
language plpgsql
as $$
begin
  NEW.level := 1 + floor(power(greatest(NEW.xp, 0)::double precision / 500, 1.0 / 1.35));
  return NEW;
end;
$$;

drop trigger if exists profiles_level_from_xp on public.profiles;
create trigger profiles_level_from_xp
  before update of xp on public.profiles
  for each row execute function public.profiles_level_from_xp();

update public.profiles
set level = 1 + floor(power(greatest(xp, 0)::double precision / 500, 1.0 / 1.35))
where level <> 1 + floor(power(greatest(xp, 0)::double precision / 500, 1.0 / 1.35));
