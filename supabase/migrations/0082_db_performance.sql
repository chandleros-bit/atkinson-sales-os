-- Database performance: what Supabase's performance advisor flagged.
-- (0080 and 0081 are the security migrations in the cron-secret PR.)
--
-- 1. 59 row-level security policies call auth.uid() bare, so Postgres runs
--    it once for every row it checks. Wrapped as (select auth.uid()) it runs
--    once per query. Same rule, same result; only the plan changes.
-- 2. 30 foreign keys have no index on the referencing column. Deleting a
--    parent row (a contact, a list, a deal) then scans the whole child table,
--    and joins on those columns can't use an index.
-- 3. 11 functions run with whatever search_path the caller has. Pinning it
--    means a same-named object in another schema can never stand in for the
--    one the function means. phone10() and call_connected() are left as they
--    are: they are one-line SQL functions that Postgres inlines into the
--    views that use them (v_partners, v_dial_contacts, v_growth_weeks), and a
--    pinned search_path would stop that inlining and slow those views.

-- 1. RLS: evaluate auth.uid() once per query ------------------------------

alter policy "own contact_events delete" on public.contact_events
  using ((user_id = (select auth.uid())));
alter policy "own contact_events insert" on public.contact_events
  with check (((user_id = (select auth.uid())) AND can_read_book(business_id)));
alter policy "own contact_events select" on public.contact_events
  using ((user_id = (select auth.uid())));
alter policy "own contact_events update" on public.contact_events
  using ((user_id = (select auth.uid())))
  with check (((user_id = (select auth.uid())) AND can_read_book(business_id)));
alter policy "authenticated read crm_actions" on public.crm_actions
  using (((user_id = (select auth.uid())) OR is_owner()));
alter policy "own dial_skips delete" on public.dial_skips
  using ((user_id = (select auth.uid())));
alter policy "own dial_skips insert" on public.dial_skips
  with check ((user_id = (select auth.uid())));
alter policy "own dial_skips select" on public.dial_skips
  using ((user_id = (select auth.uid())));
alter policy "own dial_skips update" on public.dial_skips
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "own dialer_calls delete" on public.dialer_calls
  using ((user_id = (select auth.uid())));
alter policy "own dialer_calls insert" on public.dialer_calls
  with check (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM dialer_leads d
  WHERE ((d.id = dialer_calls.lead_id) AND (d.user_id = (select auth.uid())) AND (d.business_id = dialer_calls.business_id)))) AND ((list_id IS NULL) OR (EXISTS ( SELECT 1
   FROM dialer_lists l
  WHERE ((l.id = dialer_calls.list_id) AND (l.user_id = (select auth.uid())))))) AND ((session_id IS NULL) OR (EXISTS ( SELECT 1
   FROM dialer_sessions s
  WHERE ((s.id = dialer_calls.session_id) AND (s.user_id = (select auth.uid()))))))));
alter policy "own dialer_calls select" on public.dialer_calls
  using ((user_id = (select auth.uid())));
alter policy "own dialer_calls update" on public.dialer_calls
  using ((user_id = (select auth.uid())))
  with check (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM dialer_leads d
  WHERE ((d.id = dialer_calls.lead_id) AND (d.user_id = (select auth.uid())) AND (d.business_id = dialer_calls.business_id)))) AND ((list_id IS NULL) OR (EXISTS ( SELECT 1
   FROM dialer_lists l
  WHERE ((l.id = dialer_calls.list_id) AND (l.user_id = (select auth.uid())))))) AND ((session_id IS NULL) OR (EXISTS ( SELECT 1
   FROM dialer_sessions s
  WHERE ((s.id = dialer_calls.session_id) AND (s.user_id = (select auth.uid()))))))));
alter policy "own dialer_leads delete" on public.dialer_leads
  using ((user_id = (select auth.uid())));
alter policy "own dialer_leads insert" on public.dialer_leads
  with check (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM dialer_lists l
  WHERE ((l.id = dialer_leads.list_id) AND (l.user_id = (select auth.uid())) AND (l.business_id = dialer_leads.business_id))))));
alter policy "own dialer_leads select" on public.dialer_leads
  using ((user_id = (select auth.uid())));
alter policy "own dialer_leads update" on public.dialer_leads
  using ((user_id = (select auth.uid())))
  with check (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM dialer_lists l
  WHERE ((l.id = dialer_leads.list_id) AND (l.user_id = (select auth.uid())) AND (l.business_id = dialer_leads.business_id))))));
alter policy "own dialer_lists delete" on public.dialer_lists
  using ((user_id = (select auth.uid())));
alter policy "own dialer_lists insert" on public.dialer_lists
  with check ((user_id = (select auth.uid())));
alter policy "own dialer_lists select" on public.dialer_lists
  using ((user_id = (select auth.uid())));
alter policy "own dialer_lists update" on public.dialer_lists
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "own dialer_push_queue delete" on public.dialer_push_queue
  using ((user_id = (select auth.uid())));
