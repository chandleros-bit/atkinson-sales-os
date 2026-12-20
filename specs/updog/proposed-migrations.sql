-- =====================================================================
-- PROPOSED MIGRATIONS: Updog-inspired features for Sales OS (Bayway)
-- Status: DRAFT. NOT APPLIED. Do not copy into supabase/migrations/
-- until each feature is approved; split into numbered files then (0094+).
-- Source: specs/updog/02-data-model.md (section numbers in comments).
--
-- Safety rules this file follows (02 §8.4):
--   * No change to contacts / activities / tasks columns or triggers
--     (the FUB sync upserts those). New data hangs off contact_id.
--   * loans gets nullable columns only, so the CSV import is unchanged.
--   * business_id defaults to 'bay' with the same check as bot_drafts,
--     so the All/MPG/Bayway switch keeps working. No mpg_* table touched.
--   * RLS on every table: public.is_owner(), as in 0072_bot_drafts.
--   * Nothing here writes to FUB, Zoho or ARIVE.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Contacts and leads  (02 §2, §3)
-- ---------------------------------------------------------------------

-- Fields FUB doesn't hold cleanly. One row per contact, created on first edit.
create table if not exists public.contact_extras (
  contact_id            uuid primary key references public.contacts(id) on delete cascade,
  referral_source       text check (referral_source in (
                          'sphere_of_influence','friend_family','facebook','instagram','youtube',
                          'tiktok','linkedin','social_media','online_marketing','offline_marketing',
                          'event_or_class','purchased_lead')),
  referred_by_contact_id uuid references public.contacts(id) on delete set null,
  birthday              date,          -- year may be unknown: store 1900 and set birthday_has_year=false
  birthday_has_year     boolean not null default true,
  home_anniversary_on   date,          -- override; default comes from loans.funded_on
  do_not_contact        boolean not null default false,
  no_text               boolean not null default false,  -- set by a STOP reply (05)
  social_urls           jsonb not null default '{}'::jsonb,  -- {facebook, linkedin, instagram, tiktok, websites[]}
  custom                jsonb not null default '{}'::jsonb,  -- user-defined fields, keyed by field id
  updated_at            timestamptz not null default now()
);

