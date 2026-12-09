  -- =====================================================================
  -- ClassPulse migration 2: row-level security
  -- Helper functions + one policy per table and action.
  -- Migration 1 already enabled RLS on every table (deny-all).
  -- This file opens exactly what each role should see, nothing more.
  -- =====================================================================

  -- ---------------------------------------------------------------------
  -- 1. Helper functions
  --    security definer = runs with the owner's rights, so it can read
  --    profiles / class_teachers without being blocked by RLS itself.
  --    set search_path = public = nobody can trick it with a look-alike table.
  --    stable = same answer within one query, so Postgres can cache it.
  -- ---------------------------------------------------------------------

  -- The signed-in user's role: 'teacher' | 'leader' | 'admin' | null
create function public.my_role()
returns text
language sql stable security definer set search_path = public
as $$
  select role from public.profiles where id = (select auth.uid())
$$;

  -- The signed-in user's school
create function public.my_school_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select school_id from public.profiles where id = (select auth.uid())
$$;

  -- True if the signed-in user is assigned to teach this class
create function public.teaches_class(cid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.class_teachers
    where class_id = cid and teacher_id = (select auth.uid())
  )
$$;

  -- True if the user teaches the class, leads its school, or is admin
create function public.can_see_class(cid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.my_role() = 'admin'
      or public.teaches_class(cid)
      or (
        public.my_role() = 'leader'
        and exists (
          select 1 from public.classes c
          where c.id = cid and c.school_id = public.my_school_id()
        )
      )
$$;

  -- Which class a student belongs to (used by the observations policies)
create function public.class_of_student(sid uuid)
returns uuid
language sql stable security definer set search_path = public
as $$
  select class_id from public.students where id = sid
$$;

  -- Only signed-in users may call the helpers (not anonymous visitors)
revoke execute on function
  public.my_role(), public.my_school_id(), public.teaches_class(uuid),
  public.can_see_class(uuid), public.class_of_student(uuid)
  from public, anon;
grant execute on function
  public.my_role(), public.my_school_id(), public.teaches_class(uuid),
  public.can_see_class(uuid), public.class_of_student(uuid)
  to authenticated;

  -- ---------------------------------------------------------------------
  -- 2. schools
  -- ---------------------------------------------------------------------
create policy schools_select on public.schools
  for select to authenticated
  using (id = public.my_school_id() or public.my_role() = 'admin');

create policy schools_admin_all on public.schools
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

  -- ---------------------------------------------------------------------
  -- 3. profiles
  --    Rows: yourself; leaders see their school; admin sees all.
  --    Columns: users may change only their name and language,
  --    never role or school (otherwise a teacher could make herself admin).
  -- ---------------------------------------------------------------------
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (public.my_role() = 'leader' and school_id = public.my_school_id())
    or public.my_role() = 'admin'
  );

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke update on public.profiles from anon, authenticated;
grant update (full_name, preferred_language) on public.profiles to authenticated;
  -- Inserts come only from the handle_new_user trigger; role and school
  -- changes go through the admin Edge Function (service role).

  -- ---------------------------------------------------------------------
  -- 4. classes, class_teachers, students: read via can_see_class
  -- ---------------------------------------------------------------------
create policy classes_select on public.classes
  for select to authenticated
  using (public.can_see_class(id));

create policy classes_admin_all on public.classes
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

create policy class_teachers_select on public.class_teachers
  for select to authenticated
  using (public.can_see_class(class_id));

create policy class_teachers_admin_all on public.class_teachers
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

create policy students_select on public.students
  for select to authenticated
  using (public.can_see_class(class_id));

create policy students_admin_all on public.students
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

  -- ---------------------------------------------------------------------
  -- 5. observations
  --    Read: anyone who can see the student's class.
  --    Write: only a teacher of that class, recorded as themselves.
  --    Leaders read only. Admin can do anything (seeding, fixes).
  -- ---------------------------------------------------------------------
create policy observations_select on public.observations
  for select to authenticated
  using (public.can_see_class(public.class_of_student(student_id)));

create policy observations_insert_teacher on public.observations
  for insert to authenticated
  with check (
    public.teaches_class(public.class_of_student(student_id))
    and created_by = (select auth.uid())
  );

create policy observations_update_own on public.observations
  for update to authenticated
  using (
    created_by = (select auth.uid())
    and public.teaches_class(public.class_of_student(student_id))
  )
  with check (
    created_by = (select auth.uid())
    and public.teaches_class(public.class_of_student(student_id))
  );

create policy observations_admin_all on public.observations
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

  -- ---------------------------------------------------------------------
  -- 6. Strategy notes: every signed-in user may read; admin writes
  -- ---------------------------------------------------------------------
create policy strategy_docs_select on public.strategy_docs
  for select to authenticated
  using (true);

create policy strategy_docs_admin_all on public.strategy_docs
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

create policy doc_chunks_select on public.doc_chunks
  for select to authenticated
  using (true);

create policy doc_chunks_admin_all on public.doc_chunks
  for all to authenticated
  using (public.my_role() = 'admin')
  with check (public.my_role() = 'admin');

  -- ---------------------------------------------------------------------
  -- 7. ai_logs: admin reads (monitoring page); only Edge Functions write,
  --    using the service role, which bypasses RLS.
  -- ---------------------------------------------------------------------
create policy ai_logs_admin_select on public.ai_logs
  for select to authenticated
  using (public.my_role() = 'admin');
