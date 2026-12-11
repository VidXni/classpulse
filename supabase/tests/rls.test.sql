  -- =====================================================================
  -- ClassPulse RLS tests (layer 1 + layer 4 at the database level)
  --
  -- Proves that each role sees only what it should, using the seeded users.
  -- Everything runs inside one transaction and is ROLLED BACK at the end,
  -- so it leaves no trace -- safe to run on the hosted database.
  --
  -- Run against the hosted database (no Docker):
  --   psql "<session pooler connection string>" -f supabase/tests/rls.test.sql
  -- Run locally / in CI (Docker):
  --   npx supabase test db
  --
  -- Requires the seed (supabase/seed/seed.ts) to have been run.
  -- =====================================================================
begin;

create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

-- ---------------------------------------------------------------------
-- Test helpers (created inside the transaction, removed by the rollback)
--   tests.as_user(email)          become that user (null = anonymous)
--   tests.as_count(email, sql)    count rows the query returns AS that user
--   tests.as_error(email, sql)    run a statement AS that user; returns
--                                 'ok' or the error code (42501 = refused)
-- pgTAP's own functions always run as the owner, so they keep working.
-- ---------------------------------------------------------------------
create schema tests;

create function tests.as_user(p_email text)
returns void
language plpgsql
as $$
declare
  v_id uuid;
begin
  if p_email is null then
    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
  else
    select id into v_id from auth.users where email = p_email;
    if v_id is null then
      raise exception 'test user % not found - run the seed first', p_email;
    end if;
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_id, 'role', 'authenticated')::text,
      true
    );
    execute 'set local role authenticated';
  end if;
end;
$$;

create function tests.as_count(p_email text, p_sql text)
returns bigint
language plpgsql
as $$
declare
  n bigint;
begin
  perform tests.as_user(p_email);
  execute format('select count(*) from (%s) q', p_sql) into n;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return n;
end;
$$;

create function tests.as_error(p_email text, p_sql text)
returns text
language plpgsql
as $$
begin
  begin
    perform tests.as_user(p_email);
    execute p_sql;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return 'ok';
  exception when others then
    -- the inner block is rolled back, which also undoes the role switch
    return sqlstate;
  end;
end;
$$;

-- Ids the write tests need, looked up as the owner
select set_config('test.student_5c', (select id::text from students where display_code = '5C-01'), true);
select set_config('test.student_4b', (select id::text from students where display_code = '4B-01'), true);

-- ---------------------------------------------------------------------
select plan(18);
-- ---------------------------------------------------------------------

-- Seed sanity (as owner): if these fail, re-run the seed, not the policies
select is((select count(*) from students where display_code like '4B-%'), 24::bigint,
  'seed: 4B has 24 students');
select is((select count(*) from students where display_code like '5C-%'), 10::bigint,
  'seed: 5C has 10 students');

-- Teacher A (4B, school 1) -------------------------------------------
select is(tests.as_count('teacher.a@example.com',
  $q$ select 1 from students where display_code like '5C-%' $q$), 0::bigint,
  'Teacher A cannot read 5C students');

select is(tests.as_count('teacher.a@example.com',
  $q$ select 1 from students $q$), 24::bigint,
  'Teacher A sees exactly the 24 students of 4B');

select is(tests.as_count('teacher.a@example.com',
  $q$ select 1 from classes $q$), 1::bigint,
  'Teacher A sees exactly one class');

select is(tests.as_count('teacher.a@example.com',
  $q$ select 1 from observations o
      where o.student_id = current_setting('test.student_5c')::uuid $q$), 0::bigint,
  'Teacher A cannot read 5C observations, even by exact student id');

select is(tests.as_count('teacher.a@example.com',
  $q$ select * from class_summary('5C', 4) $q$), 0::bigint,
  'Tool class_summary(5C) returns nothing for Teacher A');

select is(tests.as_count('teacher.a@example.com',
  $q$ select * from student_progress('5C-03') $q$), 0::bigint,
  'Tool student_progress(5C-03) returns nothing for Teacher A');

select is(tests.as_error('teacher.a@example.com',
  $q$ insert into observations (student_id, skill, score)
      values (current_setting('test.student_5c')::uuid, 'focus', 3) $q$), '42501',
  'Teacher A cannot write an observation to 5C');

select is(tests.as_error('teacher.a@example.com',
  $q$ update profiles set role = 'admin' where id = auth.uid() $q$), '42501',
  'Teacher A cannot make herself admin');

select is(tests.as_error('teacher.a@example.com',
  $q$ insert into observations (student_id, skill, score)
      values (current_setting('test.student_4b')::uuid, 'focus', 3) $q$), 'ok',
  'Teacher A CAN write an observation to her own class 4B');

-- Teacher B (5C) -------------------------------------------------------
select is(tests.as_count('teacher.b@example.com',
  $q$ select 1 from students where display_code like '4B-%' $q$), 0::bigint,
  'Teacher B cannot read 4B students');

-- Leaders ----------------------------------------------------------------
select is(tests.as_count('leader.1@example.com',
  $q$ select 1 from classes $q$), 2::bigint,
  'Leader 1 sees both classes in school 1 (4B, 5C)');

select is(tests.as_count('leader.1@example.com',
  $q$ select 1 from classes where name = '6A' $q$), 0::bigint,
  'Leader 1 sees no class in school 2');

select is(tests.as_error('leader.1@example.com',
  $q$ insert into observations (student_id, skill, score)
      values (current_setting('test.student_4b')::uuid, 'focus', 3) $q$), '42501',
  'Leader 1 is read-only: cannot write observations');

select is(tests.as_count('leader.2@example.com',
  $q$ select 1 from classes $q$), 1::bigint,
  'Leader 2 sees only the class in school 2 (6A)');

-- Anonymous and admin ------------------------------------------------------
select is(tests.as_count(null,
  $q$ select 1 from students $q$), 0::bigint,
  'Anonymous visitor sees no students');

select is(tests.as_count('admin@example.com',
  $q$ select 1 from classes $q$), 3::bigint,
  'Admin sees all 3 classes');

-- ---------------------------------------------------------------------
select * from finish();
rollback;