alter policy "own dialer_push_queue insert" on public.dialer_push_queue
  with check (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM dialer_leads d
  WHERE ((d.id = dialer_push_queue.lead_id) AND (d.user_id = (select auth.uid())) AND (d.business_id = dialer_push_queue.business_id))))));
alter policy "own dialer_push_queue select" on public.dialer_push_queue
  using ((user_id = (select auth.uid())));
alter policy "own dialer_push_queue update" on public.dialer_push_queue
  using ((user_id = (select auth.uid())))
  with check (((user_id = (select auth.uid())) AND (EXISTS ( SELECT 1
   FROM dialer_leads d
  WHERE ((d.id = dialer_push_queue.lead_id) AND (d.user_id = (select auth.uid())) AND (d.business_id = dialer_push_queue.business_id))))));
alter policy "own dialer_scripts delete" on public.dialer_scripts
  using ((user_id = (select auth.uid())));
alter policy "own dialer_scripts insert" on public.dialer_scripts
  with check ((user_id = (select auth.uid())));
alter policy "own dialer_scripts select" on public.dialer_scripts
  using ((user_id = (select auth.uid())));
alter policy "own dialer_scripts update" on public.dialer_scripts
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "own dialer_sessions delete" on public.dialer_sessions
  using ((user_id = (select auth.uid())));
alter policy "own dialer_sessions insert" on public.dialer_sessions
  with check (((user_id = (select auth.uid())) AND ((list_id IS NULL) OR (EXISTS ( SELECT 1
   FROM dialer_lists l
  WHERE ((l.id = dialer_sessions.list_id) AND (l.user_id = (select auth.uid()))))))));
alter policy "own dialer_sessions select" on public.dialer_sessions
  using ((user_id = (select auth.uid())));
alter policy "own dialer_sessions update" on public.dialer_sessions
  using ((user_id = (select auth.uid())))
  with check (((user_id = (select auth.uid())) AND ((list_id IS NULL) OR (EXISTS ( SELECT 1
   FROM dialer_lists l
  WHERE ((l.id = dialer_sessions.list_id) AND (l.user_id = (select auth.uid()))))))));
alter policy "authenticated add dnc_numbers" on public.dnc_numbers
  with check ((added_by = (select auth.uid())));
alter policy "authenticated insert lead_ratings" on public.lead_ratings
  with check (((rated_by = (select auth.uid())) AND is_owner()));
alter policy "authenticated update lead_ratings" on public.lead_ratings
  using (is_owner())
  with check (((rated_by = (select auth.uid())) AND is_owner()));
alter policy "own lead_snoozes delete" on public.lead_snoozes
  using ((user_id = (select auth.uid())));
alter policy "own lead_snoozes insert" on public.lead_snoozes
  with check ((user_id = (select auth.uid())));
alter policy "own lead_snoozes select" on public.lead_snoozes
  using ((user_id = (select auth.uid())));
alter policy "own mpg_prospect_lists delete" on public.mpg_prospect_lists
  using ((user_id = (select auth.uid())));
alter policy "own mpg_prospect_lists insert" on public.mpg_prospect_lists
  with check ((user_id = (select auth.uid())));
alter policy "own mpg_prospect_lists select" on public.mpg_prospect_lists
  using ((user_id = (select auth.uid())));
alter policy "own mpg_prospect_lists update" on public.mpg_prospect_lists
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));
alter policy "own mpg_prospects delete" on public.mpg_prospects
  using ((user_id = (select auth.uid())));
alter policy "own mpg_prospects insert" on public.mpg_prospects
  with check (((user_id = (select auth.uid())) AND ((list_id IS NULL) OR (EXISTS ( SELECT 1
   FROM mpg_prospect_lists l
  WHERE ((l.id = mpg_prospects.list_id) AND (l.user_id = (select auth.uid()))))))));
alter policy "own mpg_prospects select" on public.mpg_prospects
  using ((user_id = (select auth.uid())));
alter policy "own mpg_prospects update" on public.mpg_prospects
  using ((user_id = (select auth.uid())))
  with check (((user_id = (select auth.uid())) AND ((list_id IS NULL) OR (EXISTS ( SELECT 1
   FROM mpg_prospect_lists l
  WHERE ((l.id = mpg_prospects.list_id) AND (l.user_id = (select auth.uid()))))))));
alter policy "own mpg_touches delete" on public.mpg_touches
  using ((user_id = (select auth.uid())));
alter policy "own mpg_touches insert" on public.mpg_touches
  with check (((user_id = (select auth.uid())) AND ((prospect_id IS NULL) OR (EXISTS ( SELECT 1
   FROM mpg_prospects p
  WHERE ((p.id = mpg_touches.prospect_id) AND (p.user_id = (select auth.uid())))))) AND ((contact_id IS NULL) OR (EXISTS ( SELECT 1
   FROM contacts c
  WHERE ((c.id = mpg_touches.contact_id) AND (c.business_id = 'mpg'::text) AND can_read_book('mpg'::text)))))));
alter policy "own mpg_touches select" on public.mpg_touches
  using ((user_id = (select auth.uid())));
