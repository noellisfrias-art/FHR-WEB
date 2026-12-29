do $$
declare
  v_def text;
  v_old text;
begin
  v_def := pg_get_functiondef('public.fhr_generate_playoffs(bigint,text)'::regprocedure);
  v_old := 'select p_season_id,v_tier.tier_id,home_team_id,away_team_id,1,null,''scheduled'',p_actor_id,''playoffs'',id,1';
  if position(v_old in v_def)=0 then raise exception 'No se encontró el INSERT de partidos iniciales de Playoffs.'; end if;
  v_def := replace(v_def, v_old,
    'select p_season_id,v_tier.tier_id,home_team_id,away_team_id,(100 + id * 10 + 1)::integer,null,''scheduled'',p_actor_id,''playoffs'',id,1');
  execute v_def;

  v_def := pg_get_functiondef('public.fhr_record_playoff_game(bigint,integer,integer,text)'::regprocedure);
  v_old := 'values(v_series.season_id,v_match.tier_id,v_next_home,v_next_away,1,null,''scheduled'',p_actor_id,''playoffs'',v_next_id,1)';
  if position(v_old in v_def)=0 then raise exception 'No se encontró el INSERT de la siguiente ronda.'; end if;
  v_def := replace(v_def, v_old,
    'values(v_series.season_id,v_match.tier_id,v_next_home,v_next_away,(100 + v_next_id * 10 + 1)::integer,null,''scheduled'',p_actor_id,''playoffs'',v_next_id,1)');

  v_old := 'values(v_match.season_id,v_match.tier_id,v_series.home_team_id,v_series.away_team_id,v_next_game,null,''scheduled'',p_actor_id,''playoffs'',v_series.id,v_next_game)';
  if position(v_old in v_def)=0 then raise exception 'No se encontró el INSERT del siguiente juego de una serie.'; end if;
  v_def := replace(v_def, v_old,
    'values(v_match.season_id,v_match.tier_id,v_series.home_team_id,v_series.away_team_id,(100 + v_series.id * 10 + v_next_game)::integer,null,''scheduled'',p_actor_id,''playoffs'',v_series.id,v_next_game)');
  execute v_def;
end $$;