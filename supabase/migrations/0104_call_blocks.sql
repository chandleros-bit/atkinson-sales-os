-- Updog specs M3: call blocks (specs/updog/03-workflows.md section 3). A block
-- is a stretch of time on the Calendar with a list of people to call, filled by
-- src/lib/callBlocks.js when it is made. Today works through it while it runs.
--
-- "Running" and "over" are worked out from the clock, so nothing has to flip a
-- status on time: status only says whether the block was ended early.
-- Repeating blocks, the VIPs area and dialer lists come later (LO's decisions,
-- 2026-12-21); each is an ALTER TABLE away.
-- Bayway only, owner only. Safe to run again.

create table if not exists public.call_blocks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id   text not null default 'bay' check (business_id = 'bay'),
  starts_at     timestamptz not null,
  duration_min  integer not null default 60 check (duration_min between 15 and 480),
  focus_areas   text[] not null default '{}'
                  check (focus_areas <@ array['referral_partners','pre_approved','leads','loan_status_updates','past_clients']::text[]),
  push_google   boolean not null default true,
  status        text not null default 'planned' check (status in ('planned', 'done')),
  created_at    timestamptz not null default now()
);
create index if not exists call_blocks_user_starts on public.call_blocks (user_id, starts_at);

create table if not exists public.call_block_items (
  id            uuid primary key default gen_random_uuid(),
  call_block_id uuid not null references public.call_blocks(id) on delete cascade,
  contact_id    uuid not null references public.contacts(id) on delete cascade,
  focus_area    text,          -- null: added by name
  reason        text,          -- why they're on it, as of when it was filled
  position      integer not null,
  -- removed: called earlier that day, before the block started
  status        text not null default 'queued' check (status in ('queued', 'done', 'skipped', 'removed')),
  outcome       text,          -- outcomes.js key of the call that finished it
  created_at    timestamptz not null default now(),
  unique (call_block_id, contact_id)
);
create index if not exists call_block_items_contact on public.call_block_items (contact_id);

alter table public.call_blocks enable row level security;
drop policy if exists "owner own call_blocks" on public.call_blocks;
create policy "owner own call_blocks" on public.call_blocks for all to authenticated
  using ((select public.is_owner()) and user_id = (select auth.uid()))
  with check ((select public.is_owner()) and user_id = (select auth.uid()));

alter table public.call_block_items enable row level security;
drop policy if exists "owner own call_block_items" on public.call_block_items;
create policy "owner own call_block_items" on public.call_block_items for all to authenticated
  using (exists (select 1 from public.call_blocks b where b.id = call_block_id))
  with check (exists (select 1 from public.call_blocks b where b.id = call_block_id));

-- The block and its people in one transaction, so a failed save can't leave a
-- block with half a list. p_id null: a new block. Runs as the caller (RLS).
-- p_items: [{ contact_id, focus_area, reason }] in calling order.
create or replace function public.save_call_block(
  p_id uuid, p_starts_at timestamptz, p_duration_min integer, p_focus_areas text[], p_push_google boolean, p_items jsonb
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'A call block needs at least one person';
  end if;
  if p_id is null then
    insert into call_blocks (starts_at, duration_min, focus_areas, push_google)
    values (p_starts_at, p_duration_min, p_focus_areas, p_push_google)
    returning id into v_id;
  else
    update call_blocks
       set starts_at = p_starts_at, duration_min = p_duration_min, focus_areas = p_focus_areas, push_google = p_push_google
     where id = p_id and status = 'planned' and starts_at > now()
    returning id into v_id;
    if v_id is null then
      raise exception 'This call block has already started';
    end if;
    delete from call_block_items where call_block_id = v_id;
  end if;
  insert into call_block_items (call_block_id, contact_id, focus_area, reason, position)
  select v_id, (i.item->>'contact_id')::uuid, i.item->>'focus_area', i.item->>'reason', i.n
  from jsonb_array_elements(p_items) with ordinality as i(item, n);
  return v_id;
end
$$;
revoke all on function public.save_call_block(uuid, timestamptz, integer, text[], boolean, jsonb) from public, anon;
grant execute on function public.save_call_block(uuid, timestamptz, integer, text[], boolean, jsonb) to authenticated;
