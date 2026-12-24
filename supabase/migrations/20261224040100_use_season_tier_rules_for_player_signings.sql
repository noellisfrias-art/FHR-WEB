-- Use the active season's archived Tier rules when validating MMR and Salary Cap.
CREATE OR REPLACE FUNCTION public.fhr_assign_player(p_actor_auth_user_id uuid, p_person_id bigint, p_team_id bigint, p_season_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor_person_id bigint;
  v_franchise_id bigint;
  v_team_tier_id bigint;
  v_player_tier_id bigint;
  v_mmr integer;
  v_season_id bigint;
  v_player_status text;
  v_cap integer;
  v_mmr_min integer;
  v_mmr_max integer;
  v_used integer;
  v_unpriced integer;
  v_assignment_id bigint;
  v_is_super_admin boolean := false;
  v_is_staff boolean := false;
  v_target_staff_franchise bigint;
begin
  select exists (
    select 1 from public.admin_users au
    where au.auth_user_id = p_actor_auth_user_id
      and au.is_active = true and au.role in ('super_admin', 'operations_admin')
  ) into v_is_super_admin;

  select p.id into v_actor_person_id
  from public.people p
  where p.auth_user_id = p_actor_auth_user_id
    and p.is_active = true
    and p.registration_status = 'approved'
  limit 1;

  select t.franchise_id, t.tier_id
    into v_franchise_id, v_team_tier_id
  from public.teams t
  where t.id = p_team_id and t.is_active = true;

  if v_franchise_id is null then
    raise exception 'El equipo no existe o está inactivo.';
  end if;

  perform 1 from public.franchises f where f.id = v_franchise_id for update;
  perform 1 from public.people p where p.id = p_person_id for update;

  if not v_is_super_admin then
    if v_actor_person_id is null then
      raise exception 'No tienes una identidad de jugador vinculada para gestionar esta franquicia.';
    end if;
    select exists (
      select 1 from public.franchise_staff fs
      where fs.person_id = v_actor_person_id
        and fs.franchise_id = v_franchise_id
        and fs.role in ('GM','AGM')
        and fs.is_active = true
        and (fs.start_date is null or fs.start_date <= (now() at time zone 'America/Mexico_City')::date)
        and (fs.end_date is null or fs.end_date >= (now() at time zone 'America/Mexico_City')::date)
    ) into v_is_staff;
    if not v_is_staff then
      raise exception 'Solo el GM o AGM de esta franquicia puede realizar fichajes.';
    end if;
  end if;

  select s.id into v_season_id
  from public.seasons s
  where s.id = p_season_id and s.is_current = true and s.status = 'active';
  if v_season_id is null then
    raise exception 'La temporada solicitada no está activa y marcada como actual.';
  end if;

  if not exists (
    select 1 from public.people p
    where p.id = p_person_id
      and p.is_active = true
      and p.registration_status = 'approved'
      and p.auth_user_id is not null
      and p.discord_user_id is not null
  ) then
    raise exception 'El jugador no está aprobado, activo o vinculado con Discord.';
  end if;

  select spp.player_status into v_player_status
  from public.season_player_participation spp
  where spp.person_id = p_person_id
    and spp.season_id = v_season_id;

  if v_player_status is null or v_player_status not in ('DE', 'FA') then
    raise exception 'Solo se pueden fichar jugadores DE o FA. Los PFA no son elegibles.';
  end if;

  select r.tier_id, r.mmr
    into v_player_tier_id, v_mmr
  from public.player_season_tier_reviews r
  where r.person_id = p_person_id
    and r.season_id = v_season_id
    and r.tracker_status = 'verified'
    and r.tier_id is not null
    and r.mmr is not null
  order by r.reviewed_at desc nulls last, r.id desc
  limit 1;

  if v_player_tier_id is null or v_mmr is null then
    raise exception 'El jugador necesita una revisión MMR verificada antes de ser fichado.';
  end if;

  if v_player_tier_id <> v_team_tier_id then
    raise exception 'El Tier del jugador no coincide con el Tier del equipo.';
  end if;

  if exists (
    select 1 from public.player_assignments pa
    where pa.person_id = p_person_id
      and pa.season_id = v_season_id
      and pa.status = 'active'
  ) then
    raise exception 'El jugador ya tiene una asignación activa en esta temporada.';
  end if;

  select fs.franchise_id into v_target_staff_franchise
  from public.franchise_staff fs
  where fs.person_id = p_person_id
    and fs.role in ('GM','AGM')
    and fs.is_active = true
    and (fs.start_date is null or fs.start_date <= (now() at time zone 'America/Mexico_City')::date)
    and (fs.end_date is null or fs.end_date >= (now() at time zone 'America/Mexico_City')::date)
  order by fs.id desc limit 1;

  if v_target_staff_franchise is not null and v_target_staff_franchise <> v_franchise_id then
    raise exception 'Un GM o AGM solo puede jugar en la franquicia donde ejerce su cargo.';
  end if;

  select sts.mmr_min, sts.mmr_max, sts.salary_cap
    into v_mmr_min, v_mmr_max, v_cap
  from public.season_tier_settings sts
  where sts.season_id = v_season_id
    and sts.tier_id = v_team_tier_id
    and sts.is_active = true;
  if v_cap is null then
    raise exception 'El Tier no tiene configuración activa de MMR y Salary Cap para esta temporada.';
  end if;
  if v_mmr < v_mmr_min or v_mmr > v_mmr_max then
    raise exception 'El MMR del jugador está fuera del rango permitido para este Tier en la temporada.';
  end if;

  with latest_reviews as (
    select distinct on (r.person_id) r.person_id, r.mmr, r.tier_id
    from public.player_season_tier_reviews r
    join public.player_assignments pa
      on pa.person_id = r.person_id and pa.season_id = v_season_id and pa.status = 'active'
    where r.season_id = v_season_id and r.tracker_status = 'verified'
    order by r.person_id, r.reviewed_at desc nulls last, r.id desc
  )
  select
    coalesce(sum(lr.mmr),0)::integer,
    count(*) filter (where lr.person_id is null)::integer
  into v_used, v_unpriced
  from public.player_assignments pa
  join public.teams tm on tm.id = pa.team_id
  left join latest_reviews lr on lr.person_id = pa.person_id
  where pa.season_id = v_season_id
    and pa.status = 'active'
    and tm.franchise_id = v_franchise_id
    and tm.tier_id = v_team_tier_id;

  if v_unpriced > 0 then
    raise exception 'El presupuesto tiene jugadores sin MMR verificado; requiere revisión administrativa.';
  end if;
  if v_used + v_mmr > v_cap then
    raise exception 'El fichaje supera el Salary Cap. Disponible: %, costo del jugador: %.', v_cap - v_used, v_mmr;
  end if;

  insert into public.player_assignments
    (person_id, team_id, season_id, status, joined_at, assignment_type, approved_by)
  values
    (p_person_id, p_team_id, v_season_id, 'active', now(), 'free_agent', p_actor_auth_user_id::text)
  returning id into v_assignment_id;

  return jsonb_build_object(
    'ok', true,
    'assignment_id', v_assignment_id,
    'person_id', p_person_id,
    'team_id', p_team_id,
    'season_id', v_season_id,
    'player_status', v_player_status,
    'mmr_cost', v_mmr,
    'salary_cap', v_cap,
    'used_before', v_used,
    'available_after', v_cap - v_used - v_mmr
  );
end;
$function$

