-- Make Selectivo result submission and series cancellation serialize on the series row.
-- Cancellation is one PostgreSQL transaction: either every reversal/state change commits or none do.

create or replace function public.fhr_selectivo_submit_result(
  p_match_id bigint,
  p_person_id bigint,
  p_home_score integer,
  p_away_score integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_series_id bigint;
  v_series public.selectivo_series%rowtype;
  v_match public.selectivo_matches%rowtype;
  v_side text;
  v_other public.selectivo_match_reports%rowtype;
  v_report_id bigint;
  v_wins_home integer;
  v_wins_away integer;
  v_player record;
  v_delta integer;
  v_new_mmr integer;
begin
  if p_home_score < 0 or p_away_score < 0 or p_home_score = p_away_score then
    raise exception 'El marcador debe tener un ganador.';
  end if;

  select m.series_id into v_series_id
  from public.selectivo_matches m
  where m.id = p_match_id;

  if not found then
    raise exception 'El partido no existe.';
  end if;

  -- Always lock the parent series before a match so cancellation and reporting
  -- cannot interleave their writes.
  select * into v_series
  from public.selectivo_series s
  where s.id = v_series_id
  for update;

  if not found or v_series.status <> 'in_progress' then
    raise exception 'La serie no acepta más resultados.';
  end if;

  select * into v_match
  from public.selectivo_matches m
  where m.id = p_match_id
  for update;

  if not found or v_match.series_id <> v_series_id or v_match.status in ('confirmed', 'cancelled') then
    raise exception 'El partido no acepta más resultados.';
  end if;

  select sp.team_side into v_side
  from public.selectivo_series_players sp
  where sp.series_id = v_match.series_id
    and sp.person_id = p_person_id;

  if v_side is null then
    raise exception 'No perteneces a esta serie.';
  end if;

  insert into public.selectivo_match_reports(match_id, team_side, person_id, home_score, away_score)
  values (p_match_id, v_side, p_person_id, p_home_score, p_away_score)
  on conflict (match_id, team_side)
  do update set
    person_id = excluded.person_id,
    home_score = excluded.home_score,
    away_score = excluded.away_score,
    submitted_at = now()
  returning id into v_report_id;

  select * into v_other
  from public.selectivo_match_reports r
  where r.match_id = p_match_id
    and r.team_side <> v_side;

  if not found then
    return jsonb_build_object('status', 'pending', 'message', 'Resultado recibido; falta el reporte del equipo contrario.');
  end if;

  if v_other.home_score <> p_home_score or v_other.away_score <> p_away_score then
    update public.selectivo_matches
    set status = 'disputed'
    where id = p_match_id;

    return jsonb_build_object('status', 'disputed', 'message', 'Los marcadores no coinciden. Administración debe revisar la incidencia.');
  end if;

  update public.selectivo_matches
  set status = 'confirmed',
      home_score = p_home_score,
      away_score = p_away_score,
      confirmed_at = now()
  where id = p_match_id;

  for v_player in
    select sp.person_id, sp.team_side, sp.tier_id
    from public.selectivo_series_players sp
    where sp.series_id = v_match.series_id
  loop
    v_delta := case
      when (v_player.team_side = 'home' and p_home_score > p_away_score)
        or (v_player.team_side = 'away' and p_away_score > p_home_score)
      then 9 else -9 end;

    update public.selectivo_player_profiles
    set effective_mmr = greatest(0, effective_mmr + v_delta),
        updated_at = now()
    where person_id = v_player.person_id
    returning effective_mmr into v_new_mmr;

    insert into public.selectivo_mmr_ledger(person_id, series_id, match_id, delta, effective_mmr_after)
    values (v_player.person_id, v_match.series_id, p_match_id, v_delta, v_new_mmr)
    on conflict (person_id, match_id) do nothing;

    if v_delta = 9 then
      insert into public.selectivo_cup_ledger(person_id, series_id, match_id, tier_id, points, entry_type)
      values (v_player.person_id, v_match.series_id, p_match_id, v_player.tier_id, 1, 'win')
      on conflict do nothing;
    end if;
  end loop;

  if (
    select count(*)
    from public.selectivo_matches m
    where m.series_id = v_match.series_id
      and m.status = 'confirmed'
  ) = 3 then
    update public.selectivo_series
    set status = 'completed',
        completed_at = now()
    where id = v_match.series_id;

    select
      count(*) filter (where m.home_score > m.away_score),
      count(*) filter (where m.away_score > m.home_score)
    into v_wins_home, v_wins_away
    from public.selectivo_matches m
    where m.series_id = v_match.series_id
      and m.status = 'confirmed';

    if v_wins_home = 3 or v_wins_away = 3 then
      for v_player in
        select sp.person_id, sp.team_side, sp.tier_id
        from public.selectivo_series_players sp
        where sp.series_id = v_match.series_id
      loop
        if (v_player.team_side = 'home' and v_wins_home = 3)
          or (v_player.team_side = 'away' and v_wins_away = 3) then
          insert into public.selectivo_cup_ledger(person_id, series_id, match_id, tier_id, points, entry_type)
          values (v_player.person_id, v_match.series_id, null, v_player.tier_id, 2, 'sweep_bonus')
          on conflict do nothing;
        end if;
      end loop;
    end if;
  end if;

  return jsonb_build_object(
    'status', 'confirmed',
    'series_completed', (
      select s.status = 'completed'
      from public.selectivo_series s
      where s.id = v_match.series_id
    )
  );
end;
$$;

create or replace function public.fhr_selectivo_cancel_series(
  p_series_id bigint,
  p_person_id bigint,
  p_cancelled_by uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_series public.selectivo_series%rowtype;
  v_affected integer := 0;
begin
  if p_series_id is null or p_person_id is null or p_cancelled_by is null
    or nullif(pg_catalog.btrim(p_reason), '') is null then
    raise exception 'Indica serie, jugador responsable, administrador y motivo.';
  end if;

  select * into v_series
  from public.selectivo_series s
  where s.id = p_series_id
  for update;

  if not found or v_series.status <> 'in_progress' then
    raise exception 'La serie no está activa.';
  end if;

  if not exists (
    select 1
    from public.selectivo_series_players sp
    where sp.series_id = p_series_id
      and sp.person_id = p_person_id
  ) then
    raise exception 'El jugador indicado no pertenece a la serie.';
  end if;

  -- Lock profiles in stable order before recalculating their effective MMR.
  perform p.person_id
  from public.selectivo_player_profiles p
  where p.person_id in (
    select distinct l.person_id
    from public.selectivo_mmr_ledger l
    where l.series_id = p_series_id
  )
  order by p.person_id
  for update;

  delete from public.selectivo_mmr_ledger l
  where l.series_id = p_series_id;

  delete from public.selectivo_cup_ledger c
  where c.series_id = p_series_id;

  update public.selectivo_player_profiles p
  set effective_mmr = greatest(
        0,
        p.initial_mmr + coalesce((
          select sum(l.delta)
          from public.selectivo_mmr_ledger l
          where l.person_id = p.person_id
        ), 0)
      ),
      updated_at = now()
  where p.person_id in (
    select distinct sp.person_id
    from public.selectivo_series_players sp
    where sp.series_id = p_series_id
  );

  get diagnostics v_affected = row_count;

  update public.selectivo_matches m
  set status = 'cancelled'
  where m.series_id = p_series_id
    and m.status <> 'cancelled';

  update public.selectivo_series s
  set status = 'cancelled',
      cancelled_by = p_cancelled_by,
      cancellation_reason = pg_catalog.left(p_reason, 1000),
      cancelled_at = now()
  where s.id = p_series_id;

  update public.selectivo_player_profiles p
  set disabled_at = now(),
      disabled_reason = pg_catalog.left(p_reason, 1000),
      updated_at = now()
  where p.person_id = p_person_id;

  return jsonb_build_object(
    'status', 'cancelled',
    'series_id', p_series_id,
    'responsible_person_id', p_person_id,
    'profiles_recalculated', v_affected,
    'message', 'Serie cancelada; se revirtieron MMR y puntos. El jugador responsable quedó inhabilitado.'
  );
end;
$$;

revoke all on function public.fhr_selectivo_submit_result(bigint, bigint, integer, integer) from public, anon, authenticated;
grant execute on function public.fhr_selectivo_submit_result(bigint, bigint, integer, integer) to service_role;

revoke all on function public.fhr_selectivo_cancel_series(bigint, bigint, uuid, text) from public, anon, authenticated;
grant execute on function public.fhr_selectivo_cancel_series(bigint, bigint, uuid, text) to service_role;
