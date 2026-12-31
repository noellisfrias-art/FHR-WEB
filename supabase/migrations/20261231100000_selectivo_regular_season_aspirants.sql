do $$
declare v_def text;
begin
 v_def := pg_get_functiondef('public.fhr_selectivo_generate_series(bigint)'::regprocedure);
 if position('v_match_count integer;' in v_def)=0 then
  v_def := replace(v_def, ' v_total integer;', E' v_total integer;\n v_match_count integer;\n v_season_phase text;');
 end if;
 v_def := replace(v_def, ' select id into v_season_id from public.seasons where is_current=true limit 1;',
  ' select id,phase into v_season_id,v_season_phase from public.seasons where is_current=true limit 1;');
 v_def := replace(v_def, ' if v_season_id is null then raise exception ''No hay una temporada FHR vigente para validar los Tiers.''; end if;',
  E' if v_season_id is null then raise exception ''No hay una temporada FHR vigente para validar los Tiers.''; end if;\n v_match_count:=case when v_season_phase=''regular_season'' then 4 else 3 end;');
 v_def := replace(v_def, 'values(v_series_id,1),(v_series_id,2),(v_series_id,3);',
  'select v_series_id,g::smallint from generate_series(1,v_match_count) g;');
 v_def := replace(v_def, '''boundaryMmr'',18);', '''boundaryMmr'',18,''matchCount'',v_match_count);');
 if position('v_match_count:=case when v_season_phase' in v_def)=0
    or position('generate_series(1,v_match_count)' in v_def)=0 then
  raise exception 'No se pudo adaptar de forma segura la generación de series.';
 end if;
 execute v_def;
end $$;

do $$
declare v_def text;
begin
 v_def := pg_get_functiondef('public.fhr_selectivo_submit_result(bigint,bigint,integer,integer)'::regprocedure);
 if position('v_total_matches integer;' in v_def)=0 then
  v_def := replace(v_def, ' v_new_mmr integer;', E' v_new_mmr integer;\n v_total_matches integer;\n v_confirmed_matches integer;\n v_season_id bigint;');
 end if;
 v_def := replace(v_def, ' select * into v_match from public.selectivo_matches m where m.id=p_match_id for update;',
  E' select * into v_match from public.selectivo_matches m where m.id=p_match_id for update;\n select count(*) into v_total_matches from public.selectivo_matches where series_id=v_series_id;');
 v_def := replace(v_def,
  '  insert into public.selectivo_mmr_ledger(person_id,series_id,match_id,delta,effective_mmr_after) values(v_player.person_id,v_match.series_id,p_match_id,v_delta,v_new_mmr) on conflict(person_id,match_id) do nothing;',
  E'  insert into public.selectivo_mmr_ledger(person_id,series_id,match_id,delta,effective_mmr_after) values(v_player.person_id,v_match.series_id,p_match_id,v_delta,v_new_mmr) on conflict(person_id,match_id) do nothing;\n  select id into v_season_id from public.seasons where is_current=true limit 1;\n  update public.selectivo_player_profiles p set current_tier_id=st.tier_id,updated_at=now() from public.season_tier_settings st where p.person_id=v_player.person_id and st.season_id=v_season_id and st.is_active=true and v_new_mmr between st.mmr_min and st.mmr_max and p.current_tier_id is distinct from st.tier_id;');
 v_def := replace(v_def,
  ' if (select count(*) from public.selectivo_matches m where m.series_id=v_match.series_id and m.status=''confirmed'')=3 then',
  E' select count(*) into v_confirmed_matches from public.selectivo_matches m where m.series_id=v_match.series_id and m.status=''confirmed'';\n if v_confirmed_matches=v_total_matches then');
 v_def := replace(v_def, ' if v_wins_home=3 or v_wins_away=3 then',
  ' if v_wins_home=v_total_matches or v_wins_away=v_total_matches then');
 if position('v_confirmed_matches=v_total_matches' in v_def)=0
    or position('v_wins_home=v_total_matches' in v_def)=0
    or position('p.current_tier_id is distinct from st.tier_id' in v_def)=0 then
  raise exception 'No se pudo adaptar de forma segura el cierre, bono o ascenso de Tier.';
 end if;
 execute v_def;
end $$;

create or replace function public.fhr_selectivo_reset_for_regular_season()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if old.is_current is true and new.is_current is true
    and old.phase='preseason' and new.phase='regular_season' then
  delete from public.selectivo_incidents;
  delete from public.selectivo_match_reports;
  delete from public.selectivo_cup_ledger;
  delete from public.selectivo_mmr_ledger;
  delete from public.selectivo_matches;
  delete from public.selectivo_series_players;
  delete from public.selectivo_series;
  delete from public.selectivo_registrations;
  delete from public.selectivo_convocations;
  delete from public.selectivo_player_profiles;
 end if;
 return new;
end;
$$;

drop trigger if exists trg_selectivo_regular_season_reset on public.seasons;
create trigger trg_selectivo_regular_season_reset
after update of phase on public.seasons
for each row execute function public.fhr_selectivo_reset_for_regular_season();
