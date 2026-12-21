-- Updog specs Release 1 #10: the credit repair check-on date.
-- lead_details holds app-owned facts about a Bayway lead that FollowUpBoss
-- has no field for, keyed by contact. Release 1 adds only the credit repair
-- columns; M4 adds the loan scenario ones (purpose, loan type, amount, rate,
-- value, occupancy, state, zip, first-time buyer, received_on,
-- credit_pulled_on) with ALTER TABLE.
--
-- When a lead is moved to Credit Repair, the LO can set a check-on date and a
-- note. On that date the lead shows in Today's Due today until it is touched
-- (a call or note after the date clears it). The Waiting list reads the
-- existing lead_snoozes (until_date, reason): no table for it.
-- Bayway only, owner only. Safe to run again.

create table if not exists public.lead_details (
  contact_id              uuid primary key references public.contacts(id) on delete cascade,
  business_id             text not null default 'bay' check (business_id = 'bay'),
  credit_repair_check_on  date,
  credit_repair_note      text check (char_length(credit_repair_note) <= 500),
  credit_repair_set_at    timestamptz,
  updated_at              timestamptz not null default now()
);

create index if not exists lead_details_check_on on public.lead_details (credit_repair_check_on)
  where credit_repair_check_on is not null;

alter table public.lead_details enable row level security;
drop policy if exists "owner all lead_details" on public.lead_details;
create policy "owner all lead_details" on public.lead_details for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
