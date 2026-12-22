-- FHR access roles and franchise staff assignment
-- Applied to the production Supabase project on 2026-12-22.
-- All assignments are server-authorized; no browser-supplied role is trusted.

begin;

create unique index if not exists franchise_staff_one_active_role_per_franchise
  on public.franchise_staff (franchise_id, role)
  where is_active = true;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'franchise_staff_valid_dates'
      and conrelid = 'public.franchise_staff'::regclass
  ) then
    alter table public.franchise_staff
      add constraint franchise_staff_valid_dates
      check (start_date is null or end_date is null or end_date >= start_date);
  end if;
end;
$$;

drop function if exists public.assign_franchise_staff(bigint, bigint, text, date);

create or replace function public.assign_franchise_staff(
  p_franchise_id bigint,
  p_person_id bigint,
  p_role text,
  p_actor_auth_user_id uuid,
  p_start_date date default current_date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person public.people%rowtype;
  v_franchise public.franchises%rowtype;
  v_staff_id bigint;
  v_effective_start date := coalesce(p_start_date, current_date);
begin
  if p_actor_auth_user_id is null or not exists (
    select 1 from public.admin_users a
    where a.auth_user_id = p_actor_auth_user_id
      and a.role = 'super_admin'
      and a.is_active = true
  ) then
    raise exception 'Only an active FHR Super Admin can assign franchise staff'
      using errcode = '42501';
  end if;

  if p_role not in ('GM', 'AGM') then
    raise exception 'Role must be GM or AGM' using errcode = '22023';
  end if;

  select * into v_franchise
  from public.franchises
  where id = p_franchise_id and is_active = true
  for update;

  if not found then
    raise exception 'Active franchise not found' using errcode = '22023';
  end if;

  select * into v_person
  from public.people
  where id = p_person_id
  for update;

  if not found
     or v_person.is_active is distinct from true
     or v_person.registration_status is distinct from 'approved'
     or v_person.auth_user_id is null
     or v_person.discord_user_id is null then
    raise exception 'Staff member must be an active, approved player linked to Discord'
      using errcode = '22023';
  end if;

  update public.franchise_staff fs
     set is_active = false,
         end_date = greatest(
           v_effective_start - 1,
           coalesce(fs.start_date, v_effective_start - 1)
         )
   where fs.franchise_id = p_franchise_id
     and fs.role = p_role
     and fs.is_active = true;

  insert into public.franchise_staff (
    franchise_id, person_id, role, start_date, is_active, assigned_by
  )
  values (
    p_franchise_id, p_person_id, p_role, v_effective_start,
    true, p_actor_auth_user_id::text
  )
  returning id into v_staff_id;

  if p_role = 'GM' then
    update public.franchises set gm_person_id = p_person_id, updated_at = now()
    where id = p_franchise_id;
  else
    update public.franchises set agm_person_id = p_person_id, updated_at = now()
    where id = p_franchise_id;
  end if;

  return jsonb_build_object(
    'ok', true, 'staff_id', v_staff_id,
    'franchise_id', p_franchise_id,
    'person_id', p_person_id, 'role', p_role
  );
end;
$$;

revoke all on function public.assign_franchise_staff(bigint, bigint, text, uuid, date)
  from public, anon, authenticated;
grant execute on function public.assign_franchise_staff(bigint, bigint, text, uuid, date)
  to service_role;

commit;
