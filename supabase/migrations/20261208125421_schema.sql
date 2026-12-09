  -- =====================================================================
  -- ClassPulse migration 1: schema
  -- Creates all tables, constraints, indexes and the new-user trigger.
  -- RLS is switched ON here (deny-all); the policies come in migration 2.
  -- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Extensions
-- ---------------------------------------------------------------------
create extension if not exists vector with schema extensions;

-- ---------------------------------------------------------------------
-- 2. School data (protected by RLS)
-- ---------------------------------------------------------------------
create table public.schools (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  created_at  timestamptz not null default now()
);

create table public.profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  school_id           uuid references public.schools(id) on delete set null,
  role                text check (role in ('teacher', 'leader', 'admin')),
  full_name           text,
  preferred_language  text not null default 'en'
                      check (preferred_language in ('en', 'si', 'ta')),
  created_at          timestamptz not null default now()
);

create table public.classes (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  name        text not null,                       -- e.g. '4B'
  grade       smallint not null check (grade between 1 and 13),
  created_at  timestamptz not null default now(),
  unique (school_id, name)
);

create table public.class_teachers (
  class_id    uuid not null references public.classes(id) on delete cascade,
  teacher_id  uuid not null references public.profiles(id) on delete cascade,
  primary key (class_id, teacher_id)
);

create table public.students (
  id            uuid primary key default gen_random_uuid(),
  class_id      uuid not null references public.classes(id) on delete cascade,
  display_code  text not null unique
                check (display_code ~ '^[0-9][A-Z]-[0-9]{2}$'),  -- e.g. '4B-07', never a real name
  created_at    timestamptz not null default now()
);

create table public.observations (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students(id) on delete cascade,
  skill       text not null
              check (skill in ('self-control', 'empathy', 'focus', 'teamwork', 'resilience')),
  score       smallint not null check (score between 1 and 5),
  noted_on    date not null default current_date,
  note        text,
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. AI layer
-- ---------------------------------------------------------------------
create table public.strategy_docs (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  language    text not null default 'en' check (language in ('en', 'si', 'ta')),
  body        text not null,
  created_at  timestamptz not null default now()
);

create table public.doc_chunks (
  id           uuid primary key default gen_random_uuid(),
  doc_id       uuid not null references public.strategy_docs(id) on delete cascade,
  chunk_index  int not null,
  content      text not null,
  embedding    extensions.vector(768),
  unique (doc_id, chunk_index)
);

create table public.whatsapp_links (
  phone_hash  text primary key,                    -- HMAC of the phone number, never the raw number
  profile_id  uuid not null unique references public.profiles(id) on delete cascade,
  language    text not null default 'en' check (language in ('en', 'si', 'ta')),
  linked_at   timestamptz not null default now()
);

create table public.ai_logs (
  id          uuid primary key default gen_random_uuid(),
  channel     text not null check (channel in ('web', 'whatsapp', 'eval')),
  user_id     uuid references public.profiles(id) on delete set null,
  question    text not null,
  language    text check (language in ('en', 'si', 'ta')),
  tool_calls  jsonb not null default '[]'::jsonb,
  latency_ms  int,
  tokens_in   int,
  tokens_out  int,
  outcome     text not null
              check (outcome in ('ok', 'no_data', 'out_of_scope', 'fallback', 'error')),
  created_at  timestamptz not null default now()
);

-- Additions implied by the request flow (record in docs/decisions.md)
create table public.link_codes (
  code        text primary key,                    -- 6-digit one-time code
  phone_hash  text not null,
  expires_at  timestamptz not null
);

create table public.wa_processed (
  message_id   text primary key,                   -- WhatsApp message id, for de-duplication
  received_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. Indexes
-- ---------------------------------------------------------------------
create index observations_student_skill_date_idx
  on public.observations (student_id, skill, noted_on);
create index students_class_idx        on public.students (class_id);
create index class_teachers_teacher_idx on public.class_teachers (teacher_id);
create index classes_school_idx        on public.classes (school_id);
create index profiles_school_idx       on public.profiles (school_id);
create index ai_logs_created_idx       on public.ai_logs (created_at);
create index doc_chunks_embedding_idx
  on public.doc_chunks using hnsw (embedding extensions.vector_cosine_ops);

-- ---------------------------------------------------------------------
-- 5. New sign-up -> profiles row
-- ---------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 6. Lock every table now (no policies yet = nobody but the service role
--    can read or write). Migration 2 adds the policies.
-- ---------------------------------------------------------------------
alter table public.schools         enable row level security;
alter table public.profiles        enable row level security;
alter table public.classes         enable row level security;
alter table public.class_teachers  enable row level security;
alter table public.students        enable row level security;
alter table public.observations    enable row level security;
alter table public.strategy_docs   enable row level security;
alter table public.doc_chunks      enable row level security;
alter table public.whatsapp_links  enable row level security;
alter table public.ai_logs         enable row level security;
alter table public.link_codes      enable row level security;
alter table public.wa_processed    enable row level security;