alter policy "own mpg_touches update" on public.mpg_touches
  using ((user_id = (select auth.uid())))
  with check (((user_id = (select auth.uid())) AND ((prospect_id IS NULL) OR (EXISTS ( SELECT 1
   FROM mpg_prospects p
  WHERE ((p.id = mpg_touches.prospect_id) AND (p.user_id = (select auth.uid())))))) AND ((contact_id IS NULL) OR (EXISTS ( SELECT 1
   FROM contacts c
  WHERE ((c.id = mpg_touches.contact_id) AND (c.business_id = 'mpg'::text) AND can_read_book('mpg'::text)))))));
alter policy "read own or owner user_roles" on public.user_roles
  using (((user_id = (select auth.uid())) OR is_owner()));
alter policy "own work_items delete" on public.work_items
  using ((user_id = (select auth.uid())));
alter policy "own work_items insert" on public.work_items
  with check (((user_id = (select auth.uid())) AND can_read_book(business_id)));
alter policy "own work_items select" on public.work_items
  using ((user_id = (select auth.uid())));
alter policy "own work_items update" on public.work_items
  using ((user_id = (select auth.uid())))
  with check (((user_id = (select auth.uid())) AND can_read_book(business_id)));
alter policy "own workbench_days insert" on public.workbench_days
  with check ((user_id = (select auth.uid())));
alter policy "own workbench_days select" on public.workbench_days
  using ((user_id = (select auth.uid())));
alter policy "own workbench_days update" on public.workbench_days
  using ((user_id = (select auth.uid())))
  with check ((user_id = (select auth.uid())));

-- 2. Index every foreign key -----------------------------------------------

create index if not exists activities_deal_id_idx on public.activities (deal_id);
create index if not exists borrower_doc_tracking_contact_id_idx on public.borrower_doc_tracking (contact_id);
create index if not exists bot_drafts_contact_id_idx on public.bot_drafts (contact_id);
create index if not exists bot_drafts_partner_id_idx on public.bot_drafts (partner_id);
create index if not exists class_attendance_partner_id_idx on public.class_attendance (partner_id);
create index if not exists contact_events_business_id_idx on public.contact_events (business_id);
create index if not exists crm_actions_business_id_idx on public.crm_actions (business_id);
create index if not exists crm_actions_contact_id_idx on public.crm_actions (contact_id);
create index if not exists crm_actions_task_id_idx on public.crm_actions (task_id);
create index if not exists deals_contact_id_idx on public.deals (contact_id);
create index if not exists deals_stage_id_idx on public.deals (stage_id);
create index if not exists dial_skips_contact_id_idx on public.dial_skips (contact_id);
create index if not exists dialer_calls_list_id_idx on public.dialer_calls (list_id);
create index if not exists dialer_calls_session_id_idx on public.dialer_calls (session_id);
create index if not exists dialer_leads_business_id_idx on public.dialer_leads (business_id);
create index if not exists dialer_lists_business_id_idx on public.dialer_lists (business_id);
create index if not exists dialer_push_queue_business_id_idx on public.dialer_push_queue (business_id);
create index if not exists dialer_scripts_business_id_idx on public.dialer_scripts (business_id);
create index if not exists dialer_sessions_business_id_idx on public.dialer_sessions (business_id);
create index if not exists dialer_sessions_list_id_idx on public.dialer_sessions (list_id);
create index if not exists enrichment_review_contact_id_idx on public.enrichment_review (contact_id);
create index if not exists loans_business_id_idx on public.loans (business_id);
create index if not exists loans_contact_id_idx on public.loans (contact_id);
create index if not exists mpg_prospects_list_id_idx on public.mpg_prospects (list_id);
create index if not exists mpg_touches_crm_action_id_idx on public.mpg_touches (crm_action_id);
create index if not exists opportunity_picks_crm_action_id_idx on public.opportunity_picks (crm_action_id);
create index if not exists partner_stage_events_partner_id_idx on public.partner_stage_events (partner_id);
create index if not exists tasks_deal_id_idx on public.tasks (deal_id);
create index if not exists work_items_business_id_idx on public.work_items (business_id);
create index if not exists work_items_contact_id_idx on public.work_items (contact_id);

-- 3. Pin search_path --------------------------------------------------------
-- public first (every body names public objects or none at all), then
-- pg_temp last so a temporary table can never shadow a real one.

alter function public.arive_date(text) set search_path = public, pg_temp;
alter function public.contact_events_touch() set search_path = public, pg_temp;
alter function public.contacts_track_stage() set search_path = public, pg_temp;
alter function public.default_borrower_docs() set search_path = public, pg_temp;
alter function public.derive_stage(jsonb, text, text) set search_path = public, pg_temp;
alter function public.loans_effective_closing() set search_path = public, pg_temp;
alter function public.log_partner_stage() set search_path = public, pg_temp;
alter function public.mpg_stage(text) set search_path = public, pg_temp;
alter function public.mpg_touch_log_touch() set search_path = public, pg_temp;
alter function public.try_timestamptz(text) set search_path = public, pg_temp;
alter function public.work_items_touch() set search_path = public, pg_temp;
