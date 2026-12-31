-- Only one Selectivo registration window may be open at a time.
-- Reopening/closing convocations on the same day remains supported.
create unique index if not exists selectivo_one_open_convocation_idx
on public.selectivo_convocations (status)
where status='open';
