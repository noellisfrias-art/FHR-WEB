create or replace function public.fhr_set_current_season(p_season_id bigint)
returns bigint
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
begin
  if not exists (
    select 1
    from public.seasons
    where id = p_season_id
      and status = 'active'
  ) then
    raise exception 'La temporada seleccionada debe existir y estar activa.';
  end if;

  update public.seasons
  set is_current = false,
      updated_at = now()
  where is_current = true
    and id <> p_season_id;

  update public.seasons
  set is_current = true,
      updated_at = now()
  where id = p_season_id;

  return p_season_id;
end;
$$;

revoke all on function public.fhr_set_current_season(bigint) from public;
revoke all on function public.fhr_set_current_season(bigint) from anon;
revoke all on function public.fhr_set_current_season(bigint) from authenticated;
grant execute on function public.fhr_set_current_season(bigint) to service_role;
