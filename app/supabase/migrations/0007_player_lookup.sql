-- ============================================================================
-- 0007 - Finding a player without breaking profile privacy
--
-- The select policy on profiles hides a profile whose privacy is 'friends'
-- from anybody who is not their friend. Removing a friend therefore made the
-- person impossible to find or re-add: the search returned nothing and a new
-- request was dropped before it was sent - it looked as if they were blocked.
--
-- These two narrow SECURITY DEFINER functions reveal only what a friend
-- request needs: the handle, display name, avatar seed, level and country of
-- an ACTIVE account. Bio, statistics, settings and everything else stay behind
-- the normal row-level security.
-- ============================================================================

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
  select p.id, p.username, p.display_name, p.avatar_seed, p.level, p.country
  from public.profiles p
  where p.status = 'active'
    and char_length(trim(term)) >= 2
    and (
      p.username ilike '%' || lower(trim(term)) || '%'
      or p.display_name ilike '%' || trim(term) || '%'
    )
  order by p.username
  limit least(greatest(coalesce(max_rows, 8), 1), 20);
$$;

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
  where p.id = any (ids) and p.status = 'active';
$$;

revoke all on function public.lookup_players(text, integer) from public;
revoke all on function public.public_profiles(uuid[]) from public;
grant execute on function public.lookup_players(text, integer) to authenticated;
grant execute on function public.public_profiles(uuid[]) to authenticated;
