-- Prevent active GMs and AGMs from playing for a different franchise.
create or replace function public.enforce_staff_franchise_player_exclusivity()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  target_franchise_id bigint;
  staff_franchise_id bigint;
begin
  if new.status <> 'active' then
    return new;
  end if;

  select t.franchise_id
    into target_franchise_id
  from public.teams t
  where t.id = new.team_id
    and t.is_active = true;

  if target_franchise_id is null then
    raise exception 'No se puede asignar el jugador: el equipo no existe o está inactivo.'
      using errcode = '23514';
  end if;

  select fs.franchise_id
    into staff_franchise_id
  from public.franchise_staff fs
  where fs.person_id = new.person_id
    and fs.is_active = true
    and fs.role in ('GM', 'AGM')
    and (fs.start_date is null or fs.start_date <= (now() at time zone 'America/Mexico_City')::date)
    and (fs.end_date is null or fs.end_date >= (now() at time zone 'America/Mexico_City')::date)
  order by case when fs.role = 'GM' then 0 else 1 end, fs.id
  limit 1;

  if staff_franchise_id is not null
     and staff_franchise_id <> target_franchise_id then
    raise exception 'Un GM o AGM solo puede jugar en la franquicia donde ejerce su cargo.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_staff_franchise_player_exclusivity
  on public.player_assignments;

create trigger enforce_staff_franchise_player_exclusivity
before insert or update of person_id, team_id, status
on public.player_assignments
for each row
execute function public.enforce_staff_franchise_player_exclusivity();
