-- 0035 - MD-23 privacy model alignment + lookup hardening.
-- Apply after 0034. Non-destructive (policies/functions only).

-- Single privacy predicate mirroring the profiles policy:
-- public, or self, or friends-visibility + friendship, or admin.
create or replace function public.can_view_profile(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = target
      and (
        p.privacy = 'public'
        or auth.uid() = p.id
        or (p.privacy = 'friends' and auth.uid() is not null and public.are_friends(auth.uid(), p.id))
        or public.has_role(auth.uid(), 'admin')
      )
  );
$$;

revoke all on function public.can_view_profile(uuid) from public;
grant execute on function public.can_view_profile(uuid) to anon, authenticated;

-- Statistics / achievements / rankings follow profile privacy.
drop policy if exists "statistics read" on public.player_statistics;
create policy "statistics read" on public.player_statistics for select
  using (public.can_view_profile(user_id));

drop policy if exists "player achievements read" on public.player_achievements;
create policy "player achievements read" on public.player_achievements for select
  using (public.can_view_profile(user_id));

drop policy if exists "rankings read" on public.rankings;
create policy "rankings read" on public.rankings for select
  using (public.can_view_profile(user_id));

-- Finished-match archive: a participant row is visible when that player is
-- viewable, it is your own row, or you are admin. Match rows themselves stay
-- visible when finished (room code/settings only) or to participants/admin,
-- so public history links do not break; private players' rows are hidden.
drop policy if exists "match players read" on public.match_players;
create policy "match players read" on public.match_players for select
  using (
    user_id = auth.uid()
    or public.has_role(auth.uid(), 'admin')
    or (public.match_is_finished(match_id) and public.can_view_profile(user_id))
  );

-- Lookup: prefix search only (was unescaped '%term%' substring), LIKE
-- metacharacters escaped, private profiles not discoverable. Friends-
-- visibility profiles remain findable so they can receive requests (0007).
create or replace function public.lookup_players(term text, max_rows integer default 8)
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_seed text,
  level integer,
  country char(2)
)
language sql
stable
security definer
set search_path = public
as $$
  with q as (
    select replace(replace(replace(lower(trim(coalesce(term, ''))), '\', '\\'), '%', '\%'), '_', '\_') as t
  )
  select p.id, p.username, p.display_name, p.avatar_seed, p.level, p.country
  from public.profiles p, q
  where p.status = 'active'
    and char_length(q.t) >= 2
    and (p.privacy <> 'private' or p.id = auth.uid())
    and (
      p.username ilike q.t || '%' escape '\'
      or lower(p.display_name) ilike q.t || '%' escape '\'
    )
  order by p.username
  limit least(greatest(coalesce(max_rows, 8), 1), 20);
$$;

-- Bulk profile resolution: cap the id list, hide private profiles from
-- strangers (self, friends and admin still resolve, e.g. friend lists).
create or replace function public.public_profiles(ids uuid[])
returns table (
  id uuid,
  username text,
  display_name text,
  avatar_seed text,
  level integer,
  country char(2)
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.username, p.display_name, p.avatar_seed, p.level, p.country
  from public.profiles p
  where p.status = 'active'
    and p.id = any ((coalesce(ids, '{}'::uuid[]))[1:50])
    and (
      p.privacy <> 'private'
      or p.id = auth.uid()
      or (auth.uid() is not null and public.are_friends(auth.uid(), p.id))
      or public.has_role(auth.uid(), 'admin')
    );
$$;

revoke all on function public.lookup_players(text, integer) from public, anon;
revoke all on function public.public_profiles(uuid[]) from public, anon;
grant execute on function public.lookup_players(text, integer) to authenticated;
grant execute on function public.public_profiles(uuid[]) to authenticated;

-- has_role/are_friends intentionally keep anon EXECUTE: anon-readable RLS
-- policies (profiles, matches, rankings...) evaluate them with auth.uid()
-- null, and revoking would break anonymous reads. They only answer
-- yes/no for a supplied UUID; see README remaining risks.
