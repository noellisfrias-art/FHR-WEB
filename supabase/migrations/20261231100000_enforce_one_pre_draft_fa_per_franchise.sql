DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_get_functiondef(p.oid)
    INTO v_def
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'fhr_assign_player'
    AND pg_get_function_identity_arguments(p.oid) = 'p_actor_auth_user_id uuid, p_person_id bigint, p_team_id bigint, p_season_id bigint'
  LIMIT 1;

  IF v_def IS NULL THEN
    RAISE EXCEPTION 'Function public.fhr_assign_player was not found';
  END IF;

  v_old := 'v_phase text;';
  v_new := v_old || E'\n  v_draft_status text;';
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'Could not locate phase variable declaration';
  END IF;
  v_def := replace(v_def, v_old, v_new);

  v_old := 'select s.id, s.phase into v_season_id, v_phase';
  v_new := 'select s.id, s.phase, s.draft_status into v_season_id, v_phase, v_draft_status';
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'Could not locate active season select';
  END IF;
  v_def := replace(v_def, v_old, v_new);

  v_old := 'where s.id = p_season_id and s.is_current = true and s.status = ''active'';';
  v_new := 'where s.id = p_season_id and s.is_current = true and s.status = ''active'' for update;';
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'Could not locate active season filter';
  END IF;
  v_def := replace(v_def, v_old, v_new);

  v_old := E'  if v_player_status is null or v_player_status not in (''DE'', ''FA'') then\n    raise exception ''Solo se pueden fichar jugadores DE o FA. Los PFA no son elegibles.'';\n  end if;';
  v_new := v_old || E'\n\n  -- Before the Draft starts, each franchise may sign only one distinct FA across all its Tiers.\n  -- Historical/released assignments count, while rehiring the same FA does not consume another slot.\n  if v_phase = ''preseason'' and v_draft_status = ''pending'' and v_player_status = ''FA'' and exists (\n    select 1\n    from public.player_assignments prior_pa\n    join public.teams prior_team on prior_team.id = prior_pa.team_id\n    join public.season_player_participation prior_spp\n      on prior_spp.person_id = prior_pa.person_id\n     and prior_spp.season_id = prior_pa.season_id\n    where prior_pa.season_id = v_season_id\n      and prior_team.franchise_id = v_franchise_id\n      and prior_pa.assignment_type = ''free_agent''\n      and prior_spp.player_status = ''FA''\n      and prior_pa.person_id <> p_person_id\n  ) then\n    raise exception ''Esta franquicia ya contrató su FA permitido antes del Draft. Podrá fichar más agentes libres cuando el Draft haya iniciado.'';\n  end if;';
  IF position(v_old IN v_def) = 0 THEN
    RAISE EXCEPTION 'Could not locate player status validation';
  END IF;
  v_def := replace(v_def, v_old, v_new);

  EXECUTE v_def;
END
$migration$;
