-- 0027_more_achievements.sql
-- Additive: six more competitive achievements in the catalogue, and their
-- award rules inside apply_match_result (the 0002 function plus the 0025
-- conditions plus the six below). No other behaviour changes.

-- @@PART1@@
insert into public.achievements (id, title, description, icon, rarity, xp, color) values
  ('regular-player', 'Regular Player', 'Play 10 matches in total.', 'play', 'common', 100, '#4FD1A1'),
  ('champion-10', 'Ten-Time Champion', 'Win 10 matches in total.', 'trophy', 'rare', 200, '#F5C66B'),
  ('high-scorer', 'High Scorer', 'Score 500 points in a single match.', 'star', 'rare', 150, '#FF9A76'),
  ('point-collector', 'Point Collector', 'Reach 5,000 lifetime points.', 'sparkles', 'epic', 250, '#F5C66B'),
  ('streak-master', 'Streak Master', 'Reach a 5-match winning streak at any time.', 'medal', 'epic', 280, '#FF9A76'),
  ('first-drawing', 'First Drawing', 'Help players guess one of your drawings.', 'pencil', 'common', 60, '#8FC9FF')
on conflict (id) do nothing;

-- @@PART2@@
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
          or (a.id = 'sharp-eye' and v_correct >= 3)
          or (a.id = 'sharpshooter' and v_correct >= 8)
          or (a.id = 'hot-streak' and (select current_streak from public.player_statistics where user_id = v_user) >= 5)
          or (a.id = 'marathon' and (select matches from public.player_statistics where user_id = v_user) >= 25)
          or (a.id = 'big-score' and v_score >= 1000)
          or (a.id = 'podium' and v_place <= 3 and jsonb_array_length(p_players) >= 3)
          or (a.id = 'team-artist' and v_drawer >= 60)
          or (a.id = 'host-most' and (select count(*) from public.matches where host_id = v_user) >= 10)
          or (a.id = 'polyglot' and (
            select count(distinct language)
            from public.matches m
            join public.match_players mp on mp.match_id = m.id
            where mp.user_id = v_user
          ) >= 3)
          or (a.id = 'regular-player' and (select matches from public.player_statistics where user_id = v_user) >= 10)
          or (a.id = 'champion-10' and (select wins from public.player_statistics where user_id = v_user) >= 10)
          or (a.id = 'high-scorer' and (select best_score from public.player_statistics where user_id = v_user) >= 500)
          or (a.id = 'point-collector' and (select total_points from public.player_statistics where user_id = v_user) >= 5000)
          or (a.id = 'streak-master' and (select best_streak from public.player_statistics where user_id = v_user) >= 5)
          or (a.id = 'first-drawing' and v_drawer > 0)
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
