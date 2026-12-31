create or replace function public.fhr_selectivo_generate_series(p_convocation_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
 v_conv public.selectivo_convocations%rowtype;
 v_tier record;
 v_batch record;
 v_player record;
 v_series_id bigint;
 v_home_count integer;
 v_away_count integer;
 v_home_mmr bigint;
 v_away_mmr bigint;
 v_series_ids bigint[] := '{}';
 v_total integer;
begin
 select * into v_conv from public.selectivo_convocations where id=p_convocation_id for update;
 if not found or v_conv.status<>'closed' then raise exception 'Cierra la convocatoria antes de generar las series.'; end if;
 if exists(select 1 from public.selectivo_series where convocation_id=p_convocation_id) then raise exception 'Esta convocatoria ya contiene series generadas.'; end if;
 select count(*) into v_total from public.selectivo_registrations where convocation_id=p_convocation_id and status='registered';
 if v_total=0 or mod(v_total,6)<>0 then raise exception 'Aún no hay un múltiplo de seis participantes.'; end if;
 if exists(select 1 from public.selectivo_registrations where convocation_id=p_convocation_id and status='registered' group by tier_id having mod(count(*),6)<>0) then
  raise exception 'Hay participantes sobrantes en uno o más Tiers. Completa grupos de seis dentro de cada Tier o aplica el criterio de mezcla entre Tiers vecinos.';
 end if;
 for v_tier in
  select distinct tier_id from public.selectivo_registrations where convocation_id=p_convocation_id and status='registered' order by tier_id
 loop
  for v_batch in
   select batch_number from (
    select ((row_number() over(order by effective_mmr_at_registration,id)-1)/6)::integer+1 as batch_number
    from public.selectivo_registrations where convocation_id=p_convocation_id and status='registered' and tier_id=v_tier.tier_id
   ) batches group by batch_number order by batch_number
  loop
   insert into public.selectivo_series(convocation_id) values(p_convocation_id) returning id into v_series_id;
   v_series_ids:=array_append(v_series_ids,v_series_id);
   v_home_count:=0;v_away_count:=0;v_home_mmr:=0;v_away_mmr:=0;
   for v_player in
    select * from (
     select r.*,((row_number() over(order by effective_mmr_at_registration,id)-1)/6)::integer+1 as batch_number
     from public.selectivo_registrations r
     where convocation_id=p_convocation_id and status='registered' and tier_id=v_tier.tier_id
    ) grouped where batch_number=v_batch.batch_number
    order by effective_mmr_at_registration,id
   loop
    if v_home_count<3 and (v_away_count=3 or v_home_mmr<=v_away_mmr) then
     insert into public.selectivo_series_players(series_id,person_id,team_side,team_order,tier_id,effective_mmr_at_matchmaking,creates_lobby)
     values(v_series_id,v_player.person_id,'home',v_home_count+1,v_player.tier_id,v_player.effective_mmr_at_registration,v_home_count=0);
     v_home_count:=v_home_count+1;v_home_mmr:=v_home_mmr+v_player.effective_mmr_at_registration;
    else
     insert into public.selectivo_series_players(series_id,person_id,team_side,team_order,tier_id,effective_mmr_at_matchmaking,uploads_replays)
     values(v_series_id,v_player.person_id,'away',v_away_count+1,v_player.tier_id,v_player.effective_mmr_at_registration,v_away_count=0);
     v_away_count:=v_away_count+1;v_away_mmr:=v_away_mmr+v_player.effective_mmr_at_registration;
    end if;
   end loop;
   if v_home_count<>3 or v_away_count<>3 then raise exception 'No se pudo equilibrar una serie completa.'; end if;
   insert into public.selectivo_matches(series_id,match_number) values(v_series_id,1),(v_series_id,2),(v_series_id,3);
  end loop;
 end loop;
 update public.selectivo_registrations set status='assigned' where convocation_id=p_convocation_id and status='registered';
 update public.selectivo_convocations set status='generated',generated_at=now() where id=p_convocation_id;
 return jsonb_build_object('ok',true,'seriesIds',to_jsonb(v_series_ids),'count',cardinality(v_series_ids));
end;
$$;
revoke all on function public.fhr_selectivo_generate_series(bigint) from public,anon,authenticated;
grant execute on function public.fhr_selectivo_generate_series(bigint) to service_role;