-- Loan scenario for a Bayway lead with no ARIVE loan yet.
create table if not exists public.lead_details (
  contact_id            uuid primary key references public.contacts(id) on delete cascade,
  business_id           text not null default 'bay' check (business_id = 'bay'),
  loan_purpose          text check (loan_purpose in ('purchase','refinance')),
  loan_type             text check (loan_type in ('conventional','va','fha','usda','non_qm','heloc','heloan','jumbo','other')),
  loan_amount           numeric check (loan_amount > 0),
  current_rate          numeric check (current_rate > 0 and current_rate < 100),
  property_value        numeric check (property_value > 0),
  occupancy             text check (occupancy in ('primary','second_home','investment')),
  property_state        text check (property_state ~ '^[A-Z]{2}$'),
  property_zip          text check (property_zip ~ '^\d{5}(-\d{4})?$'),
  first_time_buyer      boolean,
  received_on           date,          -- LO's own date; else first-seen date
  credit_pulled_on      date,
  credit_repair_note    text check (char_length(credit_repair_note) <= 500),
  credit_repair_check_on date,
  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- B. Loans, milestones, parties  (02 §4)
-- ---------------------------------------------------------------------

alter table public.loans
  add column if not exists status_key        text check (status_key in (
       'app_intake','qualification','pre_approved','loan_setup','disclosed','submitted_to_uw',
       'approved_with_conditions','re_submittal','clear_to_close','docs_out','docs_signed',
       'loan_funded','loan_finalized','broker_check_received','adverse','suspended','archived')),
  add column if not exists status_entered_at timestamptz,
  add column if not exists occupancy         text,
  add column if not exists property_type     text,
  add column if not exists lien              text,
  add column if not exists amortization      text check (amortization in ('fixed','adjustable')),
  add column if not exists ltv               numeric,
  add column if not exists credit_score      integer,
  add column if not exists first_time_buyer  boolean,
  add column if not exists preapproved_on    date,
  add column if not exists cd_signed_on      date,
  add column if not exists ctc_on            date,
  add column if not exists credit_expires_on date,
  add column if not exists first_payment_on  date,
  add column if not exists payment           jsonb,   -- {pi, tax, hoi, mi, flood, hoa, other, total} $/mo
  add column if not exists lead_source       text,
  add column if not exists is_historical     boolean not null default false;  -- added by hand, not ARIVE

-- One row per milestone reached. Feeds status updates, journeys, outcome goals.
create table if not exists public.loan_milestones (
  id            bigint generated always as identity primary key,
  loan_id       uuid not null references public.loans(id) on delete cascade,
  milestone_key text not null check (milestone_key in (
                  'application_started','application_complete','qualified','credit_pulled',
                  'preapproved','disclosed','intent_to_proceed','locked','loan_setup',
                  'submitted_to_uw','appraisal_ordered','title_ordered','title_received',
                  'hoi_ordered','hoi_received','approved_with_conditions','appraisal_scheduled',
                  'appraisal_inspected','appraisal_received','appraisal_waived','cd_signed',
                  're_submittal','clear_to_close','docs_out','docs_signed','funded',
                  'post_closed','broker_check_received','suspended','adverse')),
  reached_at    timestamptz not null,
  source        text not null default 'csv' check (source in ('csv','arive_api','manual')),
  created_at    timestamptz not null default now(),
  unique (loan_id, milestone_key)
);
create index if not exists loan_milestones_reached on public.loan_milestones (reached_at desc);

-- Everyone on a loan. The flat buyer/seller agent columns on loans stay for now.
create table if not exists public.loan_parties (
  id          uuid primary key default gen_random_uuid(),
  loan_id     uuid not null references public.loans(id) on delete cascade,
  role        text not null check (role in ('borrower','co_borrower','buyer_agent','listing_agent',
                'referral_partner','title_agent','transaction_coordinator','other')),
  contact_id  uuid references public.contacts(id) on delete set null,
  partner_id  uuid references public.partner_profiles(id) on delete set null,
  name        text,
  email       text,
  phone       text,
  created_at  timestamptz not null default now(),
  unique (loan_id, role, email)
);

-- ---------------------------------------------------------------------
-- C. Partners  (02 §5)
-- ---------------------------------------------------------------------
alter table public.partner_profiles
  add column if not exists is_starred boolean not null default false;

-- ---------------------------------------------------------------------
-- D. Activity points, streaks, goals  (02 §6)
-- ---------------------------------------------------------------------

-- Activities FUB can't hold. Calls/texts/emails stay in activities/dialer_calls.
create table if not exists public.activity_logs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid(),
  business_id   text not null default 'bay' check (business_id in ('bay','mpg')),
  kind          text not null check (kind in ('thank_you_card','face_to_face','event_self_hosted',
                  'event_partner_hosted','open_house_sponsored','open_house_stop_by',
                  'social_post','social_dm','workout')),
  contact_id    uuid references public.contacts(id) on delete set null,
  attendee_ids  uuid[] not null default '{}',
  platform      text check (platform in ('facebook','instagram','linkedin','tiktok')),
  workout_type  text,
  duration_band integer check (duration_band in (30,45,60)),
  note          text,
  call_block_id uuid,   -- FK added after call_blocks exists (section F)
  occurred_at   timestamptz not null default now(),
  crm_action_id uuid references public.crm_actions(id) on delete set null,  -- FUB note mirror, if any
  created_at    timestamptz not null default now(),
  check ((kind = 'social_post') = (platform is not null)),
  check ((kind = 'workout') = (workout_type is not null and duration_band is not null))
);

