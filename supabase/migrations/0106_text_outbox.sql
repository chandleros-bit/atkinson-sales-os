-- Updog specs M6: texts the LO sends from their own phone, and the STOP list
-- (specs/updog/03-workflows.md section 12, 04-screens/10-texts.md).
--
-- text_stops: numbers that asked not to be texted. Keyed by the last 10
-- digits, not by contact (the spec had contact_extras.no_text), so a STOP
-- outlives a contact that FollowUpBoss deletes or merges, and covers anyone
-- else saved with that number. Every login can read it, so no Text button
-- offers to text them; only the owner changes it.
--
-- text_outbox: texts waiting for the LO to send by hand. Nothing here sends.
-- The app refuses a number on text_stops or dnc_numbers, more than 50
-- waiting, and sending outside texting hours; a text waits 3 days at most.
-- ref_key makes each automatic text a one-time thing
-- ("status_update:<loan>:<milestone>").
--
-- settings.texting ({ start, end, milestones }) joins the owner's write list.
-- Bayway only. Safe to run again.

create table if not exists public.text_stops (
  phone_digits  text primary key check (phone_digits ~ '^[0-9]{10}$'),
  contact_id    uuid references public.contacts(id) on delete set null,
  created_at    timestamptz not null default now()
);
alter table public.text_stops enable row level security;
drop policy if exists "authenticated read text_stops" on public.text_stops;
create policy "authenticated read text_stops" on public.text_stops for select to authenticated using (true);
drop policy if exists "owner insert text_stops" on public.text_stops;
create policy "owner insert text_stops" on public.text_stops for insert to authenticated with check ((select public.is_owner()));
drop policy if exists "owner update text_stops" on public.text_stops;
create policy "owner update text_stops" on public.text_stops for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
drop policy if exists "owner delete text_stops" on public.text_stops;
create policy "owner delete text_stops" on public.text_stops for delete to authenticated using ((select public.is_owner()));

create table if not exists public.text_outbox (
  id             uuid primary key default gen_random_uuid(),
  business_id    text not null default 'bay' check (business_id = 'bay'),
  contact_id     uuid references public.contacts(id) on delete set null,
  to_phone_e164  text not null check (to_phone_e164 ~ '^\+1[0-9]{10}$'),
  body           text not null check (char_length(body) between 1 and 1000),
  source         text not null check (source in ('manual', 'journey', 'status_update', 'weekly_update')),
  source_ref     uuid,
  ref_key        text unique,
  label          text check (char_length(label) <= 200),
  status         text not null default 'waiting' check (status in ('waiting', 'sent', 'skipped', 'expired')),
  skip_reason    text,
  opened_at      timestamptz,
  sent_at        timestamptz,
  expires_at     timestamptz not null default now() + interval '3 days',
  created_at     timestamptz not null default now(),
  check ((status = 'sent') = (sent_at is not null))
);
create index if not exists text_outbox_waiting on public.text_outbox (created_at) where status = 'waiting';
create index if not exists text_outbox_sent on public.text_outbox (sent_at) where status = 'sent';
create index if not exists text_outbox_contact on public.text_outbox (contact_id);
create index if not exists text_stops_contact on public.text_stops (contact_id);

alter table public.text_outbox enable row level security;
drop policy if exists "owner all text_outbox" on public.text_outbox;
create policy "owner all text_outbox" on public.text_outbox for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

drop policy if exists "owner insert settings" on public.settings;
drop policy if exists "owner update settings" on public.settings;
create policy "owner insert settings" on public.settings
  for insert to authenticated with check (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules', 'automated_senders', 'refi', 'texting'));
create policy "owner update settings" on public.settings
  for update to authenticated
  using (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules', 'automated_senders', 'refi', 'texting'))
  with check (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules', 'automated_senders', 'refi', 'texting'));
