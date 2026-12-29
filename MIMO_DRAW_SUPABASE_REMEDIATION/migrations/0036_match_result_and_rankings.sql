-- 0036 - MD-22 match-result validation + period-keyed rankings.
-- Apply after 0035. Non-destructive: adds rankings.period_key, backfills
-- existing weekly/monthly rows as 'legacy' (kept, no longer accumulated),
-- replaces apply_match_result with a validating version (same signature,
-- same achievement rules as 0027, service-role only).
--
-- CLIENT DEPENDENCY: leaderboard queries must filter period_key
-- ('all' for global/season, current ISO week 'YYYY-Www' for weekly,
-- 'YYYY-MM' for monthly) or boards will show legacy + current rows.
-- Ship that client filter before/with this migration.

alter table public.rankings add column if not exists period_key text not null default 'all';

update public.rankings
set period_key = 'legacy'
where period in ('weekly', 'monthly') and period_key = 'all';

alter table public.rankings drop constraint if exists rankings_unique;
create unique index if not exists rankings_period_key_unique
  on public.rankings (season_id, period, period_key, user_id);
create index if not exists rankings_board_key_idx
  on public.rankings (period, period_key, points desc, wins desc);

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
  v_row record;
  v_user uuid;
  v_score integer;
  v_place integer;
  v_correct integer;
  v_drawer integer;
  v_win boolean;
  v_xp integer;
  v_season uuid;
  v_period text;
  v_period_key text;
  v_country char(2);
  v_player_count integer;
  v_winner uuid;
  v_host uuid;
  v_started timestamptz;
  v_finished timestamptz;
  v_settings jsonb;
