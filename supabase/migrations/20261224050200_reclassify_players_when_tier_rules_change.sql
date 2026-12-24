create or replace function public.fhr_reclassify_season_tier_reviews(p_season_id bigint)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_updated integer;
begin
  update public.player_season_tier_reviews r
  set tier_id = (
    select st.tier_id from public.season_tier_settings st
    where st.season_id = p_season_id and st.is_active = true
      and r.mmr is not null and r.mmr between st.mmr_min and st.mmr_max
    order by st.sort_order limit 1
  )
  where r.season_id = p_season_id and r.tracker_status = 'verified';
  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;
revoke all on function public.fhr_reclassify_season_tier_reviews(bigint) from public, anon, authenticated;
grant execute on function public.fhr_reclassify_season_tier_reviews(bigint) to service_role;

create or replace function public.fhr_create_tier_with_teams(
  p_season_id bigint, p_tier_name text, p_mmr_min integer, p_mmr_max integer, p_salary_cap integer
)
returns table(tier_id bigint, tier_name text, teams_created integer)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_level integer;
  v_sort_order integer;
  v_tier_id bigint;
  v_team_count integer;
  v_season record;
  v_name text;
  v_lowest_mmr_min integer;
begin
  v_name := trim(coalesce(p_tier_name, ''));
  if length(v_name) < 1 or length(v_name) > 40 then
    raise exception 'El nombre del Tier debe tener entre 1 y 40 caracteres.';
  end if;
  if p_mmr_min < 0 or p_mmr_max <= p_mmr_min then
    raise exception 'El rango MMR debe ser válido y tener un máximo mayor al mínimo.';
  end if;
  if p_salary_cap < 0 then
    raise exception 'El Salary Cap no puede ser negativo.';
  end if;
  select id,status,phase into v_season from public.seasons where id = p_season_id for update;
  if not found then raise exception 'La temporada no existe.'; end if;
  if v_season.status <> 'active' or v_season.phase <> 'preseason' then
    raise exception 'Solo se pueden crear Tiers durante la pretemporada de una temporada activa.';
  end if;
  if exists(select 1 from public.matches where season_id = p_season_id) then
    raise exception 'No se pueden agregar Tiers después de generar el calendario.';
  end if;
  if exists(select 1 from public.tiers where lower(name) = lower(v_name)) then
    raise exception 'Ya existe un Tier con ese nombre.';
  end if;
  if exists(
    select 1 from public.season_tier_settings st
    where st.season_id = p_season_id and st.is_active = true
      and not (st.mmr_max < p_mmr_min or st.mmr_min > p_mmr_max)
  ) then
    raise exception 'El rango MMR del nuevo Tier se traslapa con otro Tier activo de esta temporada.';
  end if;
  select min(mmr_min) into v_lowest_mmr_min
  from public.season_tier_settings
  where season_id = p_season_id and is_active = true;
  if v_lowest_mmr_min is not null and p_mmr_max >= v_lowest_mmr_min then
    raise exception 'El nuevo Tier se agrega al final de la escala; su MMR máximo debe quedar por debajo del Tier activo más bajo.';
  end if;
  select coalesce(max(level),0)+1, coalesce(max(sort_order),0)+1 into v_level,v_sort_order from public.tiers;
  insert into public.tiers(name,level,sort_order,mmr_min,mmr_max,salary_cap,is_active,updated_at)
  values(v_name,v_level,v_sort_order,p_mmr_min,p_mmr_max,p_salary_cap,true,now())
  returning id into v_tier_id;
  insert into public.teams(name,franchise_id,tier_id,is_active,updated_at)
  select case when lower(left(v_name,5)) = 'tier '
              then 'Equipo ' || substring(v_name from 6)
              else 'Equipo ' || v_name end,
         f.id,v_tier_id,true,now()
  from public.franchises f where f.is_active = true
  on conflict (franchise_id,tier_id) do nothing;
  get diagnostics v_team_count = row_count;
  insert into public.season_tier_settings
    (season_id,tier_id,tier_name,tier_level,sort_order,mmr_min,mmr_max,salary_cap,is_active)
  values(p_season_id,v_tier_id,v_name,v_level,v_sort_order,p_mmr_min,p_mmr_max,p_salary_cap,true);
  perform public.fhr_reclassify_season_tier_reviews(p_season_id);
  return query select v_tier_id,v_name,v_team_count;
end;
$$;
revoke all on function public.fhr_create_tier_with_teams(bigint,text,integer,integer,integer) from public, anon, authenticated;
grant execute on function public.fhr_create_tier_with_teams(bigint,text,integer,integer,integer) to service_role;