-- Derived points ledger. Rebuildable nightly; edits void rows, never update points.
create table if not exists public.activity_points (
  id              bigint generated always as identity primary key,
  user_id         uuid not null,
  business_id     text not null default 'bay' check (business_id in ('bay','mpg')),
  source_table    text not null check (source_table in ('activities','dialer_calls','activity_logs')),
  source_id       uuid not null,
  bucket          text not null check (bucket in ('conversation','in_person','social','fitness')),
  kind            text not null,
  outcome         text,             -- phone: no_answer | conversation | meeting_scheduled
  points          integer not null check (points >= 0),
  occurred_on     date not null,    -- America/Chicago day
  voided_at       timestamptz,
  created_at      timestamptz not null default now(),
  unique (source_table, source_id)
);
create index if not exists activity_points_day on public.activity_points (user_id, occurred_on) where voided_at is null;

-- Point values live in settings (key 'points_rules') so they can be tuned without a migration.

create table if not exists public.streak_state (
  user_id          uuid primary key,
  current_streak   integer not null default 0,
  personal_best    integer not null default 0,
  run_started_on   date,
  freezes_banked   integer not null default 0 check (freezes_banked between 0 and 15),
  freeze_auto      boolean not null default true,
  next_freeze_in   integer not null default 10,   -- business days
  last_freeze_on   date,
  repair_offer_until date,                        -- 3 business days after a break, when auto is off
  daily_goal_points integer not null default 100,
  updated_at       timestamptz not null default now()
);

