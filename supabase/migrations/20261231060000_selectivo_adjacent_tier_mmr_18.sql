create or replace function public.fhr_selectivo_generate_series(p_convocation_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
 v_conv public.selectivo_convocations%rowtype;
 v_season_id bigint;
 v_tier record;
 v_neighbor record;
 v_pair record;
 v_batch record;
 v_player record;
 v_series_id bigint;
 v_pair_id integer;
 v_home_count integer;
 v_away_count integer;
 v_home_mmr bigint;
 v_away_mmr bigint;
 v_series_ids bigint[] := '{}';
 v_total integer;
 v_candidates integer;
 v_already_paired boolean;
begin
 select * into v_conv from public.selectivo_convocations where id=p_convocation_id for update;
 if not found or v_conv.status<>'closed' then raise exception 'Cierra la convocatoria antes de generar las series.'; end if;
 if exists(select 1 from public.selectivo_series where convocation_id=p_convocation_id) then raise exception 'Esta convocatoria ya contiene series generadas.'; end if;
 select count(*) into v_total from public.selectivo_registrations where convocation_id=p_convocation_id and status='registered';
 if v_total=0 or mod(v_total,6)<>0 then raise exception 'Aún no hay un múltiplo de seis participantes.'; end if;
 select id into v_season_id from public.seasons where is_current=true limit 1;
 if v_season_id is null then raise exception 'No hay una temporada FHR vigente para validar los Tiers.'; end if;

 drop table if exists pg_temp._sel_counts;
 drop table if exists pg_temp._sel_pool;
 drop table if exists pg_temp._sel_mixed;
 drop table if exists pg_temp._sel_mixed_players;
 create temporary table _sel_counts(
  tier_id bigint primary key, sort_order integer not null, mmr_min integer not null,
  mmr_max integer not null, player_count integer not null, remainder integer not null,
  paired boolean not null default false
 ) on commit drop;
 create temporary table _sel_pool(
  registration_id bigint primary key, person_id bigint not null, tier_id bigint not null,
  mmr integer not null, sort_order integer not null, assigned boolean not null default false
 ) on commit drop;
 create temporary table _sel_mixed(
  pair_id serial primary key, upper_tier_id bigint not null, lower_tier_id bigint not null,
  upper_remainder integer not null, lower_remainder integer not null
 ) on commit drop;
 create temporary table _sel_mixed_players(
  pair_id integer not null, registration_id bigint primary key
 ) on commit drop;

 insert into _sel_counts(tier_id,sort_order,mmr_min,mmr_max,player_count,remainder)
 select t.id,t.sort_order,s.mmr_min,s.mmr_max,count(r.id)::integer,mod(count(r.id),6)::integer
 from public.season_tier_settings s
 join public.tiers t on t.id=s.tier_id and t.is_active=true
 left join public.selectivo_registrations r
  on r.tier_id=t.id and r.convocation_id=p_convocation_id and r.status='registered'
 where s.season_id=v_season_id and s.is_active=true
 group by t.id,t.sort_order,s.mmr_min,s.mmr_max
 having count(r.id)>0;
 insert into _sel_pool(registration_id,person_id,tier_id,mmr,sort_order)
 select r.id,r.person_id,r.tier_id,r.effective_mmr_at_registration,c.sort_order
 from public.selectivo_registrations r
 join _sel_counts c on c.tier_id=r.tier_id
 where r.convocation_id=p_convocation_id and r.status='registered';
 if (select count(*) from _sel_pool)<>v_total then
  raise exception 'Hay participantes inscritos en un Tier que no está activo en la temporada FHR.';
 end if;

 -- Remainders may combine only with the immediately lower Tier, and only
 -- when each selected player is within 18 MMR of the shared Tier boundary.
 for v_tier in select * from _sel_counts where remainder>0 order by sort_order loop
  select paired into v_already_paired from _sel_counts where tier_id=v_tier.tier_id;
  if v_already_paired then continue; end if;
  select * into v_neighbor from _sel_counts
   where sort_order=v_tier.sort_order+1 and remainder>0 and not paired
     and remainder+v_tier.remainder=6;
  if not found then
   raise exception 'No se pueden completar los grupos pendientes con Tiers vecinos. Se necesitan seis participantes por grupo y una mezcla válida dentro de 18 MMR del límite.';
  end if;
  insert into _sel_mixed(upper_tier_id,lower_tier_id,upper_remainder,lower_remainder)
  values(v_tier.tier_id,v_neighbor.tier_id,v_tier.remainder,v_neighbor.remainder)
  returning pair_id into v_pair_id;

  select count(*) into v_candidates from _sel_pool
   where tier_id=v_tier.tier_id and not assigned
     and mmr between v_tier.mmr_min and v_tier.mmr_min+18;
  if v_candidates<v_tier.remainder then
   raise exception 'No hay suficientes jugadores de % dentro de los 18 MMR de su límite con el Tier vecino.',(select name from public.tiers where id=v_tier.tier_id);
  end if;
  insert into _sel_mixed_players(pair_id,registration_id)
  select v_pair_id,registration_id from (
   select registration_id,row_number() over(order by mmr asc,registration_id) as rn
   from _sel_pool where tier_id=v_tier.tier_id and not assigned
    and mmr between v_tier.mmr_min and v_tier.mmr_min+18
  ) candidates where rn<=v_tier.remainder;
  update _sel_pool set assigned=true where registration_id in
   (select registration_id from _sel_mixed_players where pair_id=v_pair_id);

  select count(*) into v_candidates from _sel_pool
   where tier_id=v_neighbor.tier_id and not assigned
     and mmr between v_neighbor.mmr_max-18 and v_neighbor.mmr_max;
  if v_candidates<v_neighbor.remainder then
   raise exception 'No hay suficientes jugadores de % dentro de los 18 MMR de su límite con el Tier vecino.',(select name from public.tiers where id=v_neighbor.tier_id);
  end if;
  insert into _sel_mixed_players(pair_id,registration_id)
  select v_pair_id,registration_id from (
   select registration_id,row_number() over(order by mmr desc,registration_id) as rn
   from _sel_pool where tier_id=v_neighbor.tier_id and not assigned
    and mmr between v_neighbor.mmr_max-18 and v_neighbor.mmr_max
  ) candidates where rn<=v_neighbor.remainder;
  update _sel_pool set assigned=true where registration_id in
   (select registration_id from _sel_mixed_players where pair_id=v_pair_id);
  update _sel_counts set paired=true where tier_id in (v_tier.tier_id,v_neighbor.tier_id);
 end loop;

 -- Same-Tier series are created first; only the remaining players are mixed.
 for v_batch in
  select tier_id,group_number,min(sort_order) as sort_order from (
   select tier_id,sort_order,((row_number() over(partition by tier_id order by mmr,registration_id)-1)/6)::integer+1 as group_number
   from _sel_pool where not assigned
  ) batches group by tier_id,group_number order by min(sort_order),group_number
 loop
  insert into public.selectivo_series(convocation_id) values(p_convocation_id) returning id into v_series_id;
  v_series_ids:=array_append(v_series_ids,v_series_id);
  v_home_count:=0;v_away_count:=0;v_home_mmr:=0;v_away_mmr:=0;
  for v_player in
   select * from (
    select p.*,((row_number() over(order by mmr,registration_id)-1)/6)::integer+1 as group_number
    from _sel_pool p where tier_id=v_batch.tier_id and not assigned
   ) grouped where group_number=v_batch.group_number order by mmr,registration_id
  loop
   if v_home_count<3 and (v_away_count=3 or v_home_mmr<=v_away_mmr) then
    insert into public.selectivo_series_players(series_id,person_id,team_side,team_order,tier_id,effective_mmr_at_matchmaking,creates_lobby)
    values(v_series_id,v_player.person_id,'home',v_home_count+1,v_player.tier_id,v_player.mmr,v_home_count=0);
    v_home_count:=v_home_count+1;v_home_mmr:=v_home_mmr+v_player.mmr;
   else
    insert into public.selectivo_series_players(series_id,person_id,team_side,team_order,tier_id,effective_mmr_at_matchmaking,uploads_replays)
    values(v_series_id,v_player.person_id,'away',v_away_count+1,v_player.tier_id,v_player.mmr,v_away_count=0);
    v_away_count:=v_away_count+1;v_away_mmr:=v_away_mmr+v_player.mmr;
   end if;
   update _sel_pool set assigned=true where registration_id=v_player.registration_id;
  end loop;
  if v_home_count<>3 or v_away_count<>3 then raise exception 'No se pudo equilibrar una serie completa.'; end if;
  insert into public.selectivo_matches(series_id,match_number) values(v_series_id,1),(v_series_id,2),(v_series_id,3);
 end loop;

 for v_pair in select * from _sel_mixed order by pair_id loop
  insert into public.selectivo_series(convocation_id) values(p_convocation_id) returning id into v_series_id;
  v_series_ids:=array_append(v_series_ids,v_series_id);
  v_home_count:=0;v_away_count:=0;v_home_mmr:=0;v_away_mmr:=0;
  for v_player in
   select p.* from _sel_mixed_players mp join _sel_pool p using(registration_id)
   where mp.pair_id=v_pair.pair_id order by p.mmr,p.registration_id
  loop
   if v_home_count<3 and (v_away_count=3 or v_home_mmr<=v_away_mmr) then
    insert into public.selectivo_series_players(series_id,person_id,team_side,team_order,tier_id,effective_mmr_at_matchmaking,creates_lobby)
    values(v_series_id,v_player.person_id,'home',v_home_count+1,v_player.tier_id,v_player.mmr,v_home_count=0);
    v_home_count:=v_home_count+1;v_home_mmr:=v_home_mmr+v_player.mmr;
   else
    insert into public.selectivo_series_players(series_id,person_id,team_side,team_order,tier_id,effective_mmr_at_matchmaking,uploads_replays)
    values(v_series_id,v_player.person_id,'away',v_away_count+1,v_player.tier_id,v_player.mmr,v_away_count=0);
    v_away_count:=v_away_count+1;v_away_mmr:=v_away_mmr+v_player.mmr;
   end if;
  end loop;
  if v_home_count<>3 or v_away_count<>3 then raise exception 'No se pudo equilibrar una serie mixta.'; end if;
  insert into public.selectivo_matches(series_id,match_number) values(v_series_id,1),(v_series_id,2),(v_series_id,3);
 end loop;

 if exists(select 1 from _sel_pool where not assigned) then
  raise exception 'Quedaron participantes sin asignar; no se generó ninguna serie.';
 end if;
 update public.selectivo_registrations set status='assigned' where convocation_id=p_convocation_id and status='registered';
 update public.selectivo_convocations set status='generated',generated_at=now() where id=p_convocation_id;
 return jsonb_build_object('ok',true,'seriesIds',to_jsonb(v_series_ids),'count',cardinality(v_series_ids),'mixedSeries',(select count(*) from _sel_mixed),'boundaryMmr',18);
end;
$$;
revoke all on function public.fhr_selectivo_generate_series(bigint) from public,anon,authenticated;
grant execute on function public.fhr_selectivo_generate_series(bigint) to service_role;
