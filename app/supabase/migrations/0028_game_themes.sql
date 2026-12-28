-- 0028_game_themes.sql
-- Additive: allow the premium full-app game themes (inferno/frost/aurora/
-- sakura) in user_settings.theme alongside the original three.

do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.user_settings'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%crimson%'
  loop
    execute format('alter table public.user_settings drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.user_settings
  add constraint user_settings_theme_check
  check (theme in ('crimson', 'ember', 'rose', 'inferno', 'frost', 'aurora', 'sakura'));
