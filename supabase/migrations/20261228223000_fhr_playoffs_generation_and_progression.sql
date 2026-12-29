alter table public.playoff_series
  alter column home_team_id drop not null,
  alter column away_team_id drop not null;

create or replace function public.fhr_generate_playoffs(p_season_id bigint, p_actor_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_season public.seasons%rowtype;
  v_tier record;
  v_ranked bigint[];
  v_q bigint[];
  v_sf bigint[];
  v_final bigint;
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
    select array_agg(s.team_id order by s.wins desc, s.goal_diff desc, s.goals_for desc, s.team_id asc)
    into v_ranked
    from (
      select x.team_id,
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
    ) s;
    if coalesce(array_length(v_ranked,1),0) < 8 then
      raise exception 'El Tier % tiene menos de 8 equipos con resultados y no puede completar la llave.', v_tier.tier_id;
    end if;

    v_q := array_fill(null::bigint, array[4]);
    for i in 1..4 loop
      insert into public.playoff_series(season_id,tier_id,round,series_number,home_team_id,away_team_id,best_of)
      values (p_season_id,v_tier.tier_id,'quarterfinal',i,
        case i when 1 then v_ranked[1] when 2 then v_ranked[4] when 3 then v_ranked[2] else v_ranked[3] end,
        case i when 1 then v_ranked[8] when 2 then v_ranked[5] when 3 then v_ranked[7] else v_ranked[6] end,5)
      returning id into v_q[i];
      v_series_count := v_series_count + 1;
    end loop;

    v_sf := array_fill(null::bigint, array[2]);
    for i in 1..2 loop
      insert into public.playoff_series(season_id,tier_id,round,series_number,home_team_id,away_team_id,best_of)
      values (p_season_id,v_tier.tier_id,'semifinal',i,null,null,5)
      returning id into v_sf[i];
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
      select p_season_id,v_tier.tier_id,home_team_id,away_team_id,1,null,'scheduled',p_actor_id,'playoffs',id,1
      from public.playoff_series where id = v_q[i];
    end loop;
  end loop;

  return jsonb_build_object('season_id',p_season_id,'series_created',v_series_count,
    'tiers', (select count(distinct tier_id) from public.playoff_series where season_id=p_season_id));
end;
$$;

create or replace function public.fhr_record_playoff_game(
  p_match_id bigint, p_home_score integer, p_away_score integer, p_actor_id text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches%rowtype;
  v_series public.playoff_series%rowtype;
  v_winner bigint;
  v_target integer;
  v_home_wins integer;
  v_away_wins integer;
  v_next_home bigint;
  v_next_away bigint;
  v_next_id bigint;
  v_next_game integer;
begin
  if p_home_score is null or p_away_score is null or p_home_score < 0 or p_away_score < 0 or p_home_score = p_away_score then
    raise exception 'El marcador debe ser válido y no puede terminar empatado.';
  end if;
  select * into v_match from public.matches where id=p_match_id for update;
  if not found or v_match.match_type <> 'playoffs' or v_match.playoff_series_id is null then
    raise exception 'El partido no pertenece a una serie de Playoffs.';
  end if;
  select * into v_series from public.playoff_series where id=v_match.playoff_series_id for update;
  if not found then raise exception 'No se encontró la serie de Playoffs.'; end if;
  if exists(select 1 from public.match_results where match_id=p_match_id) then
    raise exception 'Este partido ya tiene un resultado registrado.';
  end if;
  if v_series.status = 'completed' then raise exception 'La serie ya está finalizada.'; end if;
  if v_series.home_team_id is null or v_series.away_team_id is null then
    raise exception 'La serie todavía no tiene a sus dos participantes.';
  end if;

  v_winner := case when p_home_score > p_away_score then v_match.home_team_id else v_match.away_team_id end;
  insert into public.match_results(match_id,home_score,away_score,winner_team_id,reported_by,confirmed_by,confirmed_at,notes)
  values(p_match_id,p_home_score,p_away_score,v_winner,p_actor_id,p_actor_id,now(),'Resultado de Playoffs registrado por Super Admin');
  update public.matches set status='completed',updated_at=now() where id=p_match_id;

  v_home_wins := v_series.home_wins + case when v_winner=v_series.home_team_id then 1 else 0 end;
  v_away_wins := v_series.away_wins + case when v_winner=v_series.away_team_id then 1 else 0 end;
  v_target := case when v_series.best_of=7 then 4 else 3 end;

  if v_home_wins >= v_target or v_away_wins >= v_target then
    v_winner := case when v_home_wins >= v_target then v_series.home_team_id else v_series.away_team_id end;
    update public.playoff_series set home_wins=v_home_wins,away_wins=v_away_wins,
      winner_team_id=v_winner,status='completed',updated_at=now() where id=v_series.id;

    if v_series.next_series_id is not null then
      if v_series.round='quarterfinal' then
        v_next_home := case when v_series.series_number in (1,3) then v_winner else null end;
        v_next_away := case when v_series.series_number in (2,4) then v_winner else null end;
        update public.playoff_series
          set home_team_id=coalesce(v_next_home,home_team_id),
              away_team_id=coalesce(v_next_away,away_team_id),updated_at=now()
          where id=v_series.next_series_id returning id,home_team_id,away_team_id into v_next_id,v_next_home,v_next_away;
      else
        v_next_home := case when v_series.series_number=1 then v_winner else null end;
        v_next_away := case when v_series.series_number=2 then v_winner else null end;
        update public.playoff_series
          set home_team_id=coalesce(v_next_home,home_team_id),
              away_team_id=coalesce(v_next_away,away_team_id),updated_at=now()
          where id=v_series.next_series_id returning id,home_team_id,away_team_id into v_next_id,v_next_home,v_next_away;
      end if;
      if v_next_home is not null and v_next_away is not null and not exists(
        select 1 from public.matches where playoff_series_id=v_next_id
      ) then
        select tier_id into v_match.tier_id from public.playoff_series where id=v_next_id;
        insert into public.matches(season_id,tier_id,home_team_id,away_team_id,matchday,scheduled_at,status,created_by,match_type,playoff_series_id,game_number)
        values(v_series.season_id,v_match.tier_id,v_next_home,v_next_away,1,null,'scheduled',p_actor_id,'playoffs',v_next_id,1);
      end if;
    end if;
  else
    update public.playoff_series set home_wins=v_home_wins,away_wins=v_away_wins,status='in_progress',updated_at=now()
      where id=v_series.id;
    v_next_game := v_match.game_number + 1;
    insert into public.matches(season_id,tier_id,home_team_id,away_team_id,matchday,scheduled_at,status,created_by,match_type,playoff_series_id,game_number)
    values(v_match.season_id,v_match.tier_id,v_series.home_team_id,v_series.away_team_id,v_next_game,null,'scheduled',p_actor_id,'playoffs',v_series.id,v_next_game);
  end if;

  return jsonb_build_object('series_id',v_series.id,'home_wins',v_home_wins,'away_wins',v_away_wins,
    'winner_team_id',case when v_home_wins>=v_target then v_series.home_team_id when v_away_wins>=v_target then v_series.away_team_id else null end);
end;
$$;

revoke all on function public.fhr_generate_playoffs(bigint,text) from public,anon,authenticated;
revoke all on function public.fhr_record_playoff_game(bigint,integer,integer,text) from public,anon,authenticated;
grant execute on function public.fhr_generate_playoffs(bigint,text) to service_role;
grant execute on function public.fhr_record_playoff_game(bigint,integer,integer,text) to service_role;
