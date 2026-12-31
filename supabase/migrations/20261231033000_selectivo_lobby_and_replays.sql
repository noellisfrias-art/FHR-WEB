alter table public.selectivo_series add column if not exists lobby_details text;
alter table public.selectivo_series_players add column if not exists replay_url text;
