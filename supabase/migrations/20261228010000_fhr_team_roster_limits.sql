DO $migration$
DECLARE v_def text; v_old text; v_new text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='fhr_assign_player';
  IF v_def IS NULL THEN RAISE EXCEPTION 'Function public.fhr_assign_player was not found'; END IF;

  v_old := 'v_assignment_id bigint;';
  v_new := 'v_assignment_id bigint;' || E'\n  v_phase text;\n  v_roster_count integer := 0;\n  v_roster_limit integer := 0;';
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'Could not locate assignment variable declaration'; END IF;
  v_def := replace(v_def,v_old,v_new);

  v_old := 'select s.id into v_season_id';
  v_new := 'select s.id, s.phase into v_season_id, v_phase';
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'Could not locate active season query'; END IF;
  v_def := replace(v_def,v_old,v_new);

  v_old := E'  if v_season_id is null then\n    raise exception ''La temporada solicitada no está activa y marcada como actual.'';\n  end if;';
  v_new := v_old || E'\n  if v_phase not in (''preseason'', ''regular_season'', ''playoffs'') then\n    raise exception ''No se pueden agregar jugadores durante esta fase de la temporada.'';\n  end if;\n  v_roster_limit := case when v_phase = ''preseason'' then 7 else 5 end;\n  select count(*)::integer into v_roster_count\n  from public.player_assignments pa\n  where pa.season_id = v_season_id and pa.team_id = p_team_id and pa.status = ''active'';\n  if v_roster_count >= v_roster_limit then\n    raise exception ''El equipo alcanzó el máximo de % jugadores permitidos para esta fase. Actualmente tiene %.'', v_roster_limit, v_roster_count;\n  end if;';
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'Could not locate active season validation'; END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;
END
$migration$;

DO $migration$
DECLARE v_def text; v_old text; v_new text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='fhr_change_season_phase';
  IF v_def IS NULL THEN RAISE EXCEPTION 'Function public.fhr_change_season_phase was not found'; END IF;

  v_old := E'  if p_phase = ''closing'' then\n    select count(*)::integer into v_pending';
  v_new := E'  if p_phase = ''regular_season'' then\n    if exists (\n      select 1\n      from public.player_assignments pa\n      join public.teams t on t.id = pa.team_id\n      where pa.season_id = p_season_id\n        and pa.status = ''active''\n      group by pa.team_id\n      having count(*) > 5\n    ) then\n      raise exception using errcode = ''P0001'', message = ''No se puede iniciar la temporada regular: todos los equipos deben tener como máximo 5 jugadores inscritos.'';\n    end if;\n  end if;\n\n' || v_old;
  IF position(v_old in v_def)=0 THEN RAISE EXCEPTION 'Could not locate closing-phase validation'; END IF;
  v_def := replace(v_def,v_old,v_new);
  EXECUTE v_def;
END
$migration$;