create or replace function public.fhr_generate_playoffs(p_season_id bigint, p_actor_id text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_season public.seasons%rowtype;
  v_tier record;
  v_ranked bigint[];
  v_q bigint[];
  v_sf bigint[];
  v_final bigint;
  v_created_series bigint;
  v_series_count integer := 0;
  v_pending integer := 0;
  i integer;
begin
  select * into v_season from public.seasons where id = p_season_id for update;
  if not found then raise exception 'La temporada no existe.'; end if;
  if v_season.status <> 'active' or v_season.phase <> 'playoffs' then
    raise exception 'La generación de Playoffs solo está disponible en la fase Playoffs de una temporada activa.';
  end if;
  if exists(select 1 from public.playoff_series where season_id = p_season_id) then
    raise exception 'Ya existen llaves de Playoffs para esta temporada. No se duplicaron.';
  end if;
  select count(*) into v_pending
  from public.matches m
  left join public.match_results mr on mr.match_id = m.id and mr.confirmed_at is not null
  where m.season_id = p_season_id and m.match_type = 'regular_season'
    and mr.id is null;
  if v_pending > 0 then
    raise exception 'No se pueden generar Playoffs: hay % partido(s) de temporada regular sin resultado confirmado.', v_pending;
  end if;
  if not exists(select 1 from public.matches where season_id = p_season_id and match_type = 'regular_season') then
    raise exception 'La temporada no tiene calendario de temporada regular.';
  end if;

  for v_tier in
    select distinct m.tier_id from public.matches m
    where m.season_id = p_season_id and m.match_type = 'regular_season'
    order by m.tier_id
  loop
    with team_stats as (
      select x.team_id,
        count(*)::integer as played,
        count(*) filter (where x.winner_team_id = x.team_id)::integer as wins,
        coalesce(sum(x.goals_for - x.goals_against),0)::integer as goal_diff,
        coalesce(sum(x.goals_for),0)::integer as goals_for
      from (
        select m.home_team_id as team_id, mr.winner_team_id,
          mr.home_score as goals_for, mr.away_score as goals_against
        from public.matches m join public.match_results mr on mr.match_id = m.id
        where m.season_id = p_season_id and m.tier_id = v_tier.tier_id
          and m.match_type = 'regular_season' and mr.confirmed_at is not null
        union all
        select m.away_team_id as team_id, mr.winner_team_id,
          mr.away_score as goals_for, mr.home_score as goals_against
        from public.matches m join public.match_results mr on mr.match_id = m.id
        where m.season_id = p_season_id and m.tier_id = v_tier.tier_id
          and m.match_type = 'regular_season' and mr.confirmed_at is not null
      ) x
      group by x.team_id
    ),
    ranked_stats as (
      select ts.*,
        ts.wins::numeric / nullif(ts.played,0) as win_pct,
        coalesce((
          select count(*) filter (where hmres.winner_team_id = ts.team_id)::numeric / nullif(count(*),0)
          from public.matches hm
          join public.match_results hmres on hmres.match_id = hm.id and hmres.confirmed_at is not null
          join team_stats opponent
            on opponent.team_id = case when hm.home_team_id = ts.team_id then hm.away_team_id else hm.home_team_id end
          where hm.season_id = p_season_id and hm.tier_id = v_tier.tier_id
            and hm.match_type = 'regular_season'
            and (hm.home_team_id = ts.team_id or hm.away_team_id = ts.team_id)
            and opponent.wins::numeric / nullif(opponent.played,0) = ts.wins::numeric / nullif(ts.played,0)
            and opponent.goal_diff = ts.goal_diff
            and opponent.goals_for = ts.goals_for
        ),0) as head_to_head_pct
      from team_stats ts
    )
    select array_agg(s.team_id order by s.win_pct desc, s.goal_diff desc, s.goals_for desc, s.head_to_head_pct desc, s.team_id asc)
    into v_ranked
    from ranked_stats s;

    if coalesce(array_length(v_ranked,1),0) < 8 then
      raise exception 'El Tier % tiene menos de 8 equipos con resultados y no puede completar la llave.', v_tier.tier_id;
    end if;

    v_q := array_fill(null::bigint, array[4]);
    for i in 1..4 loop
      insert into public.playoff_series(season_id,tier_id,round,series_number,home_team_id,away_team_id,best_of)
      values (p_season_id,v_tier.tier_id,'quarterfinal',i,
        case i when 1 then v_ranked[1] when 2 then v_ranked[4] when 3 then v_ranked[2] else v_ranked[3] end,
        case i when 1 then v_ranked[8] when 2 then v_ranked[5] when 3 then v_ranked[7] else v_ranked[6] end,5)
      returning id into v_created_series;
      v_q[i] := v_created_series;
      v_series_count := v_series_count + 1;
    end loop;

    v_sf := array_fill(null::bigint, array[2]);
    for i in 1..2 loop
      insert into public.playoff_series(season_id,tier_id,round,series_number,home_team_id,away_team_id,best_of)
      values (p_season_id,v_tier.tier_id,'semifinal',i,null,null,5)
      returning id into v_created_series;
      v_sf[i] := v_created_series;
      v_series_count := v_series_count + 1;
    end loop;
    insert into public.playoff_series(season_id,tier_id,round,series_number,home_team_id,away_team_id,best_of)
    values (p_season_id,v_tier.tier_id,'final',1,null,null,7)
    returning id into v_final;
    v_series_count := v_series_count + 1;

    update public.playoff_series set next_series_id = v_sf[1] where id = v_q[1];
    update public.playoff_series set next_series_id = v_sf[1] where id = v_q[2];
    update public.playoff_series set next_series_id = v_sf[2] where id = v_q[3];
    update public.playoff_series set next_series_id = v_sf[2] where id = v_q[4];
    update public.playoff_series set next_series_id = v_final where id = any(v_sf);

    for i in 1..4 loop
      insert into public.matches(season_id,tier_id,home_team_id,away_team_id,matchday,scheduled_at,status,created_by,match_type,playoff_series_id,game_number)
      select p_season_id,v_tier.tier_id,home_team_id,away_team_id,(100 + id * 10 + 1)::integer,null,'scheduled',p_actor_id,'playoffs',id,1
      from public.playoff_series where id = v_q[i];
    end loop;
  end loop;

  return jsonb_build_object('season_id',p_season_id,'series_created',v_series_count,
    'tiers', (select count(distinct tier_id) from public.playoff_series where season_id=p_season_id));
end;
$function$;
