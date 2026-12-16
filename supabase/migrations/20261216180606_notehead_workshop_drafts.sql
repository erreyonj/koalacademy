-- One Notehead workshop route per student. The classroom pin is not the
-- teacher code. Clients never SELECT this table; reads and writes go through
-- the functions below. The plaintext pin is posted on the board.

alter table teacher_private.settings
  add column workshop_pin_hash text;

update teacher_private.settings
set workshop_pin_hash = '$2a$08$3ttMnw6oThTGueCn5lDqY.1h/29Z7CNjZygxr2R6PNuuS6UALA1M6'
where id = 1;

alter table teacher_private.settings
  alter column workshop_pin_hash set not null;

create or replace function teacher_private.check_workshop_pin(p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_hash text;
begin
  select s.workshop_pin_hash into v_hash
  from teacher_private.settings s
  where s.id = 1;

  if v_hash is null
     or v_hash <> extensions.crypt(coalesce(p_pin, ''), v_hash) then
    raise exception 'invalid_code' using errcode = '42501';
  end if;
end;
$fn$;

revoke all on function teacher_private.check_workshop_pin(text) from public;

create or replace function teacher_private.assert_cohort(p_class text)
returns void
language plpgsql
immutable
security definer
set search_path = ''
as $fn$
begin
  if p_class not in (
    'scholars',
    'kb', 'kg', '1b', '1g', '2b', '2g',
    '3b', '3g', '4b', '4g', '5b', '5g',
    '6b', '6g', '7b', '7g', '8b', '8g'
  ) then
    raise exception 'invalid_class' using errcode = '22023';
  end if;
end;
$fn$;

revoke all on function teacher_private.assert_cohort(text) from public;

create table public.notehead_drafts (
  student_id uuid primary key references public.behavior_students (id) on delete cascade,
  class_id text not null,
  route jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.notehead_drafts enable row level security;

revoke all on table public.notehead_drafts from public, anon, authenticated;

create or replace function public.notehead_workshop_roster(p_pin text, p_class text)
returns table (id uuid, name text)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
begin
  perform teacher_private.check_workshop_pin(p_pin);
  perform teacher_private.assert_cohort(p_class);

  return query
  select st.id,
         coalesce(nullif(btrim(st.preferred_name), ''), st.first_name) as name
  from public.behavior_students st
  where st.active
    and st.cohort = p_class
  order by 2;
end;
$fn$;

create or replace function public.notehead_draft_save(
  p_pin text,
  p_class text,
  p_student uuid,
  p_route jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  perform teacher_private.check_workshop_pin(p_pin);
  perform teacher_private.assert_cohort(p_class);

  if p_route is null or jsonb_typeof(p_route) <> 'object' then
    raise exception 'invalid_route' using errcode = '22023';
  end if;
  if pg_catalog.octet_length(p_route::text) > 400000 then
    raise exception 'route_too_large' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.behavior_students st
    where st.id = p_student
      and st.cohort = p_class
      and st.active
  ) then
    raise exception 'unknown_student' using errcode = '22023';
  end if;

  insert into public.notehead_drafts (student_id, class_id, route, updated_at)
  values (p_student, p_class, p_route, pg_catalog.now())
  on conflict (student_id) do update
    set class_id = excluded.class_id,
        route = excluded.route,
        updated_at = pg_catalog.now();
end;
$fn$;

create or replace function public.notehead_draft_get(
  p_pin text,
  p_class text,
  p_student uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_route jsonb;
begin
  perform teacher_private.check_workshop_pin(p_pin);
  perform teacher_private.assert_cohort(p_class);

  if not exists (
    select 1
    from public.behavior_students st
    where st.id = p_student
      and st.cohort = p_class
      and st.active
  ) then
    raise exception 'unknown_student' using errcode = '22023';
  end if;

  select d.route into v_route
  from public.notehead_drafts d
  where d.student_id = p_student;

  return v_route;
end;
$fn$;

create or replace function public.notehead_drafts_for_teacher(p_code text, p_class text)
returns table (student_id uuid, name text, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
begin
  perform teacher_private.check_code(p_code);
  perform teacher_private.assert_cohort(p_class);

  return query
  select d.student_id,
         coalesce(nullif(btrim(st.preferred_name), ''), st.first_name) as name,
         d.updated_at
  from public.notehead_drafts d
  join public.behavior_students st on st.id = d.student_id
  where d.class_id = p_class
  order by 2;
end;
$fn$;

create or replace function public.notehead_draft_for_teacher(p_code text, p_student uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_route jsonb;
begin
  perform teacher_private.check_code(p_code);

  select d.route into v_route
  from public.notehead_drafts d
  where d.student_id = p_student;

  return v_route;
end;
$fn$;

revoke all on function public.notehead_workshop_roster(text, text) from public;
revoke all on function public.notehead_draft_save(text, text, uuid, jsonb) from public;
revoke all on function public.notehead_draft_get(text, text, uuid) from public;
revoke all on function public.notehead_drafts_for_teacher(text, text) from public;
revoke all on function public.notehead_draft_for_teacher(text, uuid) from public;

grant execute on function public.notehead_workshop_roster(text, text) to anon, authenticated;
grant execute on function public.notehead_draft_save(text, text, uuid, jsonb) to anon, authenticated;
grant execute on function public.notehead_draft_get(text, text, uuid) to anon, authenticated;
grant execute on function public.notehead_drafts_for_teacher(text, text) to anon, authenticated;
grant execute on function public.notehead_draft_for_teacher(text, uuid) to anon, authenticated;
