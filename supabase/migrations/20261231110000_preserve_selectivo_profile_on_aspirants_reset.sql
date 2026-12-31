-- On the preseason -> regular season reset, preserve player-specific Selectivo profiles
-- and manual ineligibility flags. Reset only the Selectivo MMR baseline/current Tier
-- from the player's latest verified official season review. The general roster and
-- official MMR/Tier records are read-only inputs and are never changed.
create or replace function public.fhr_selectivo_reset_for_regular_season()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 if old.is_current is true and new.is_current is true
    and old.phase='preseason' and new.phase='regular_season' then
  delete from public.selectivo_incidents;
  delete from public.selectivo_match_reports;
  delete from public.selectivo_cup_ledger;
  delete from public.selectivo_mmr_ledger;
  delete from public.selectivo_matches;
  delete from public.selectivo_series_players;
  delete from public.selectivo_series;
  delete from public.selectivo_registrations;
  delete from public.selectivo_convocations;
  update public.selectivo_player_profiles p
  set initial_mmr=r.mmr,effective_mmr=r.mmr,
      initial_tier_id=r.tier_id,current_tier_id=r.tier_id,updated_at=now()
  from (
   select distinct on (person_id) person_id,tier_id,mmr
   from public.player_season_tier_reviews
   where season_id=new.id and tracker_status='verified'
   order by person_id,reviewed_at desc nulls last,id desc
  ) r
  where p.person_id=r.person_id;
 end if;
 return new;
end;
$$;
