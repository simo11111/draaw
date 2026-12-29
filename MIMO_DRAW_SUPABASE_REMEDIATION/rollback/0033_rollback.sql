-- EMERGENCY ONLY: re-opens MD-02/MD-04. Restores pre-0033 client access.
alter table public.profile_likes disable row level security;
alter table public.profile_drawings disable row level security;
grant select, insert, update, delete on public.profile_likes to anon, authenticated;
grant select, insert, update, delete on public.profile_drawings to anon, authenticated;
drop policy if exists "words read" on public.words;
create policy "words read" on public.words for select using (active);
grant select on public.words to anon, authenticated;
