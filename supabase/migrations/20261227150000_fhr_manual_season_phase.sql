create or replace function public.fhr_change_season_phase(
  p_season_id bigint,
  p_phase text,
  p_actor_id text,
  p_reason text default null,
  p_force_close boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_season public.seasons%rowtype;
  v_pending integer := 0;
  v_reason text := left(trim(coalesce(p_reason, '')), 500);
begin
  if p_phase not in ('preseason', 'regular_season', 'playoffs', 'closing') then
    raise exception using errcode = 'P0001', message = 'La fase solicitada no es válida.';
  end if;

  select * into v_season
  from public.seasons
  where id = p_season_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'La temporada no existe.';
  end if;

  if not (
    (v_season.phase = 'preseason' and p_phase = 'regular_season')
    or (v_season.phase = 'regular_season' and p_phase in ('playoffs', 'closing'))
    or (v_season.phase = 'playoffs' and p_phase = 'closing')
  ) then
    raise exception using errcode = 'P0001', message = 'Transición no permitida. El ciclo avanza de pretemporada a temporada regular, playoffs opcionales y cierre; una temporada cerrada no se puede reabrir.';
  end if;

  if p_phase = 'closing' then
    select count(*)::integer into v_pending
    from public.match_results mr
    join public.matches m on m.id = mr.match_id
    where m.season_id = p_season_id
      and mr.confirmed_at is null;

    if v_pending > 0 and (not coalesce(p_force_close, false) or length(v_reason) < 10) then
      raise exception using errcode = 'P0001',
        message = format('Hay %s resultado(s) pendiente(s) de validar. Resuélvelos o confirma una excepción con un motivo de al menos 10 caracteres.', v_pending);
    end if;
  end if;

  if p_phase = 'closing' then
    update public.seasons
    set phase = p_phase, status = 'completed', is_current = false, updated_at = now()
    where id = p_season_id;
  else
    update public.seasons
    set phase = p_phase, updated_at = now()
    where id = p_season_id;
  end if;

  insert into public.audit_logs (
    actor_id, action, table_name, record_id, old_data, new_data
  ) values (
    p_actor_id, 'SEASON_PHASE_CHANGE', 'seasons', p_season_id,
    jsonb_build_object('phase', v_season.phase, 'status', v_season.status, 'is_current', v_season.is_current),
    jsonb_build_object(
      'phase', p_phase,
      'status', case when p_phase = 'closing' then 'completed' else v_season.status end,
      'is_current', case when p_phase = 'closing' then false else v_season.is_current end,
      'reason', nullif(v_reason, ''),
      'pending_results_override', (v_pending > 0 and coalesce(p_force_close, false))
    )
  );

  return jsonb_build_object(
    'id', p_season_id,
    'name', v_season.name,
    'phase', p_phase,
    'status', case when p_phase = 'closing' then 'completed' else v_season.status end,
    'is_current', case when p_phase = 'closing' then false else v_season.is_current end,
    'pendingResults', v_pending
  );
end;
$$;

revoke all on function public.fhr_change_season_phase(bigint, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.fhr_change_season_phase(bigint, text, text, text, boolean) to service_role;