begin
  if p_external_id is null or length(p_external_id) < 3 or length(p_external_id) > 120 then
    raise exception 'external id required';
  end if;
  if p_room_code is null or p_room_code !~ '^[A-Z0-9]{4,12}$' then
    raise exception 'invalid room code';
  end if;
  if p_players is null or jsonb_typeof(p_players) <> 'array'
     or jsonb_array_length(p_players) = 0 or jsonb_array_length(p_players) > 50 then
    raise exception 'players required (1..50)';
  end if;

  -- Idempotent: a retried request returns the already stored match.
  select id into v_existing from public.matches where external_id = p_external_id;
  if v_existing is not null then
    return v_existing;
  end if;

  -- Dedupe by user (first entry wins), clamp every numeric field, and
  -- recompute place as a single 1..N sequence ordered by score. Supplied
  -- place/winner values are never trusted.
  create temp table if not exists _match_players (
    user_id uuid primary key,
    score integer not null,
    place integer not null,
    correct_guesses integer not null,
    drawer_points integer not null
  ) on commit drop;
  delete from _match_players;

  insert into _match_players (user_id, score, place, correct_guesses, drawer_points)
  select user_id, score,
         row_number() over (order by score desc, correct_guesses desc, drawer_points desc, user_id),
         correct_guesses, drawer_points
  from (
    select distinct on (user_id) user_id, score, correct_guesses, drawer_points
    from (
      select
        (elem ->> 'user_id')::uuid as user_id,
        least(100000, greatest(0, coalesce((elem ->> 'score')::integer, 0))) as score,
        least(1000, greatest(0, coalesce((elem ->> 'correct_guesses')::integer, 0))) as correct_guesses,
        least(10000, greatest(0, coalesce((elem ->> 'drawer_points')::integer, 0))) as drawer_points,
        ord
      from jsonb_array_elements(p_players) with ordinality as t(elem, ord)
      where (elem ->> 'user_id') ~ '^[0-9a-fA-F-]{36}$'
    ) raw
    order by user_id, ord
  ) deduped;

  select count(*) into v_player_count from _match_players;
  if v_player_count = 0 then
    raise exception 'no valid players';
  end if;
  if exists (
    select 1 from _match_players mp
    where not exists (select 1 from public.profiles p where p.id = mp.user_id)
  ) then
    raise exception 'unknown player in match result';
  end if;

  select user_id into v_winner from _match_players where place = 1;
  -- Winner must be a participant; otherwise the computed winner stands.
  if p_winner_id is not null and exists (select 1 from _match_players where user_id = p_winner_id) then
    v_winner := p_winner_id;
  end if;
  v_host := case when p_host_id is not null
                      and exists (select 1 from _match_players where user_id = p_host_id)
                 then p_host_id else null end;

  v_finished := least(coalesce(p_finished_at, now()), now() + interval '5 minutes');
  v_started := coalesce(p_started_at, v_finished);
  if v_started > v_finished or v_started < v_finished - interval '7 days' then
    v_started := v_finished;
  end if;
  v_settings := case
    when p_settings is not null and jsonb_typeof(p_settings) = 'object'
         and pg_column_size(p_settings) <= 8192
    then p_settings else '{}'::jsonb end;

  begin
    insert into public.matches (
      external_id, room_code, host_id, language, settings, status,
      total_rounds, winner_id, started_at, finished_at
    )
    values (
      p_external_id, p_room_code, v_host, p_language, v_settings, 'finished',
      greatest(1, least(10, coalesce(p_total_rounds, 3))), v_winner,
      v_started, v_finished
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

  for v_row in select * from _match_players order by place
  loop
    v_user := v_row.user_id;
    v_score := v_row.score;
    v_place := v_row.place;
    v_correct := v_row.correct_guesses;
    v_drawer := v_row.drawer_points;
    v_win := v_user = v_winner;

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

    v_xp := v_score + case when v_win then 100 else 25 end + least(200, v_correct * 15);

    update public.profiles p
    set xp = p.xp + v_xp,
        points = p.points + v_score
    where p.id = v_user;

    select country into v_country from public.profiles where id = v_user;

    for v_period, v_period_key in
      select * from (values
        ('global', 'all'),
        ('season', 'all'),
        ('weekly', to_char(v_finished at time zone 'utc', 'IYYY-"W"IW')),
        ('monthly', to_char(v_finished at time zone 'utc', 'YYYY-MM'))
      ) as periods(period, period_key)
    loop
      insert into public.rankings (season_id, user_id, period, period_key, points, wins, country, updated_at)
      values (v_season, v_user, v_period, v_period_key, v_score, case when v_win then 1 else 0 end, v_country, now())
      on conflict (season_id, period, period_key, user_id) do update
      set points = public.rankings.points + excluded.points,
          wins = public.rankings.wins + excluded.wins,
          country = excluded.country,
          updated_at = now();
    end loop;

    -- Achievement unlocks based on persisted statistics, never client input
    -- (rules identical to 0027).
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
          or (a.id = 'podium' and v_place <= 3 and v_player_count >= 3)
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
        )
        and not exists (
          select 1 from public.player_achievements pa
          where pa.user_id = v_user and pa.achievement_id = a.id
        )
      on conflict do nothing
      returning achievement_id
    )
    update public.profiles p
    set xp = p.xp + coalesce((select sum(a.xp) from public.achievements a join unlocked u on u.achievement_id = a.id), 0)
    where p.id = v_user;
  end loop;

  -- Recompute ladder positions only for the boards this match touched.
  for v_period, v_period_key in
    select * from (values
      ('global', 'all'),
      ('season', 'all'),
      ('weekly', to_char(v_finished at time zone 'utc', 'IYYY-"W"IW')),
      ('monthly', to_char(v_finished at time zone 'utc', 'YYYY-MM'))
    ) as periods(period, period_key)
  loop
    update public.rankings r
    set previous_rank = r.rank,
        rank = ranked.new_rank
    from (
      select id, row_number() over (order by points desc, wins desc) as new_rank
      from public.rankings
      where period = v_period and period_key = v_period_key and season_id = v_season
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
