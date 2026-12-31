-- Independent Draft lifecycle for each active Tier.
alter table public.season_tier_settings
  add column if not exists draft_status text not null default 'pending'
  check (draft_status in ('pending','in_progress','completed'));

create or replace function public.fhr_start_season_tier_draft(p_season_id bigint,p_tier_id bigint,p_actor_id uuid)
returns jsonb language plpgsql set search_path=public as $$
declare
  v_season public.seasons%rowtype;
  v_tier_status text;
  v_reg integer;
  v_order integer;
  v_existing integer;
  v_overflow record;
  v_inserted integer:=0;
begin
  select * into v_season from public.seasons where id=p_season_id for update;
  if not found or v_season.status<>'active' or not v_season.is_current or v_season.phase<>'preseason'
    or v_season.draft_status not in ('pending','in_progress') then
    raise exception 'El Draft no está disponible para iniciar en esta temporada.';
  end if;
  if p_actor_id is null then raise exception 'No se pudo identificar al administrador.'; end if;
  select draft_status into v_tier_status from public.season_tier_settings
    where season_id=p_season_id and tier_id=p_tier_id and is_active=true for update;
  if not found or v_tier_status<>'pending' then raise exception 'Este Tier ya fue iniciado o finalizado.'; end if;
  select count(*) into v_reg from public.season_franchise_tier_registrations
    where season_id=p_season_id and tier_id=p_tier_id and status='registered';
  select count(*) into v_order from public.season_tier_draft_order
    where season_id=p_season_id and tier_id=p_tier_id;
  select count(*) into v_existing from public.season_tier_draft_picks
    where season_id=p_season_id and tier_id=p_tier_id;
  if v_reg<>12 or v_order<>84 then raise exception 'El Tier necesita 12 franquicias inscritas y 84 turnos configurados.'; end if;
  if v_existing<>0 then raise exception 'Este Tier ya contiene selecciones registradas.'; end if;
  if exists(select 1 from public.season_tier_draft_order where season_id=p_season_id and tier_id=p_tier_id
    group by franchise_id having count(*)<>7)
    or (select count(distinct franchise_id) from public.season_tier_draft_order where season_id=p_season_id and tier_id=p_tier_id)<>12 then
    raise exception 'El orden debe dar siete turnos a cada una de las doce franquicias.';
  end if;
  select f.name,count(*) roster_count into v_overflow from public.player_assignments pa
    join public.teams t on t.id=pa.team_id join public.franchises f on f.id=t.franchise_id
    where pa.season_id=p_season_id and pa.status='active' and t.tier_id=p_tier_id
    group by f.id,f.name having count(*)>7 limit 1;
  if found then raise exception 'La franquicia % supera el límite de siete jugadores en este Tier.',v_overflow.name; end if;
  if exists(select 1 from public.player_assignments pa join public.teams t on t.id=pa.team_id
    join public.season_player_participation spp on spp.season_id=p_season_id and spp.person_id=pa.person_id
    where pa.season_id=p_season_id and pa.status='active' and t.tier_id=p_tier_id and spp.player_status in ('FA','DE')
    and not exists(select 1 from public.season_franchise_tier_registrations r where r.season_id=p_season_id
      and r.tier_id=p_tier_id and r.franchise_id=t.franchise_id and r.status='registered')) then
    raise exception 'Hay jugadores fichados en una franquicia no inscrita en este Tier.';
  end if;
  if exists(select 1 from public.player_assignments pa join public.teams t on t.id=pa.team_id
    join public.season_player_participation spp on spp.season_id=p_season_id and spp.person_id=pa.person_id
    where pa.season_id=p_season_id and pa.status='active' and t.tier_id=p_tier_id and spp.player_status='DE'
    and not exists(select 1 from public.franchise_staff fs where fs.person_id=pa.person_id and fs.franchise_id=t.franchise_id
      and fs.is_active=true and fs.role in ('GM','AGM') and (fs.start_date is null or fs.start_date<=current_date)
      and (fs.end_date is null or fs.end_date>=current_date))) then
    raise exception 'Hay un jugador DE asignado que no es GM o AGM activo de esa franquicia.';
  end if;
  with eligible as (
    select pa.id assignment_id,pa.person_id,t.franchise_id,
      row_number() over(partition by t.franchise_id order by pa.joined_at nulls last,pa.id) franchise_slot
    from public.player_assignments pa join public.teams t on t.id=pa.team_id
    join public.season_player_participation spp on spp.season_id=p_season_id and spp.person_id=pa.person_id
    join public.season_franchise_tier_registrations r on r.season_id=p_season_id and r.tier_id=t.tier_id
      and r.franchise_id=t.franchise_id and r.status='registered'
    join public.people p on p.id=pa.person_id and p.is_active=true and p.registration_status='approved'
    where pa.season_id=p_season_id and pa.status='active' and t.tier_id=p_tier_id and spp.player_status in ('FA','DE')
      and (spp.player_status='FA' or exists(select 1 from public.franchise_staff fs where fs.person_id=pa.person_id
        and fs.franchise_id=t.franchise_id and fs.is_active=true and fs.role in ('GM','AGM')
        and (fs.start_date is null or fs.start_date<=current_date) and (fs.end_date is null or fs.end_date>=current_date)))
  ), slots as (
    select franchise_id,pick_number,row_number() over(partition by franchise_id order by pick_number) franchise_slot
    from public.season_tier_draft_order where season_id=p_season_id and tier_id=p_tier_id
  )
  insert into public.season_tier_draft_picks(season_id,tier_id,pick_number,franchise_id,person_id,assignment_id,picked_by,picked_at)
  select p_season_id,p_tier_id,s.pick_number,e.franchise_id,e.person_id,e.assignment_id,p_actor_id,now()
    from eligible e join slots s on s.franchise_id=e.franchise_id and s.franchise_slot=e.franchise_slot;
  get diagnostics v_inserted=row_count;
  update public.season_tier_settings set draft_status='in_progress'
    where season_id=p_season_id and tier_id=p_tier_id and draft_status='pending';
  if not found then raise exception 'El estado de este Tier cambió durante el inicio.'; end if;
  update public.seasons set draft_status='in_progress',updated_at=now() where id=p_season_id and draft_status='pending';
  return jsonb_build_object('status','in_progress','tier_id',p_tier_id,'preassigned_picks',v_inserted,
    'message','Draft de este Tier iniciado; los fichajes previos ocupan sus turnos.');
