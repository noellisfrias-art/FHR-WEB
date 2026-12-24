alter table public.season_franchise_tier_registrations
  drop constraint if exists season_franchise_tier_registrations_status_check;
alter table public.season_franchise_tier_registrations
  add constraint season_franchise_tier_registrations_status_check
  check (status = any (array['registered'::text,'withdrawn'::text]));
