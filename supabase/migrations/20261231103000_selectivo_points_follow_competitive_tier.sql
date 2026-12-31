-- Keep each Aspirants/Combines point attributed to the player's competitive Tier
-- at the time the result is confirmed, including automatic Tier changes.
do $$
declare v_def text;
begin
 v_def := pg_get_functiondef('public.fhr_selectivo_submit_result(bigint,bigint,integer,integer)'::regprocedure);
 v_def := replace(v_def,
  'insert into public.selectivo_cup_ledger(person_id,series_id,match_id,tier_id,points,entry_type) values(v_player.person_id,v_match.series_id,p_match_id,v_player.tier_id,1,''win'') on conflict do nothing;',
  'insert into public.selectivo_cup_ledger(person_id,series_id,match_id,tier_id,points,entry_type) select v_player.person_id,v_match.series_id,p_match_id,p.current_tier_id,1,''win'' from public.selectivo_player_profiles p where p.person_id=v_player.person_id on conflict do nothing;');
 v_def := replace(v_def,
  'for v_player in select sp.person_id,sp.team_side,sp.tier_id from public.selectivo_series_players sp where sp.series_id=v_match.series_id loop',
  'for v_player in select sp.person_id,sp.team_side,pr.current_tier_id as tier_id from public.selectivo_series_players sp join public.selectivo_player_profiles pr on pr.person_id=sp.person_id where sp.series_id=v_match.series_id loop');
 if position('p.current_tier_id,1,''win''' in v_def)=0 then
  raise exception 'No se pudo actualizar el Tier de registro de puntos por partido.';
 end if;
 execute v_def;
end $$;
