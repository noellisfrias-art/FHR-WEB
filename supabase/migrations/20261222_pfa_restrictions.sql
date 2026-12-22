-- FHR: enforce permanent free agent (PFA) restrictions at the database layer.
-- PFA players remain free for the entire season: no draft/team assignment,
-- transfer, exchange, release request, or recruitment request may include them.

begin;

create or replace function public.guard_pfa_player_assignment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'active'
     and exists (
       select 1
       from public.season_player_participation spp
       where spp.person_id = new.person_id
         and spp.season_id = new.season_id
         and spp.player_status = 'PFA'
     ) then
    raise exception 'Un jugador PFA es agente libre permanente y no puede recibir asignación de equipo durante la temporada.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_pfa_player_assignment on public.player_assignments;
create trigger guard_pfa_player_assignment
before insert or update of person_id, season_id, status
on public.player_assignments
for each row execute function public.guard_pfa_player_assignment();

create or replace function public.guard_pfa_transfer_request_creation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_current_season_id bigint;
begin
  if new.person_id is null
     or new.request_type not in ('transfer', 'exchange', 'release', 'recruitment') then
    return new;
  end if;

  select s.id into v_current_season_id
  from public.seasons s
  where s.is_current = true
  limit 1;

  if v_current_season_id is not null
     and exists (
       select 1
       from public.season_player_participation spp
       where spp.person_id = new.person_id
         and spp.season_id = v_current_season_id
         and spp.player_status = 'PFA'
     ) then
    raise exception 'Un jugador PFA no puede ser incluido en solicitudes de transferencia, intercambio, liberación o incorporación.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_pfa_transfer_request_creation on public.transfer_requests;
create trigger guard_pfa_transfer_request_creation
before insert or update of person_id, request_type
on public.transfer_requests
for each row execute function public.guard_pfa_transfer_request_creation();

create or replace function public.guard_pfa_exchange_player()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_current_season_id bigint;
begin
  select s.id into v_current_season_id
  from public.seasons s
  where s.is_current = true
  limit 1;

  if v_current_season_id is not null
     and exists (
       select 1
       from public.season_player_participation spp
       where spp.person_id = new.person_id
         and spp.season_id = v_current_season_id
         and spp.player_status = 'PFA'
     ) then
    raise exception 'Un jugador PFA no puede participar en un intercambio durante la temporada.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_pfa_exchange_player on public.transfer_request_players;
create trigger guard_pfa_exchange_player
before insert or update of person_id
on public.transfer_request_players
for each row execute function public.guard_pfa_exchange_player();


-- Also prevent changing a player to PFA while an active team assignment remains.
create or replace function public.guard_pfa_participation_status()
returns trigger
language plpgsql
set search_path = ''
as $
begin
  if new.player_status = 'PFA'
     and exists (
       select 1
       from public.player_assignments pa
       where pa.person_id = new.person_id
         and pa.season_id = new.season_id
         and pa.status = 'active'
     ) then
    raise exception 'No se puede marcar como PFA a un jugador que conserva una asignación activa en esa temporada. Libera primero la asignación mediante el proceso autorizado.'
      using errcode = '23514';
  end if;
  return new;
end;
$;

drop trigger if exists guard_pfa_participation_status on public.season_player_participation;
create trigger guard_pfa_participation_status
before insert or update of person_id, season_id, player_status
on public.season_player_participation
for each row execute function public.guard_pfa_participation_status();

commit;
