-- Adds a persisted avatar background colour choice (the mascot tile colour).
-- The column is nullable: NULL/'' means "auto" (hashed from the seed), so
-- existing players keep their current look. Safe to run more than once.

alter table public.profiles
  add column if not exists avatar_color text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_avatar_color_len'
  ) then
    alter table public.profiles
      add constraint profiles_avatar_color_len check (avatar_color is null or char_length(avatar_color) <= 30);
  end if;
end $$;

-- Let the signed-in player update only this cosmetic field (alongside the
-- existing editable columns). Re-issuing the grant is idempotent.
grant update (display_name, avatar_url, avatar_seed, avatar_color, avatar_frame, country, bio, privacy)
  on public.profiles to authenticated;
