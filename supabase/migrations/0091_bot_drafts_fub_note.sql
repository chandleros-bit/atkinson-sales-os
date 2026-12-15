-- Duet drafts through FUB (spec 2026-12-10 Duet). Drafts arrive as FUB notes;
-- fub-activity-sync inserts them with meta.fub_note_id. A generated column
-- lets the insert skip a note it already turned into a draft.
alter table public.bot_drafts
  add column if not exists fub_note_id text generated always as (meta->>'fub_note_id') stored;
create unique index if not exists bot_drafts_fub_note_id_key on public.bot_drafts (fub_note_id);

-- Today's Bot block: Duet's nightly past-client enrichment, from the FUB
-- custom fields CA Enrich Status / CA Enrich Checked (synced into
-- contacts.raw). The API names customCAEnrichChecked / customCAEnrichStatus
-- are confirmed against FUB in plan Task 7, before this is applied.
-- The checked value is compared on its first 10 characters (YYYY-MM-DD) so a
-- plain date and a full timestamp both work and sort correctly as text.
create or replace view public.v_enrich_progress
with (security_invoker = on) as
with pc as (
  select raw
  from public.contacts
  where business_id = 'bay' and source_crm = 'fub' and lower(coalesce(raw->>'source', '')) = 'past client'
),
newest as (
  select max(nullif(left(raw->>'customCAEnrichChecked', 10), '')) as d from pc
)
select
  (select count(*) from pc)::int as total,
  (select count(*) from pc where coalesce(raw->>'customCAEnrichChecked', '') <> '')::int as checked,
  (select d from newest) as last_date,
  (select count(*) from pc, newest where left(raw->>'customCAEnrichChecked', 10) = newest.d)::int as last_checked,
  (select count(*) from pc, newest where left(raw->>'customCAEnrichChecked', 10) = newest.d and lower(raw->>'customCAEnrichStatus') = 'matched')::int as last_matched,
  (select count(*) from pc, newest where left(raw->>'customCAEnrichChecked', 10) = newest.d and lower(raw->>'customCAEnrichStatus') = 'needs title rep')::int as last_title_rep;

revoke all on public.v_enrich_progress from anon;
grant select on public.v_enrich_progress to authenticated;
