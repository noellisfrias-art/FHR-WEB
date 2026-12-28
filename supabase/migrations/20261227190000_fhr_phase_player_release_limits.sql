alter table public.player_release_history
  add column if not exists phase text;

update public.player_release_history h
set phase = s.phase
from public.seasons s
where s.id = h.season_id
  and h.phase is null;

create or replace function public.fhr_record_player_release()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_franchise_id bigint;
  v_phase text;
begin
  if old.status = 'active' and new.status = 'released' then
    if new.released_by is null then
      raise exception 'La liberación debe identificar al administrador responsable.';
    end if;

    select t.franchise_id into v_franchise_id
    from public.teams t
    where t.id = old.team_id;

    if v_franchise_id is null then
      raise exception 'No se encontró la franquicia del equipo.';
    end if;

    select s.phase into v_phase
    from public.seasons s
    where s.id = new.season_id;

    insert into public.player_release_history
      (assignment_id, person_id, team_id, season_id, franchise_id, released_by, released_at, status, phase)
    values
      (old.id, old.person_id, old.team_id, old.season_id, v_franchise_id,
       new.released_by, coalesce(new.left_at, now()), 'released', v_phase);
  end if;
  return new;
end;
$function$;

create or replace function public.fhr_release_player(
  p_assignment_id bigint,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_assignment public.player_assignments%rowtype;
  v_franchise_id bigint;
  v_phase text;
  v_status text;
  v_season_id bigint;
  v_limit integer;
  v_count integer;
  v_updated jsonb;
begin
  if p_actor_id is null then
    raise exception 'La liberación debe identificar al administrador responsable.';
  end if;

  select s.id, s.status, s.phase
    into v_season_id, v_status, v_phase
  from public.seasons s
  where s.is_current = true
  limit 1;

  if v_season_id is null or v_status <> 'active' then
    raise exception 'No hay una temporada vigente activa para liberar jugadores.';
  end if;

  if v_phase not in ('preseason', 'regular_season', 'playoffs') then
    raise exception 'Las bajas están bloqueadas durante la fase actual.';
  end if;

  select pa.* into v_assignment
  from public.player_assignments pa
  where pa.id = p_assignment_id
    and pa.season_id = v_season_id
    and pa.status = 'active'
  for update;

  if not found then
    raise exception 'No existe una asignación activa en la temporada vigente.';
  end if;

  select t.franchise_id into v_franchise_id
  from public.teams t
  where t.id = v_assignment.team_id;

  if v_franchise_id is null then
    raise exception 'No se encontró la franquicia del equipo.';
  end if;

  v_limit := case
    when v_phase = 'preseason' then 7
    when v_phase in ('regular_season', 'playoffs') then 5
    else 0
  end;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_season_id::text || ':' || v_franchise_id::text || ':' || v_phase, 0)
  );

  select count(*)::integer into v_count
  from public.player_release_history h
  where h.season_id = v_season_id
    and h.franchise_id = v_franchise_id
    and h.phase = v_phase
    and h.status = 'released';

  if v_count >= v_limit then
    raise exception 'Límite de bajas alcanzado: máximo % jugadores por franquicia durante esta fase. Ya se registraron % bajas.',
      v_limit, v_count;
  end if;

  update public.player_assignments pa
  set status = 'released',
      released_by = p_actor_id,
      left_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  where pa.id = v_assignment.id
    and pa.status = 'active'
  returning pg_catalog.to_jsonb(pa) into v_updated;

  if v_updated is null then
    raise exception 'La asignación cambió; actualiza la plantilla e inténtalo de nuevo.';
  end if;

  return v_updated;
end;
$function$;

revoke all on function public.fhr_release_player(bigint, uuid) from public, anon, authenticated;
grant execute on function public.fhr_release_player(bigint, uuid) to service_role;
