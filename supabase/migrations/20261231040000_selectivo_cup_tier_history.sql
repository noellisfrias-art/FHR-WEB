alter table public.selectivo_cup_ledger add column tier_id bigint references public.tiers(id);
update public.selectivo_cup_ledger l set tier_id=p.current_tier_id from public.selectivo_player_profiles p where p.person_id=l.person_id and l.tier_id is null;
alter table public.selectivo_cup_ledger alter column tier_id set not null;
create or replace function public.fhr_selectivo_submit_result(p_match_id bigint,p_person_id bigint,p_home_score integer,p_away_score integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_match public.selectivo_matches%rowtype; v_side text; v_other public.selectivo_match_reports%rowtype; v_report_id bigint; v_wins_home integer; v_wins_away integer; v_player record; v_delta integer; v_new_mmr integer;
begin
 if p_home_score<0 or p_away_score<0 or p_home_score=p_away_score then raise exception 'El marcador debe tener un ganador.'; end if;
 select * into v_match from public.selectivo_matches where id=p_match_id for update;
 if not found or v_match.status in ('confirmed','cancelled') then raise exception 'El partido no acepta más resultados.'; end if;
 select team_side into v_side from public.selectivo_series_players where series_id=v_match.series_id and person_id=p_person_id;
 if v_side is null then raise exception 'No perteneces a esta serie.'; end if;
 insert into public.selectivo_match_reports(match_id,team_side,person_id,home_score,away_score)
 values(p_match_id,v_side,p_person_id,p_home_score,p_away_score)
 on conflict(match_id,team_side) do update set person_id=excluded.person_id,home_score=excluded.home_score,away_score=excluded.away_score,submitted_at=now()
 returning id into v_report_id;
 select * into v_other from public.selectivo_match_reports where match_id=p_match_id and team_side<>v_side;
 if not found then return jsonb_build_object('status','pending','message','Resultado recibido; falta el reporte del equipo contrario.'); end if;
 if v_other.home_score<>p_home_score or v_other.away_score<>p_away_score then
  update public.selectivo_matches set status='disputed' where id=p_match_id;
  return jsonb_build_object('status','disputed','message','Los marcadores no coinciden. Administración debe revisar la incidencia.');
 end if;
 update public.selectivo_matches set status='confirmed',home_score=p_home_score,away_score=p_away_score,confirmed_at=now() where id=p_match_id;
 for v_player in select person_id,team_side,tier_id from public.selectivo_series_players where series_id=v_match.series_id loop
  v_delta:=case when (v_player.team_side='home' and p_home_score>p_away_score) or (v_player.team_side='away' and p_away_score>p_home_score) then 9 else -9 end;
  update public.selectivo_player_profiles set effective_mmr=greatest(0,effective_mmr+v_delta),updated_at=now() where person_id=v_player.person_id returning effective_mmr into v_new_mmr;
  insert into public.selectivo_mmr_ledger(person_id,series_id,match_id,delta,effective_mmr_after) values(v_player.person_id,v_match.series_id,p_match_id,v_delta,v_new_mmr) on conflict(person_id,match_id) do nothing;
  if v_delta=9 then insert into public.selectivo_cup_ledger(person_id,series_id,match_id,tier_id,points,entry_type) values(v_player.person_id,v_match.series_id,p_match_id,v_player.tier_id,1,'win') on conflict do nothing; end if;
 end loop;
 if (select count(*) from public.selectivo_matches where series_id=v_match.series_id and status='confirmed')=3 then
  update public.selectivo_series set status='completed',completed_at=now() where id=v_match.series_id;
  select count(*) filter(where home_score>away_score),count(*) filter(where away_score>home_score) into v_wins_home,v_wins_away from public.selectivo_matches where series_id=v_match.series_id and status='confirmed';
  if v_wins_home=3 or v_wins_away=3 then
   for v_player in select person_id,team_side,tier_id from public.selectivo_series_players where series_id=v_match.series_id loop
    if (v_player.team_side='home' and v_wins_home=3) or (v_player.team_side='away' and v_wins_away=3) then
     insert into public.selectivo_cup_ledger(person_id,series_id,match_id,tier_id,points,entry_type) values(v_player.person_id,v_match.series_id,null,v_player.tier_id,2,'sweep_bonus') on conflict do nothing;
    end if;
   end loop;
  end if;
 end if;
 return jsonb_build_object('status','confirmed','series_completed',(select status='completed' from public.selectivo_series where id=v_match.series_id));
end;
$$;
revoke all on function public.fhr_selectivo_submit_result(bigint,bigint,integer,integer) from public,anon,authenticated;
grant execute on function public.fhr_selectivo_submit_result(bigint,bigint,integer,integer) to service_role;
