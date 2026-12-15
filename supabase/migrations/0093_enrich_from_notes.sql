-- Enrichment progress from [CA enrich] notes instead of FUB custom fields
-- (spec 2026-12-15: custom fields aren't available in the shared FUB account).
-- Duet writes a note per past client:
--   [CA enrich]
--   status: matched | needs title rep | not found
--   checked: YYYY-MM-DD
--   ---
--   {what it found}
-- fub-activity-sync stores it as a bot_note activity. This replaces the 0091
-- view with the same columns, in the same order and types, so the app's
-- loader and Today's Bot block need no change.
-- The newest note per past client counts. The body is read case-insensitively
-- from raw->>'body' and tolerates leading whitespace or HTML around the lines.
create or replace view public.v_enrich_progress
with (security_invoker = on) as
with pc as (
  select id
  from public.contacts
  where business_id = 'bay' and source_crm = 'fub' and lower(coalesce(raw->>'source', '')) = 'past client'
),
en as (
  select distinct on (a.contact_id)
    a.contact_id,
    substring(lower(a.raw->>'body') from 'checked:[[:space:]]*([0-9]{4}-[0-9]{2}-[0-9]{2})') as checked_on,
    substring(lower(a.raw->>'body') from 'status:[[:space:]]*(matched|needs title rep|not found)') as status
  from public.activities a
  join pc on pc.id = a.contact_id
  where a.business_id = 'bay'
    and a.type = 'bot_note'
    and strpos(lower(a.raw->>'body'), '[ca enrich]') > 0
  order by a.contact_id, a.occurred_at desc nulls last, a.id desc
),
newest as (
  select max(checked_on) as d from en
)
select
  (select count(*) from pc)::int as total,
  (select count(*) from en)::int as checked,
  (select d from newest) as last_date,
  (select count(*) from en, newest where en.checked_on = newest.d)::int as last_checked,
  (select count(*) from en, newest where en.checked_on = newest.d and en.status = 'matched')::int as last_matched,
  (select count(*) from en, newest where en.checked_on = newest.d and en.status = 'needs title rep')::int as last_title_rep;

revoke all on public.v_enrich_progress from anon;
grant select on public.v_enrich_progress to authenticated;
