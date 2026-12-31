-- Record the first Draft start to preserve the global pre-Draft signing cutoff
-- even when Tiers are started one at a time.
alter table public.seasons add column if not exists draft_started_at timestamptz;

do $$
declare
  v_definition text;
  v_old text;
  v_new text;
begin
  select pg_get_functiondef('public.fhr_start_season_tier_draft(bigint,bigint,uuid)'::regprocedure)
    into v_definition;

  v_old := '  v_inserted integer:=0;';
  v_new := '  v_inserted integer:=0; v_draft_started_at timestamptz;';
  if position(v_old in v_definition)=0 then raise exception 'No se encontró la declaración esperada para actualizar el inicio del Draft.'; end if;
  v_definition := replace(v_definition,v_old,v_new);

  v_old := '  if p_actor_id is null then raise exception ''No se pudo identificar al administrador.''; end if;';
  v_new := v_old || E'\n  v_draft_started_at:=coalesce(v_season.draft_started_at,now());';
  if position(v_old in v_definition)=0 then raise exception 'No se encontró la validación del administrador.'; end if;
  v_definition := replace(v_definition,v_old,v_new);

  v_old := 'where pa.season_id=p_season_id and pa.status=''active'' and t.tier_id=p_tier_id and spp.player_status in (''FA'',''DE'')';
  v_new := v_old || E'\n      and coalesce(pa.joined_at,''-infinity''::timestamptz)<=v_draft_started_at';
  if position(v_old in v_definition)=0 then raise exception 'No se encontró el filtro de elegibilidad de fichajes previos.'; end if;
  v_definition := replace(v_definition,v_old,v_new);

  v_old := 'update public.seasons set draft_status=''in_progress'',updated_at=now() where id=p_season_id and draft_status=''pending'';';
  v_new := 'update public.seasons set draft_status=''in_progress'',draft_started_at=coalesce(draft_started_at,v_draft_started_at),updated_at=now() where id=p_season_id and draft_status in (''pending'',''in_progress'');';
  if position(v_old in v_definition)=0 then raise exception 'No se encontró la actualización del estado de temporada.'; end if;
  v_definition := replace(v_definition,v_old,v_new);

  execute v_definition;
end $$;
