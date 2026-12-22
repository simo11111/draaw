-- ============================================================================
-- 0004 - Fix recursive RLS between matches and match_players
-- ============================================================================
-- Cross-table lookups move into SECURITY DEFINER helpers to break the
-- matches <-> match_players RLS recursion. Membership is evaluated against
-- auth.uid(), even when a client calls the helper directly.
-- ============================================================================
create or replace function public.is_match_participant(p_match uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select auth.uid() is not null and exists (
    select 1 from public.match_players mp
    where mp.match_id = p_match and mp.user_id = auth.uid()
  );
$$;

create or replace function public.match_is_finished(p_match uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match and m.status = 'finished'
  );
$$;

revoke all on function public.is_match_participant(uuid) from public;
revoke all on function public.match_is_finished(uuid) from public;
grant execute on function public.is_match_participant(uuid) to anon, authenticated;
grant execute on function public.match_is_finished(uuid) to anon, authenticated;

drop policy if exists "matches read" on public.matches;
create policy "matches read" on public.matches for select
using (
  status = 'finished'
  or host_id = auth.uid()
  or public.is_match_participant(id)
  or public.has_role(auth.uid(), 'admin')
);

drop policy if exists "match players read" on public.match_players;
create policy "match players read" on public.match_players for select
using (
  user_id = auth.uid()
  or public.match_is_finished(match_id)
  or public.has_role(auth.uid(), 'admin')
);
