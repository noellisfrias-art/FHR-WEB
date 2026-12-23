alter table public.seasons
  add column if not exists phase text not null default 'preseason',
  add column if not exists playoffs_start_date date;

alter table public.seasons
  drop constraint if exists seasons_valid_phase,
  add constraint seasons_valid_phase
    check (phase = any (array['preseason','regular_season','playoffs','closing'])),
  drop constraint if exists seasons_valid_playoffs_date,
  add constraint seasons_valid_playoffs_date
    check (playoffs_start_date is null or start_date is null or playoffs_start_date >= start_date),
  drop constraint if exists seasons_valid_end_after_playoffs,
  add constraint seasons_valid_end_after_playoffs
    check (end_date is null or playoffs_start_date is null or end_date >= playoffs_start_date);

comment on column public.seasons.phase is 'Fase deportiva: preseason, regular_season, playoffs o closing.';
comment on column public.seasons.playoffs_start_date is 'Fecha oficial de inicio de playoffs; zona horaria de referencia America/Mexico_City.';

insert into public.seasons (name, season_number, start_date, playoffs_start_date, end_date, status, is_current, draft_status, phase)
values ('Temporada 0', 0, null, null, null, 'active', true, 'pending', 'preseason')
on conflict (season_number) do nothing;
