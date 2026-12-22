-- ============================================================================
-- 0004 - Fix recursive RLS between matches and match_players
--
-- Symptom observed against the live project:
--   GET /rest/v1/matches            -> 500  42P17
--   "infinite recursion detected in policy for relation \"matches\""
--
-- Cause: the select policy on matches looks up match_players, whose select
-- policy looks up matches again. PostgreSQL refuses the cycle.
--
-- Fix: the cross-table lookups move into SECURITY DEFINER helper functions.
-- They run as the migration owner and therefore bypass RLS, so the cycle is
-- broken while the same visibility rules are kept:
--   * a match is readable when it is finished, or you host it, play in it,
--     or you are an administrator;
--   * its players are readable under the same rule.
--
-- Apply after 0001 (0002/0003 are independent of this file).
-- ============================================================================

create or replace function public.is_match_participant(p_match uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.match_players mp
    where mp.match_id = p_match
      and mp.user_id = p_user
  );
$$;

create or replace function public.match_is_finished(p_match uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.matches m
    where m.id = p_match
      and m.status = 'finished'
  );
$$;

revoke all on function public.is_match_participant(uuid, uuid) from public;
revoke all on function public.match_is_finished(uuid) from public;
grant execute on function public.is_match_participant(uuid, uuid) to anon, authenticated;
grant execute on function public.match_is_finished(uuid) to anon, authenticated;

drop policy if exists "matches read" on public.matches;
create policy "matches read" on public.matches for select
using (
  status = 'finished'
  or host_id = auth.uid()
  or public.is_match_participant(id, auth.uid())
  or public.has_role(auth.uid(), 'admin')
);

drop policy if exists "match players read" on public.match_players;
create policy "match players read" on public.match_players for select
using (
  user_id = auth.uid()
  or public.match_is_finished(match_id)
  or public.has_role(auth.uid(), 'admin')
);
