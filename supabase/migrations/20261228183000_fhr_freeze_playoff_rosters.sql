DO $migration$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='fhr_assign_player';
  IF v_def IS NULL THEN RAISE EXCEPTION 'Function public.fhr_assign_player was not found'; END IF;
  IF position('if v_phase not in (''preseason'', ''regular_season'', ''playoffs'')' in v_def)=0 THEN
    RAISE EXCEPTION 'Could not locate fhr_assign_player phase guard';
  END IF;
  v_def := replace(v_def,
    'if v_phase not in (''preseason'', ''regular_season'', ''playoffs'')',
    'if v_phase not in (''preseason'', ''regular_season'')');
  v_def := replace(v_def,
    'No se pueden agregar jugadores durante esta fase de la temporada.',
    'Las altas de jugadores están bloqueadas durante esta fase de la temporada.');
  EXECUTE v_def;
END
$migration$;

DO $migration$
DECLARE v_def text;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_def
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname='fhr_release_player';
  IF v_def IS NULL THEN RAISE EXCEPTION 'Function public.fhr_release_player was not found'; END IF;
  IF position('if v_phase not in (''preseason'', ''regular_season'', ''playoffs'')' in v_def)=0 THEN
    RAISE EXCEPTION 'Could not locate fhr_release_player phase guard';
  END IF;
  v_def := replace(v_def,
    'if v_phase not in (''preseason'', ''regular_season'', ''playoffs'')',
    'if v_phase not in (''preseason'', ''regular_season'')');
  v_def := replace(v_def,
    'Las bajas están bloqueadas durante la fase actual.',
    'Las bajas están bloqueadas durante playoffs y las fases de cierre.');
  EXECUTE v_def;
END
$migration$;