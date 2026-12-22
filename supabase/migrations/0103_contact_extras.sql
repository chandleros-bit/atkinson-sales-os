-- Updog specs M3: birthdays. contact_extras holds app-owned facts about a
-- Bayway person that FollowUpBoss doesn't hold cleanly, keyed by contact.
-- FUB has birthday fields but none are filled, so birthdays are entered on the
-- record page and kept here only. Later milestones add columns (spouse,
-- mailing address, no_text) with ALTER TABLE.
--
-- No year known: birthday_has_year is false and the year is stored as 1904, a
-- leap year, so Feb 29 can be saved (1900 has no Feb 29).
--
-- The spec's v_occasions view isn't needed: src/lib/occasions.js works out the
-- next dates (year wrap, Feb 29) for Home, the record page and the briefing.
-- Bayway only, owner only. Safe to run again.

create table if not exists public.contact_extras (
  contact_id         uuid primary key references public.contacts(id) on delete cascade,
  business_id        text not null default 'bay' check (business_id = 'bay'),
  birthday           date,
  birthday_has_year  boolean not null default true,
  updated_at         timestamptz not null default now()
);

alter table public.contact_extras enable row level security;
drop policy if exists "owner all contact_extras" on public.contact_extras;
create policy "owner all contact_extras" on public.contact_extras for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
