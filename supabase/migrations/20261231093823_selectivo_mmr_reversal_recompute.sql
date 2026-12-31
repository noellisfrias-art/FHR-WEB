-- Restore MMR from the last remaining ledger entry, preserving per-match zero-floor behavior.
create or replace function public.fhr_selectivo_cancel_series(
 p_series_id bigint,
 p_person_id bigint,
 p_cancelled_by uuid,
 p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 v_series public.selectivo_series%rowtype;
 v_affected integer:=0;
begin
 if p_series_id is null or p_person_id is null or p_cancelled_by is null
   or nullif(pg_catalog.btrim(p_reason),'') is null then
  raise exception 'Indica serie, jugador responsable, administrador y motivo.';
 end if;

 select * into v_series
 from public.selectivo_series s
 where s.id=p_series_id
 for update;

 if not found or v_series.status<>'in_progress' then
  raise exception 'La serie no está activa.';
 end if;

 if not exists(
  select 1 from public.selectivo_series_players sp
  where sp.series_id=p_series_id and sp.person_id=p_person_id
 ) then
  raise exception 'El jugador indicado no pertenece a la serie.';
 end if;

 perform p.person_id
 from public.selectivo_player_profiles p
 where p.person_id in(
  select sp.person_id
  from public.selectivo_series_players sp
  where sp.series_id=p_series_id
 )
 order by p.person_id
 for update;

 delete from public.selectivo_mmr_ledger l where l.series_id=p_series_id;
 delete from public.selectivo_cup_ledger c where c.series_id=p_series_id;

 update public.selectivo_player_profiles p
 set effective_mmr=coalesce(
   (
    select l.effective_mmr_after
    from public.selectivo_mmr_ledger l
    where l.person_id=p.person_id
    order by l.created_at desc,l.id desc
    limit 1
   ),
   p.initial_mmr
  ),
  updated_at=now()
 where p.person_id in(
  select sp.person_id
  from public.selectivo_series_players sp
  where sp.series_id=p_series_id
 );

 get diagnostics v_affected=row_count;

 update public.selectivo_matches m
 set status='cancelled'
 where m.series_id=p_series_id and m.status<>'cancelled';

 update public.selectivo_series s
 set status='cancelled',
     cancelled_by=p_cancelled_by,
     cancellation_reason=pg_catalog.left(p_reason,1000),
     cancelled_at=now()
 where s.id=p_series_id;

 update public.selectivo_player_profiles p
 set disabled_at=now(),
     disabled_reason=pg_catalog.left(p_reason,1000),
     updated_at=now()
 where p.person_id=p_person_id;

 return jsonb_build_object(
  'status','cancelled',
  'series_id',p_series_id,
  'responsible_person_id',p_person_id,
  'profiles_recalculated',v_affected,
  'message','Serie cancelada; se revirtieron MMR y puntos. El jugador responsable quedó inhabilitado.'
 );
end;
$$;

revoke all on function public.fhr_selectivo_cancel_series(bigint,bigint,uuid,text) from public,anon,authenticated;
grant execute on function public.fhr_selectivo_cancel_series(bigint,bigint,uuid,text) to service_role;
