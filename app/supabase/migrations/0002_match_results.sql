-- ============================================================================
-- 0002 - Server-authoritative match results
--
-- Applied after 0001_init.sql. It adds an idempotency key to matches and a
-- single transaction-safe function that the Cloudflare room server calls with
-- its service-role key when a game ends. Browsers cannot execute it: it is
-- revoked from anon/authenticated and granted only to service_role.
-- ============================================================================

alter table public.matches add column if not exists external_id text;

create unique index if not exists matches_external_id_key
  on public.matches (external_id) where external_id is not null;

-- ---------------------------------------------------------------------------
-- apply_match_result
--
-- p_players is a JSON array of:
--   { user_id, name, score, place, correct_guesses, drawer_points }
-- The room server builds it from its authoritative final state. The function
-- updates statistics, profile XP/points/level, seasonal rankings and unlocks
-- achievements, all in one transaction.
-- ---------------------------------------------------------------------------
create or replace function public.apply_match_result(
  p_external_id text,
  p_room_code text,
  p_host_id uuid,
  p_language public.game_language,
  p_settings jsonb,
  p_total_rounds integer,
  p_winner_id uuid,
  p_started_at timestamptz,
  p_finished_at timestamptz,
  p_players jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match_id uuid;
  v_existing uuid;
  v_player jsonb;
  v_user uuid;
  v_score integer;
  v_place integer;
  v_correct integer;
  v_drawer integer;
  v_win boolean;
  v_xp integer;
  v_season uuid;
  v_period text;
  v_country char(2);
begin
  if p_external_id is null or length(p_external_id) < 3 then
    raise exception 'external id required';
  end if;
  if p_room_code is null or p_room_code !~ '^[A-Z0-9]{4,12}$' then
    raise exception 'invalid room code';
  end if;
  if p_players is null or jsonb_typeof(p_players) <> 'array' or jsonb_array_length(p_players) = 0 then
    raise exception 'players required';
  end if;

  -- Idempotent: a retried request returns the already stored match.
  select id into v_existing from public.matches where external_id = p_external_id;
  if v_existing is not null then
    return v_existing;
  end if;

  begin
    insert into public.matches (
      external_id, room_code, host_id, language, settings, status,
      total_rounds, winner_id, started_at, finished_at
    )
    values (
      p_external_id, p_room_code, p_host_id, p_language, coalesce(p_settings, '{}'::jsonb), 'finished',
      greatest(1, least(10, coalesce(p_total_rounds, 3))), p_winner_id,
      coalesce(p_started_at, now()), coalesce(p_finished_at, now())
    )
    returning id into v_match_id;
  exception when unique_violation then
    select id into v_match_id from public.matches where external_id = p_external_id;
    return v_match_id;
  end;

  select id into v_season from public.seasons where is_active limit 1;
  if v_season is null then
    insert into public.seasons (name, is_active) values ('Season 1', true) returning id into v_season;
  end if;

  for v_player in select * from jsonb_array_elements(p_players)
  loop
    v_user := (v_player ->> 'user_id')::uuid;
    v_score := greatest(0, coalesce((v_player ->> 'score')::integer, 0));
    v_place := greatest(1, coalesce((v_player ->> 'place')::integer, 1));
    v_correct := greatest(0, coalesce((v_player ->> 'correct_guesses')::integer, 0));
    v_drawer := greatest(0, coalesce((v_player ->> 'drawer_points')::integer, 0));
    v_win := v_place = 1;

    if not exists (select 1 from public.profiles where id = v_user) then
      raise exception 'unknown player %', v_user;
    end if;

    insert into public.match_players (match_id, user_id, score, place, correct_guesses, drawer_points)
    values (v_match_id, v_user, v_score, v_place, v_correct, v_drawer)
    on conflict (match_id, user_id) do nothing;

    insert into public.player_statistics (user_id) values (v_user)
    on conflict (user_id) do nothing;

    update public.player_statistics s
    set matches = s.matches + 1,
        wins = s.wins + case when v_win then 1 else 0 end,
        total_points = s.total_points + v_score,
        best_score = greatest(s.best_score, v_score),
        current_streak = case when v_win then s.current_streak + 1 else 0 end,
        best_streak = greatest(
          s.best_streak,
          case when v_win then s.current_streak + 1 else 0 end
        ),
        correct_guesses = s.correct_guesses + v_correct,
        drawings = s.drawings + case when v_drawer > 0 then 1 else 0 end,
        updated_at = now()
    where s.user_id = v_user;

    -- Base match XP: score, placement bonus and a small accuracy bonus.
    v_xp := v_score + case when v_win then 100 else 25 end + least(200, v_correct * 15);

    update public.profiles p
    set xp = p.xp + v_xp,
        level = 1 + ((p.xp + v_xp) / 500),
        points = p.points + v_score
    where p.id = v_user;

    select country into v_country from public.profiles where id = v_user;

    for v_period in select unnest(array['global', 'weekly', 'monthly', 'season'])
    loop
      insert into public.rankings (season_id, user_id, period, points, wins, country, updated_at)
      values (v_season, v_user, v_period, v_score, case when v_win then 1 else 0 end, v_country, now())
      on conflict (season_id, period, user_id) do update
      set points = public.rankings.points + excluded.points,
          wins = public.rankings.wins + excluded.wins,
          country = excluded.country,
          updated_at = now();
    end loop;

    -- Achievement unlocks based on persisted statistics, never client input.
    with unlocked as (
      insert into public.player_achievements (user_id, achievement_id, match_id)
      select v_user, a.id, v_match_id
      from public.achievements a
      where a.active
        and (
          (a.id = 'first-game' and (select matches from public.player_statistics where user_id = v_user) >= 1)
          or (a.id = 'first-win' and (select wins from public.player_statistics where user_id = v_user) >= 1)
          or (a.id = 'winning-streak' and (select current_streak from public.player_statistics where user_id = v_user) >= 3)
          or (a.id = 'tournament-champion' and (select wins from public.player_statistics where user_id = v_user) >= 25)
          or (a.id = 'master-artist' and v_drawer >= 150)
          or (a.id = 'social-player' and (
            select count(*) from public.friendships
            where user_a = v_user or user_b = v_user
          ) >= 5)
          or (a.id = 'daily-player' and (
            select count(distinct (m.finished_at at time zone 'utc')::date)
            from public.matches m
            join public.match_players mp on mp.match_id = m.id
            where mp.user_id = v_user and m.status = 'finished'
          ) >= 3)
        )
        and not exists (
          select 1 from public.player_achievements pa
          where pa.user_id = v_user and pa.achievement_id = a.id
        )
      on conflict do nothing
      returning achievement_id
    )
    update public.profiles p
    set xp = p.xp + coalesce((select sum(a.xp) from public.achievements a join unlocked u on u.achievement_id = a.id), 0),
        level = 1 + ((
          p.xp + coalesce((select sum(a.xp) from public.achievements a join unlocked u on u.achievement_id = a.id), 0)
        ) / 500)
    where p.id = v_user;
  end loop;

  -- Recompute ladder positions after this match.
  for v_period in select unnest(array['global', 'weekly', 'monthly', 'season'])
  loop
    update public.rankings r
    set previous_rank = r.rank,
        rank = ranked.new_rank
    from (
      select id, row_number() over (order by points desc, wins desc) as new_rank
      from public.rankings
      where period = v_period and season_id = v_season
    ) ranked
    where r.id = ranked.id;
  end loop;

  return v_match_id;
end;
$$;

revoke all on function public.apply_match_result(
  text, text, uuid, public.game_language, jsonb, integer, uuid, timestamptz, timestamptz, jsonb
) from public, anon, authenticated;

grant execute on function public.apply_match_result(
  text, text, uuid, public.game_language, jsonb, integer, uuid, timestamptz, timestamptz, jsonb
) to service_role;

-- Avatars are raster images only (SVG can carry scripts, so it is not allowed).
update storage.buckets
set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp']
where id = 'avatars';

-- ---------------------------------------------------------------------------
-- Realtime for the friends system. Presence (online status) needs no tables;
-- friend requests and friendships need to be in the Realtime publication.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.friend_requests;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.friendships;
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;