end;
$$;

create or replace function public.fhr_make_season_tier_draft_pick(
  p_season_id bigint,p_tier_id bigint,p_pick_number integer,p_person_id bigint,p_actor_id uuid
) returns jsonb language plpgsql set search_path=public as $$
declare
  v_season public.seasons%rowtype;
  v_tier_status text;
  v_franchise_id bigint;
  v_team_id bigint;
  v_person public.people%rowtype;
  v_status text;
  v_review_tier_id bigint;
  v_assignment_id bigint;
  v_pick_id bigint;
begin
  select * into v_season from public.seasons where id=p_season_id for update;
  if not found or v_season.status<>'active' or not v_season.is_current or v_season.phase<>'preseason'
    or v_season.draft_status not in ('in_progress','completed') then raise exception 'El Draft no está activo para realizar selecciones.'; end if;
  select draft_status into v_tier_status from public.season_tier_settings
    where season_id=p_season_id and tier_id=p_tier_id and is_active=true;
  if v_tier_status is distinct from 'in_progress' then raise exception 'El Draft de este Tier no está en curso.'; end if;
  if p_pick_number<1 or p_pick_number>84 then raise exception 'Número de selección no válido.'; end if;
  select franchise_id into v_franchise_id from public.season_tier_draft_order
    where season_id=p_season_id and tier_id=p_tier_id and pick_number=p_pick_number;
  if not found then raise exception 'Este pick no tiene una franquicia configurada.'; end if;
  if not exists(select 1 from public.season_franchise_tier_registrations where season_id=p_season_id
    and tier_id=p_tier_id and franchise_id=v_franchise_id and status='registered') then raise exception 'La franquicia ya no está inscrita en este Tier.'; end if;
  select * into v_person from public.people where id=p_person_id and is_active=true
    and registration_status='approved' and discord_user_id is not null and auth_user_id is not null;
  if not found then raise exception 'El jugador no está aprobado, activo y vinculado a Discord.'; end if;
  select player_status into v_status from public.season_player_participation where season_id=p_season_id and person_id=p_person_id;
  if v_status is distinct from 'DE' then raise exception 'Solo jugadores DE elegibles pueden ser seleccionados.'; end if;
  select tier_id into v_review_tier_id from public.player_season_tier_reviews
    where season_id=p_season_id and person_id=p_person_id and tracker_status='verified' order by reviewed_at desc,id desc limit 1;
  if v_review_tier_id is distinct from p_tier_id then raise exception 'El jugador no pertenece al Tier seleccionado según su MMR verificado.'; end if;
  if exists(select 1 from public.player_assignments where season_id=p_season_id and person_id=p_person_id and status='active')
    then raise exception 'El jugador ya tiene una asignación activa.'; end if;
  if exists(select 1 from public.season_tier_draft_picks where season_id=p_season_id and person_id=p_person_id)
    then raise exception 'El jugador ya fue seleccionado en esta temporada.'; end if;
  if exists(select 1 from public.season_tier_draft_picks where season_id=p_season_id and tier_id=p_tier_id and pick_number=p_pick_number)
    then raise exception 'Este pick ya tiene un jugador seleccionado.'; end if;
  select id into v_team_id from public.teams where franchise_id=v_franchise_id and tier_id=p_tier_id and is_active=true order by id limit 1;
  if v_team_id is null then raise exception 'La franquicia no tiene un equipo activo en este Tier.'; end if;
  insert into public.player_assignments(person_id,team_id,season_id,status,joined_at,approved_by,assignment_type,updated_at)
    values(p_person_id,v_team_id,p_season_id,'active',now(),p_actor_id::text,'draft',now()) returning id into v_assignment_id;
  insert into public.season_tier_draft_picks(season_id,tier_id,pick_number,franchise_id,person_id,assignment_id,picked_by)
    values(p_season_id,p_tier_id,p_pick_number,v_franchise_id,p_person_id,v_assignment_id,p_actor_id) returning id into v_pick_id;
  return jsonb_build_object('id',v_pick_id,'assignment_id',v_assignment_id,'pick_number',p_pick_number,
    'franchise_id',v_franchise_id,'person_id',p_person_id,'team_id',v_team_id);
end;
$$;

revoke all on function public.fhr_start_season_tier_draft(bigint,bigint,uuid) from public,anon,authenticated;
grant execute on function public.fhr_start_season_tier_draft(bigint,bigint,uuid) to service_role;
revoke all on function public.fhr_make_season_tier_draft_pick(bigint,bigint,integer,bigint,uuid) from public,anon,authenticated;
grant execute on function public.fhr_make_season_tier_draft_pick(bigint,bigint,integer,bigint,uuid) to service_role;
