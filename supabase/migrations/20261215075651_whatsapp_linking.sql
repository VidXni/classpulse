  -- =====================================================================
  -- ClassPulse migration 4: WhatsApp linking + dry-run outbox
  --
  -- The WhatsApp tables have NO RLS policies (nobody can read them directly).
  -- Signed-in users get three narrow functions instead:
  --   redeem_link_code(code)  link the phone that received this code to ME
  --   whatsapp_status()       is my account linked? which reply language?
  --   unlink_whatsapp()       remove my link
  -- SECURITY DEFINER lets them touch the locked tables, but every one acts
  -- only on auth.uid() -- the caller -- never on another user.
  -- =====================================================================

-- Replies captured in dry-run mode (WA_DRY_RUN=1) instead of being sent.
create table public.wa_outbox (
  id          uuid primary key default gen_random_uuid(),
  phone_hash  text not null,
  body        text not null,
  created_at  timestamptz not null default now()
);
alter table public.wa_outbox enable row level security;  -- no policies: service role only
create index wa_outbox_phone_created_idx on public.wa_outbox (phone_hash, created_at);

create function public.redeem_link_code(p_code text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_hash  text;
  v_lang  text;
begin
  if v_uid is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if not exists (select 1 from profiles where id = v_uid and role is not null) then
    raise exception 'Your account has no role yet. Ask your admin.' using errcode = '42501';
  end if;

  select phone_hash into v_hash
  from link_codes
  where code = trim(p_code) and expires_at > now();

  if v_hash is null then
    perform pg_sleep(1);  -- slows down anyone guessing codes
    raise exception 'That code is wrong or has expired. Send any message to ClassPulse on WhatsApp to get a new one.'
      using errcode = '22023';
  end if;

  select preferred_language into v_lang from profiles where id = v_uid;

  -- One phone per teacher and one teacher per phone: clear old links on both sides.
  delete from whatsapp_links where profile_id = v_uid or phone_hash = v_hash;
  insert into whatsapp_links (phone_hash, profile_id, language) values (v_hash, v_uid, coalesce(v_lang, 'en'));
  delete from link_codes where phone_hash = v_hash;

  return 'linked';
end;
$$;

create function public.whatsapp_status()
returns table (linked boolean, language text, linked_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select true, w.language, w.linked_at from whatsapp_links w where w.profile_id = auth.uid()
  union all
  select false, null, null
  where not exists (select 1 from whatsapp_links w where w.profile_id = auth.uid())
$$;

create function public.unlink_whatsapp()
returns void
language sql
security definer
set search_path = public
as $$
  delete from whatsapp_links where profile_id = auth.uid()
$$;

revoke execute on function public.redeem_link_code(text), public.whatsapp_status(), public.unlink_whatsapp() from public, anon;
grant execute on function public.redeem_link_code(text), public.whatsapp_status(), public.unlink_whatsapp() to authenticated;