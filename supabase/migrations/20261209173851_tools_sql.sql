  -- =====================================================================
  -- ClassPulse migration 3: tool functions
  -- The SQL behind Gemini's five tools (and the dashboard charts).
  -- All are SECURITY INVOKER: they run as the signed-in user, so RLS
  -- decides which rows they can see. A class the user cannot see simply
  -- returns no rows -- never an error that would reveal it exists.
  -- =====================================================================

-- ---------------------------------------------------------------------
-- 0. The fixed list of skills (one place to change it)
-- ---------------------------------------------------------------------
create function public.skill_list()
returns text[]
language sql immutable
as $$
  select array['self-control', 'empathy', 'focus', 'teamwork', 'resilience']
$$;

-- ---------------------------------------------------------------------
-- 1. list_my_classes() -> tool: list_my_classes
-- ---------------------------------------------------------------------
create function public.list_my_classes()
returns table (
  class_id     uuid,
  class_name   text,
  grade        smallint,
  school_name  text,
  students     int
)
language sql stable security invoker set search_path = public
as $$
  select c.id,
         c.name,
         c.grade,
         sc.name,
         (select count(*)::int from public.students s where s.class_id = c.id)
  from public.classes c
  left join public.schools sc on sc.id = c.school_id
  order by c.grade, c.name
$$;

-- ---------------------------------------------------------------------
-- 2. class_summary(class, weeks) -> tool: get_class_summary
--    Average per skill over the period, plus a trend:
--    recent half of the period minus the earlier half.
-- ---------------------------------------------------------------------
create function public.class_summary(p_class text, p_weeks int default 4)
returns table (
  class_name    text,
  skill         text,
  avg_score     numeric,
  earlier_avg   numeric,
  recent_avg    numeric,
  trend         numeric,
  observations  int,
  students      int
)
language plpgsql stable security invoker set search_path = public
as $$
#variable_conflict use_column
declare
  v_from date;
  v_mid  date;
begin
  if p_weeks is null or p_weeks not between 1 and 12 then
    raise exception 'p_weeks must be between 1 and 12' using errcode = '22023';
  end if;

  v_from := current_date - p_weeks * 7;          -- start of the period (exclusive)
  v_mid  := current_date - (p_weeks * 7) / 2;    -- split point for the trend

  return query
  select c.name,
         o.skill,
         round(avg(o.score), 1),
         round(avg(o.score) filter (where o.noted_on <= v_mid), 1),
         round(avg(o.score) filter (where o.noted_on >  v_mid), 1),
         round(avg(o.score) filter (where o.noted_on >  v_mid)
             - avg(o.score) filter (where o.noted_on <= v_mid), 1),
         count(*)::int,
         count(distinct o.student_id)::int
  from public.classes c
  join public.students s     on s.class_id   = c.id
  join public.observations o on o.student_id = s.id
  where c.name = upper(trim(p_class))
    and o.noted_on > v_from
  group by c.name, o.skill
  order by o.skill;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. student_progress(code, skill, weeks) -> tool: get_student_progress
--    One student's scores over time, with the change from the
--    previous score in the same skill (negative = falling).
-- ---------------------------------------------------------------------
create function public.student_progress(
  p_code  text,
  p_skill text default null,
  p_weeks int  default 8
)
returns table (
  display_code  text,
  skill         text,
  noted_on      date,
  score         smallint,
  change        int
)
language plpgsql stable security invoker set search_path = public
as $$
#variable_conflict use_column
begin
  if p_code is null or upper(trim(p_code)) !~ '^[0-9][A-Z]-[0-9]{2}$' then
    raise exception 'p_code must look like 4B-07' using errcode = '22023';
  end if;
  if p_skill is not null and not (p_skill = any (public.skill_list())) then
    raise exception 'unknown skill: %', p_skill using errcode = '22023';
  end if;
  if p_weeks is null or p_weeks not between 1 and 52 then
    raise exception 'p_weeks must be between 1 and 52' using errcode = '22023';
  end if;

  return query
  select s.display_code,
         o.skill,
         o.noted_on,
         o.score,
         (o.score - lag(o.score) over (partition by o.skill order by o.noted_on))::int
  from public.students s
  join public.observations o on o.student_id = s.id
  where s.display_code = upper(trim(p_code))
    and (p_skill is null or o.skill = p_skill)
    and o.noted_on > current_date - p_weeks * 7
  order by o.skill, o.noted_on;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. flag_students(class, skill, threshold, recent_weeks) -> tool: flag_students
--    Students whose average in the last N weeks is BELOW the threshold.
--    Default window is 2 weeks (see decisions.md: a strict 3-week fall
--    4,3,2,1 averages exactly 2.5 over 4 weeks, so 4 weeks cannot flag it).
-- ---------------------------------------------------------------------
create function public.flag_students(
  p_class        text,
  p_skill        text,
  p_threshold    numeric default 2.5,
  p_recent_weeks int     default 2
)
returns table (
  display_code  text,
  recent_avg    numeric,
  observations  int
)
language plpgsql stable security invoker set search_path = public
as $$
#variable_conflict use_column
begin
  if p_skill is null or not (p_skill = any (public.skill_list())) then
    raise exception 'unknown skill: %', p_skill using errcode = '22023';
  end if;
  if p_threshold is null or p_threshold not between 1 and 5 then
    raise exception 'p_threshold must be between 1 and 5' using errcode = '22023';
  end if;
  if p_recent_weeks is null or p_recent_weeks not between 1 and 12 then
    raise exception 'p_recent_weeks must be between 1 and 12' using errcode = '22023';
  end if;

  return query
  select s.display_code,
         round(avg(o.score), 1),
         count(*)::int
  from public.classes c
  join public.students s     on s.class_id   = c.id
  join public.observations o on o.student_id = s.id
  where c.name = upper(trim(p_class))
    and o.skill = p_skill
    and o.noted_on > current_date - p_recent_weeks * 7
  group by s.display_code
  having avg(o.score) < p_threshold
  order by avg(o.score), s.display_code;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. match_doc_chunks(embedding, count) -> tool: search_strategies
--    Top-N strategy chunks by cosine similarity (1 = identical).
-- ---------------------------------------------------------------------
create function public.match_doc_chunks(
  query_embedding extensions.vector(768),
  match_count     int default 3
)
returns table (
  chunk_id    uuid,
  doc_id      uuid,
  title       text,
  content     text,
  similarity  double precision
)
language sql stable security invoker set search_path = public, extensions
as $$
  select dc.id,
         dc.doc_id,
         sd.title,
         dc.content,
         1 - (dc.embedding <=> query_embedding)
  from public.doc_chunks dc
  join public.strategy_docs sd on sd.id = dc.doc_id
  where dc.embedding is not null
  order by dc.embedding <=> query_embedding
  limit least(greatest(match_count, 1), 10)
$$;

-- ---------------------------------------------------------------------
-- 6. Who may call them: signed-in users only
-- ---------------------------------------------------------------------
revoke execute on function
  public.list_my_classes(),
  public.class_summary(text, int),
  public.student_progress(text, text, int),
  public.flag_students(text, text, numeric, int),
  public.match_doc_chunks(extensions.vector, int)
  from public, anon;

grant execute on function
  public.list_my_classes(),
  public.class_summary(text, int),
  public.student_progress(text, text, int),
  public.flag_students(text, text, numeric, int),
  public.match_doc_chunks(extensions.vector, int)
  to authenticated;