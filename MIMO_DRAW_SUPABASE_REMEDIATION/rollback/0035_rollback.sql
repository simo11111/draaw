-- EMERGENCY ONLY: restores permissive privacy policies + substring lookup.
-- Re-apply lookup_players/public_profiles from 0007_player_lookup.sql.
drop policy if exists "statistics read" on public.player_statistics;
create policy "statistics read" on public.player_statistics for select using (true);
drop policy if exists "player achievements read" on public.player_achievements;
create policy "player achievements read" on public.player_achievements for select using (true);
drop policy if exists "rankings read" on public.rankings;
create policy "rankings read" on public.rankings for select using (true);
drop policy if exists "match players read" on public.match_players;
create policy "match players read" on public.match_players for select
  using (user_id = auth.uid() or public.match_is_finished(match_id)
         or public.has_role(auth.uid(),'admin'));
