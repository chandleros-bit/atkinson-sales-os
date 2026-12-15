-- Today's Snooze (spec 2026-12-10 Today, section 6): one row per queue item
-- (item_key from itemKey()), when it comes back, and how many times it was
-- snoozed (3+ shows "snoozed 3x"). dial_skips and work_items keep working;
-- the app writes them alongside (src/lib/snooze.js).
create table if not exists public.queue_snoozes (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_key   text not null check (length(item_key) between 1 and 200),
  until      timestamptz not null,
  count      integer not null default 1 check (count >= 1),
  updated_at timestamptz not null default now(),
  primary key (user_id, item_key)
);
create index if not exists queue_snoozes_until_idx on public.queue_snoozes (until);

alter table public.queue_snoozes enable row level security;
drop policy if exists "owner own queue_snoozes" on public.queue_snoozes;
create policy "owner own queue_snoozes" on public.queue_snoozes
  for all to authenticated
  using (public.is_owner() and user_id = auth.uid())
  with check (public.is_owner() and user_id = auth.uid());

-- Bad number (owner decision 2026-12-14): logging "Bad number" on a call flags
-- the contact's number so Today and the dialer skip it. phone_digits is the
-- last 10 digits of the number that was bad at flag time; a contact whose
-- number has since changed is no longer skipped. phone_digits null means the
-- number was unknown, so the flag applies to whatever number the contact has.
create table if not exists public.bad_numbers (
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  contact_id   uuid not null references public.contacts(id) on delete cascade,
  phone_digits text,
  flagged_at   timestamptz not null default now(),
  primary key (user_id, contact_id)
);

alter table public.bad_numbers enable row level security;
drop policy if exists "owner own bad_numbers" on public.bad_numbers;
create policy "owner own bad_numbers" on public.bad_numbers
  for all to authenticated
  using (public.is_owner() and user_id = auth.uid())
  with check (public.is_owner() and user_id = auth.uid());