create table if not exists public.goals (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid(),
  business_id   text not null default 'bay' check (business_id in ('bay','mpg')),
  metric        text not null check (metric in ('activity','points','applications','credit_pulls',
                  'preapprovals','locks','fundings','funded_volume','new_leads','tracker_adds',
                  'streak','personal','conversations','appointments')),
  target        numeric not null check (target > 0),
  cadence       text not null check (cadence in ('daily','weekly','monthly','yearly','standing','none')),
  activity_kind text,
  call_outcome  text check (call_outcome in ('conversation','meeting_scheduled')),
  segment       text check (segment in ('anyone','agents_partners','leads','past_clients','vips')),
  goal_type     text not null default 'quantity' check (goal_type in ('boolean','quantity')),
  title         text check (char_length(title) <= 120),
  starts_on     date not null default current_date,
  due_on        date,
  weekdays_only boolean not null default false,
  archived_at   timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists public.goal_checkins (
  id         bigint generated always as identity primary key,
  goal_id    uuid not null references public.goals(id) on delete cascade,
  on_date    date not null,
  amount     numeric not null default 1,
  undone_at  timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- E. Email consent  (02 §6.3). Default is NO consent.
-- ---------------------------------------------------------------------
create table if not exists public.email_consent (
  id            uuid primary key default gen_random_uuid(),
  contact_id    uuid not null references public.contacts(id) on delete cascade,
  email         text not null,
  status        text not null check (status in ('granted','withdrawn','stopped_all')),
  method        text check (method in ('existing_relationship','verbal','written','web_form','documented_import')),
  evidence_ref  text check (char_length(evidence_ref) between 3 and 500),
  received_at   timestamptz,
  withdrawn_at  timestamptz,
  created_at    timestamptz not null default now()
);
create unique index if not exists email_consent_contact_email on public.email_consent (contact_id, lower(email));

-- ---------------------------------------------------------------------
-- F. Call blocks  (02 §7)
-- ---------------------------------------------------------------------
create table if not exists public.call_blocks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid(),
  business_id   text not null default 'bay' check (business_id in ('bay','mpg')),
  title         text not null default 'Call block',
  starts_at     timestamptz not null,
  duration_min  integer not null default 60 check (duration_min between 15 and 480),
  focus_areas   text[] not null default '{}'
                  check (focus_areas <@ array['vips','referral_partners','pre_approved','leads',
                                              'loan_status_updates','past_clients','dialer_list']::text[]),
  dialer_list_id uuid references public.dialer_lists(id) on delete set null,
  google_event_id text,        -- when mirrored to Google Calendar
  recurrence    jsonb,         -- v2: {frequency, interval, by_weekday, ends_on | count}
  status        text not null default 'planned' check (status in ('planned','in_progress','done','skipped')),
  created_at    timestamptz not null default now()
);

create table if not exists public.call_block_items (
  id            uuid primary key default gen_random_uuid(),
  call_block_id uuid not null references public.call_blocks(id) on delete cascade,
  contact_id    uuid references public.contacts(id) on delete cascade,
  dialer_lead_id uuid references public.dialer_leads(id) on delete cascade,
  focus_area    text,
  reason        text,          -- why suggested, e.g. 'pre-approved 21 days, no touch 9 days'
  position      integer not null,
  status        text not null default 'queued' check (status in ('queued','done','skipped','removed')),
  activity_ref  uuid,          -- the call that completed it (activities.id or dialer_calls.id)
  created_at    timestamptz not null default now(),
  check (num_nonnulls(contact_id, dialer_lead_id) = 1)
);
create index if not exists call_block_items_block on public.call_block_items (call_block_id, position);

alter table public.activity_logs
  drop constraint if exists activity_logs_call_block_fk,
  add constraint activity_logs_call_block_fk foreign key (call_block_id)
      references public.call_blocks(id) on delete set null;

alter table public.contact_events
  add column if not exists loan_id uuid references public.loans(id) on delete set null;

-- ---------------------------------------------------------------------
-- G. Journeys  (02 §7). v1 = to-do and draft steps only (01 decision).
-- ---------------------------------------------------------------------
create table if not exists public.journeys (
  id              uuid primary key default gen_random_uuid(),
  business_id     text not null default 'bay' check (business_id = 'bay'),
  name            text not null check (char_length(name) <= 100),
  start_kind      text not null check (start_kind in ('contact_added','lead_added','lead_stage',
                    'loan_milestone','partner_added','partner_stage','tag','manual')),
  start_value     text,
  stop_kind       text check (stop_kind in ('loan_milestone','tag','lead_stage','partner_stage')),
  stop_value      text,
  filter          jsonb,        -- same tree shape as Updog contact filters (02 §9)
  loan_condition  jsonb,        -- {version:1, loan:[{field, op, values}]}
  pause_on_reply  boolean not null default false,
  is_on           boolean not null default false,
  switched_on_at  timestamptz,
  starter_key     text,         -- which built-in template it came from, if any
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.journey_steps (
  id            uuid primary key default gen_random_uuid(),
  journey_id    uuid not null references public.journeys(id) on delete cascade,
  position      integer not null check (position between 0 and 49),
  name          text not null check (char_length(name) <= 200),
  kind          text not null check (kind in ('todo','email','text','card','tag')),  -- 'gift' skipped
  activity_kind text,           -- for todo: phone | text | face_to_face ...
  script        text,           -- HTML, merge fields {{first-name}} {{lo-name}}
  with_role     text check (with_role in ('referred_by','listing_agent','buyer_agent','referral_partner','title')),
  anchor        text not null check (anchor in ('previous','start','date','milestone','birthday')),
  amount        integer not null default 0 check (amount between 0 and 3650),
  unit          text not null default 'days' check (unit in ('hours','days','weeks','months')),
  at_time       time check (extract(minute from at_time) in (0,30)),
  on_date       date,
  milestone_key text,
  send_mode     text check (send_mode in ('auto','review')),   -- v1: always 'review'
  recipients    jsonb,          -- [{role} | {contact_id}], max 12
  condition     jsonb,          -- per-step loan condition
  email_subject text,
  email_html    text,
  text_words    text check (char_length(text_words) <= 1000),
  card_message  text check (char_length(card_message) <= 300),
  tag           text,
  unique (journey_id, position)
);

create table if not exists public.journey_runs (
  id           uuid primary key default gen_random_uuid(),
  journey_id   uuid not null references public.journeys(id) on delete cascade,
  contact_id   uuid not null references public.contacts(id) on delete cascade,
  loan_id      uuid references public.loans(id) on delete set null,
  status       text not null default 'running' check (status in ('running','paused','stopped','done','cancelled')),
  started_at   timestamptz not null default now(),
  paused_reason text,           -- 'reply' | 'manual'
  ended_at     timestamptz,
  unique (journey_id, contact_id, loan_id)
);

create table if not exists public.journey_run_steps (
  id           uuid primary key default gen_random_uuid(),
  run_id       uuid not null references public.journey_runs(id) on delete cascade,
  step_id      uuid not null references public.journey_steps(id) on delete cascade,
  due_at       timestamptz not null,
  status       text not null default 'scheduled' check (status in ('scheduled','waiting_review','done','skipped','failed')),
  work_item_id uuid references public.work_items(id) on delete set null,   -- todo steps
  draft_id     uuid,            -- bot_drafts.id or text_outbox.id for email/text steps
  done_at      timestamptz,
  unique (run_id, step_id)
);
create index if not exists journey_run_steps_due on public.journey_run_steps (status, due_at);

-- ---------------------------------------------------------------------
-- H. Email campaigns, programs, sends  (02 §7). Needs a sender (05).
-- ---------------------------------------------------------------------
create table if not exists public.email_campaigns (
  id           uuid primary key default gen_random_uuid(),
  business_id  text not null default 'bay' check (business_id = 'bay'),
  kind         text not null check (kind in ('broadcast','sequence','program','status_update','weekly_update')),
  program_key  text check (program_key in ('agent_market_update','borrower_market_update',
                 'weekend_warrior','refinance_opportunities','borrower_holidays','agent_holidays',
                 'birthday','loan_anniversary','first_payment','google_review',
                 'partner_weekly','client_weekly')),
  name         text not null,
  audience     jsonb,          -- filter tree (02 §9)
  state        text not null default 'draft' check (state in ('draft','scheduled','on','paused','archived')),
  schedule     jsonb,          -- {at, repeat: once|yearly|weekly, weekday, time}
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.email_campaign_steps (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.email_campaigns(id) on delete cascade,
  position     integer not null,
  wait_days    integer not null default 0,
  subject      text not null,
  html         text not null,
  unique (campaign_id, position)
);

create table if not exists public.email_campaign_members (
  campaign_id  uuid not null references public.email_campaigns(id) on delete cascade,
  contact_id   uuid not null references public.contacts(id) on delete cascade,
  status       text not null default 'active' check (status in ('active','paused','removed','done')),
  next_step    integer not null default 0,
  joined_at    timestamptz not null default now(),
  primary key (campaign_id, contact_id)
);

-- Every email that went (or was held). Also the log for status and weekly updates.
create table if not exists public.email_sends (
  id            uuid primary key default gen_random_uuid(),
  campaign_id   uuid references public.email_campaigns(id) on delete set null,
  contact_id    uuid references public.contacts(id) on delete set null,
  loan_id       uuid references public.loans(id) on delete set null,
  milestone_key text,
  to_email      text not null,
  subject       text not null,
  status        text not null check (status in ('held','queued','sent','delivered','opened','bounced','complained','skipped')),
  skip_reason   text,          -- no_consent | frequency_cap | unsubscribed | quiet
  provider_id   text,
  held_until    timestamptz,   -- 'wait for review' updates drop after 7 days
  sent_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists email_sends_contact_day on public.email_sends (contact_id, sent_at);
-- Frequency cap (1/day, 3/week routine email) is enforced in the sender from this table.

-- ---------------------------------------------------------------------
-- I. Texts through the LO's own phone, cards, templates  (02 §7; 05)
-- ---------------------------------------------------------------------
create table if not exists public.text_outbox (
  id            uuid primary key default gen_random_uuid(),
  business_id   text not null default 'bay' check (business_id = 'bay'),
  contact_id    uuid not null references public.contacts(id) on delete cascade,
  to_phone_e164 text not null,
  body          text not null check (char_length(body) between 1 and 1000),
  source        text not null check (source in ('manual','journey','status_update','weekly_update','bulk')),
  source_ref    uuid,
  status        text not null default 'waiting' check (status in ('waiting','sending','sent','failed','skipped','expired')),
  expires_at    timestamptz not null default now() + interval '3 days',
  sent_at       timestamptz,
  device        text,          -- which relay sent it (05)
  error         text,
  created_at    timestamptz not null default now()
);
create index if not exists text_outbox_waiting on public.text_outbox (status, created_at) where status = 'waiting';
-- App rule (not a constraint): refuse when contact_extras.no_text or do_not_contact,
-- outside 8am-9pm in the contact's zone, or when 50 are already waiting.

create table if not exists public.card_orders (
  id            uuid primary key default gen_random_uuid(),
  contact_id    uuid references public.contacts(id) on delete set null,
  provider      text not null default 'handwrytten',
  design_id     text not null,
  font_id       text,
  message       text not null check (char_length(message) <= 300),
  mail_to       jsonb not null,   -- address snapshot at order time
  status        text not null default 'draft' check (status in ('draft','ordered','sent','cancelled','failed')),
  cost_cents    integer,
  provider_order_id text,
  journey_run_step_id uuid references public.journey_run_steps(id) on delete set null,
  ordered_at    timestamptz,
  created_at    timestamptz not null default now()
);

create table if not exists public.message_templates (
  id          uuid primary key default gen_random_uuid(),
  business_id text not null default 'bay' check (business_id in ('bay','mpg')),
  channel     text not null check (channel in ('text','email')),
  name        text not null,
  subject     text,
  body        text not null,      -- merge fields {first_name} {last_name} {full_name} {my_first_name}
  last_used_at timestamptz,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- J. Views
-- ---------------------------------------------------------------------
-- Birthdays and home anniversaries in the next 7 days (Today page, call blocks).
create or replace view public.v_occasions with (security_invoker = true) as
select c.id as contact_id, 'birthday'::text as kind,
       make_date(extract(year from current_date)::int,
                 extract(month from x.birthday)::int, extract(day from x.birthday)::int) as on_date
from public.contacts c join public.contact_extras x on x.contact_id = c.id
where c.business_id = 'bay' and x.birthday is not null
  and not (extract(month from x.birthday) = 2 and extract(day from x.birthday) = 29)
union all
select l.contact_id, 'loan_anniversary',
       make_date(extract(year from current_date)::int,
                 extract(month from l.funded_on)::int, extract(day from l.funded_on)::int)
from public.loans l
where l.business_id = 'bay' and l.contact_id is not null and l.funded_on is not null
  and not (extract(month from l.funded_on) = 2 and extract(day from l.funded_on) = 29);
-- NOTE: Feb 29 dates and year wrap (late Dec → early Jan) need handling in the real version.

-- ---------------------------------------------------------------------
-- K. RLS: owner-only, same as bot_drafts
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['contact_extras','lead_details','loan_milestones','loan_parties',
    'activity_logs','activity_points','streak_state','goals','goal_checkins','email_consent',
    'call_blocks','call_block_items','journeys','journey_steps','journey_runs','journey_run_steps',
    'email_campaigns','email_campaign_steps','email_campaign_members','email_sends',
    'text_outbox','card_orders','message_templates']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner all %1$s" on public.%1$I', t);
    execute format('create policy "owner all %1$s" on public.%1$I for all to authenticated
                    using (public.is_owner()) with check (public.is_owner())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- L. v2 (not for the first build): loan_comparisons, score event ledgers,
--    call-block recurrence expansion, the shared filter-tree evaluator
--    public.match_filter(contact_id uuid, filter jsonb) returns boolean.
-- ---------------------------------------------------------------------
