-- Record page (spec 2026-12-10 record page).
-- 1. lead_quick_facts: four editable fields on a Bayway lead before an Arive
--    file exists. Hidden (not deleted) once a loan matches.
-- 2. contact_summaries: "Where it stands", written by the where-it-stands
--    function (service role). The app only reads.
-- 3. contact_stage_events: every observed stage change (sync or Move), shown
--    as a hidden-by-default "sync event" on the timeline.

create table if not exists public.lead_quick_facts (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  field      text not null check (field in ('price_range', 'program', 'timeline', 'credit_range')),
  value      text not null check (length(value) between 1 and 120),
  updated_at timestamptz not null default now(),
  primary key (contact_id, field)
);
alter table public.lead_quick_facts enable row level security;
drop policy if exists "owner all lead_quick_facts" on public.lead_quick_facts;
create policy "owner all lead_quick_facts" on public.lead_quick_facts
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create table if not exists public.contact_summaries (
  contact_id   uuid primary key references public.contacts(id) on delete cascade,
  summary      text not null,
  source       text not null default 'nightly' check (source in ('nightly', 'after_call')),
  generated_at timestamptz not null default now(),
  -- Last try, kept even when the model failed and the old text stayed, so the
  -- stalest-first nightly order moves on.
  attempted_at timestamptz
);
-- For a copy that already has the table from before attempted_at existed.
alter table public.contact_summaries add column if not exists attempted_at timestamptz;
alter table public.contact_summaries enable row level security;
drop policy if exists "owner read contact_summaries" on public.contact_summaries;
create policy "owner read contact_summaries" on public.contact_summaries
  for select to authenticated using (public.is_owner());

create table if not exists public.contact_stage_events (
  id         bigserial primary key,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  from_stage text,
  to_stage   text,
  at         timestamptz not null default now()
);
create index if not exists contact_stage_events_contact_idx on public.contact_stage_events (contact_id, at desc);
alter table public.contact_stage_events enable row level security;
drop policy if exists "owner read contact_stage_events" on public.contact_stage_events;
create policy "owner read contact_stage_events" on public.contact_stage_events
  for select to authenticated using (public.is_owner());

-- contacts_track_stage (0029) sets stage_key in a BEFORE trigger. A column
-- list on an AFTER trigger only looks at the UPDATE's own SET list and would
-- miss that, so this fires on every update and filters with WHEN instead.
-- Security definer: the table has no insert policy, and an authenticated
-- user's update (a Move) must not fail on RLS when the trigger inserts.
create or replace function public.log_contact_stage() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.contact_stage_events (contact_id, from_stage, to_stage)
  values (new.id, old.stage_key, new.stage_key);
  return new;
end $$;

-- Trigger functions need no execute grant.
revoke execute on function public.log_contact_stage() from public, anon, authenticated;

drop trigger if exists contact_stage_log on public.contacts;
create trigger contact_stage_log after update on public.contacts
  for each row when (old.stage_key is distinct from new.stage_key)
  execute function public.log_contact_stage();
