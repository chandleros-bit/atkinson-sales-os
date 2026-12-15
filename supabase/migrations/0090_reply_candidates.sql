-- Replied to you (spec 2026-12-10 Replies, section 2). One row per person
-- whose most recent inbound email (or text, once a business line exists) in
-- the last 30 days is newer than Chandler's most recent outbound email or
-- text, outbound call, or note. Only type 'note' counts as his note: the
-- duet bot's drafts are stored under their own type, so they aren't his
-- touch. The app drops automated senders and done/snoozed rows.
--
-- FUB action-plan drips (raw.actionPlanId set) are automated: an outbound
-- email or text with an actionPlanId is not his touch and does not clear a
-- reply. FUB's email payload has no sender (addresses.from is empty) and its
-- text is raw.bodyExcerpt.
--
-- from_email: Zoho sends `from` as an object ({ email }), FUB may send a plain
-- string; raw->'from'->>'email' comes first, so both resolve.
--
-- security_invoker: the reader's RLS on activities and contacts applies
-- (can_read_book(business_id), 0056), so nobody reads more through this view
-- than they already can from those tables.
-- Re-runnable: the backfill only touches rows still without a direction,
-- the view is create or replace, and the grants are idempotent.

-- One-time backfill: FUB emails stored before the sync read `status` have no
-- direction, and the sync only re-fetches some contacts. Failed (or any other
-- status) stays null.
update public.activities set direction = case lower(raw->>'status') when 'received' then 'inbound' when 'sent' then 'outbound' end
where source_crm = 'fub' and type = 'email' and direction is null and lower(raw->>'status') in ('received','sent');

create or replace view public.v_reply_candidates
with (security_invoker = on) as
with last_in as (
  select distinct on (a.contact_id)
    a.contact_id, a.id, a.business_id, a.occurred_at, a.notes, a.raw
  from public.activities a
  where a.contact_id is not null
    and a.type in ('email', 'text')
    and a.direction = 'inbound'
    and a.occurred_at > now() - interval '30 days'
  order by a.contact_id, a.occurred_at desc, a.id desc
),
last_out as (
  select a.contact_id, max(a.occurred_at) as at
  from public.activities a
  where a.contact_id is not null
    and (
      (a.type in ('email', 'text') and a.direction = 'outbound'
        and coalesce(a.raw->>'actionPlanId', '') = '')
      or (a.type = 'call' and a.direction = 'outbound')
      or a.type = 'note'
    )
  group by a.contact_id
)
select
  i.id,
  i.contact_id,
  i.business_id,
  i.occurred_at,
  i.notes as subject,
  lower(coalesce(i.raw->'from'->>'email', i.raw->'addresses'->'from'->>0, i.raw->>'fromEmail', i.raw->>'from', i.raw->>'sender', '')) as from_email,
  left(coalesce(i.raw->>'bodyExcerpt', i.raw->>'body', i.raw->>'content', i.raw->>'summary', ''), 400) as body,
  c.name,
  c.email
from last_in i
join public.contacts c on c.id = i.contact_id
left join last_out o on o.contact_id = i.contact_id
where o.at is null or i.occurred_at > o.at;

revoke all on public.v_reply_candidates from anon;
grant select on public.v_reply_candidates to authenticated;

-- The Settings "Automated senders" card saves settings.automated_senders. The
-- owner-only write policies (0056, widened in 0086) allow only a fixed list of
-- keys, so without this the save is refused by RLS. Same policies, one more
-- key. Owner only; the assistant still cannot write settings. Re-runnable.
drop policy if exists "owner insert settings" on public.settings;
drop policy if exists "owner update settings" on public.settings;
create policy "owner insert settings" on public.settings
  for insert to authenticated with check (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules', 'automated_senders'));
create policy "owner update settings" on public.settings
  for update to authenticated
  using (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules', 'automated_senders'))
  with check (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules', 'automated_senders'));
