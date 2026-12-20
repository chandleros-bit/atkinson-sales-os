# 00 — Sales OS baseline (what exists before Updog)

**Date:** 2026-12-19
**Read from:** `origin/main` at `b60166c` (PR #169, 2026-12-16), the live Supabase project `atkinson-sales-os` (structure only, no rows read), and the specs in `docs/superpowers/specs/`.
**Purpose:** every Updog finding in `01`–`06` is compared against this file. "In Sales OS" means it is on `main` and deployed. "Spec'd" means a design doc exists but the feature isn't built.

> The `Status:` lines inside many specs are stale. Several say "Nothing built", but the code merged later (PRs #160–#168). This file goes by what is on `main`, not by those lines.

---

## 1. Shape of the app

- **Stack:** React 18 + Vite 5 + Tailwind 3, React Router 6, Supabase (Postgres 17, RLS, pg_cron, Deno Edge Functions), hosted on Vercel. CI runs lint and about 2,200 tests on every PR (`.github/workflows/ci.yml`). Edge functions deploy from `deploy-functions.yml`.
- **Two books, one app:** `businesses` holds `bay` (Bayway, green) and `mpg` (MPG, blue). Nearly every table carries `business_id`. The global **All / MPG / Bayway** switch (`BusinessContext`) filters screens. Row color always comes from the row's own business.
- **Sources of truth stay outside:** FollowUpBoss (FUB) for Bayway people, tags and tasks; Zoho CRM for MPG; ARIVE for Bayway loans (CSV import); Outlook (ICS feeds) and Google Calendar for meetings. Sales OS mirrors them and writes back through one function, `crm-action`.
- **Roles:** `user_roles` with `owner` and `assistant`. Assistants see only the books in `books[]` (`can_read_book()`). They get the Workbench view, and their writes are audited in `v_assistant_writes`.
- **AI already in use:** contact summaries (`contact_summaries`), opportunity notes (`opportunity_picks.ai_note`), first-note detection, the daily briefing, and Duet bot drafts (Claude Duet writes FUB notes that become `bot_drafts`).

## 2. Screens and routes (sidebar after the Dec navigation slimdown)

| Sidebar | Route(s) | What it is |
|---|---|---|
| **Today** | `/` | One queue worked down to zero (Today queue spec, built in PR #163). Groups: Handed to you → Replied to you → Overdue → Due today. Batches of 10, snooze, outcome sheet, "Power dial the calls". Right column: today's numbers vs target, Going quiet, Bot, Next meeting. |
| Saved lists | `/?list=calls\|files\|partners\|theme\|quiet\|past_clients\|drafts` | Filters over the Today queue, not separate pages |
| **Pipeline** | `/pipeline`, `/bayway/pipeline`, `/mpg/pipeline` | Kanban board. Bayway folds to one stage group at a time (Lead / In process / Closing) with health-mix bars (PR #169). Quiet limits per stage (PR #161). |
| **People** | `/people`, `/people/borrowers`, `/people/merchants`, `/people/partners`, `/people/activity`, `/people/:id` | Contact lists per book, Partners (realtor CRM with HAR stats, stages, classes), Activity feed, and the full record page (PR #162) |
| **Calendar** | `/calendar` | Merged agenda: two Outlook ICS feeds plus Google Calendar push (`gcal-push`) for `contact_events` |
| **Reports** | `/reports/month`, `/reports`, `/analytics`, `/bayway/loans`, `/bayway/tune-up` | Month cards (old Overview), snapshot reports, analytics, ARIVE Loans panels, Tune-up |
| Workbench (assistant only) | `/workbench`, `/priority` | Assistant's day: lists, file sheet, hard dates, end-of-day wrap |
| Tasks | `/tasks` | FUB + Zoho tasks, plus `work_items` |
| Power Dialer | `/dialer`, `/dialer/:listId`, `/dialer/queue`, `/dialer/settings` | CSV call lists, DNC scrub, calling-hours guard, scripts, CRM push queue |
| Reference | `/reference` | Lenders, AEs, links |
| Settings | `/settings`, `/sync`, `/rate` | Targets, priority rules, sync health, lead rating |
| (not in sidebar) | `/bayway/opportunities`, `/bayway/drafts`, `/bayway/priority-leads` | Past-client picks (refi radar today), bot drafts inbox, scored leads |

Phone: it's a PWA (`manifest.webmanifest`, apple-touch icon). Today has swipe gestures. There is no native app.

## 3. Bayway pipeline stages (the eight)

Stages live in **FUB tags**, not FUB person stages (only the FUB account owner can edit person stages). Rule source: `supabase/functions/_shared/bay-stages.ts`, mirrored in SQL `derive_stage()` (last changed in migration 0063). A lead is on the board only when its FUB person stage is `Lead` or `Pre-Qualified`.

| # | Board column | FUB tag(s) that put it there | Move-stage writes |
|---|---|---|---|
| 1 | New Lead | none of the below | removes workflow tags |
| 2 | Attempted | `attempted` | `attempted` |
| 3 | Contacted/Working | `working estimate` | `Working Estimate` |
| 4 | Application/Estimate Sent | `estimate sent`, `application sent` | either one |
| 5 | Application Received | `application received`, `need docs`, `under contract`, or person stage Pre-Qualified | `application received` |
| 6 | Pre-Approved | `pre-approved` | `Pre-Approved` (keeps the app tags) |
| 7 | Disclosed | `disclosed` | `Disclosed` (keeps the app tags and pre-approved) |
| 8 | Nurture / Credit Repair | `nurture`, `credit repair` | one or the other |
| — | Lost (not a column) | `lost` | `Lost` |

Precedence: Lost > parked (Nurture/Credit Repair) > Disclosed > Pre-Approved > Pre-Qualified person stage > furthest workflow tag > New Lead. `contacts.stage_key` and `stage_since` cache the result. `contact_stage_events` logs moves. The board groups 1–3 as **Lead**, 4–5 as **In process**, and 6–7 as **Closing** (PR #169).

**Not covered by the eight:** anything after Disclosed (processing, underwriting, clear to close, closed, funded). Those statuses exist only on `loans.stage` / `loans.stage_group` from the ARIVE import. The Disclosed comment in code says "Will move to an Under Contract pipeline once that exists."

MPG has its own stage function (`mpg_stage()`, migration 0064) over Zoho statuses. Nothing in this project may change it.

## 4. Data model today (live, 59 tables in `public`)

Columns marked `!` are NOT NULL. Approximate row counts are omitted on purpose.

### Core (multi-book)
- **businesses** `id! name! accent_color! secondary_color`
- **stages** `id! business_id! name! sort_order! is_won! is_lost! external_id` (CRM stages; the Bayway board uses tags instead)
- **contacts** `id! business_id! source_crm! external_id! name company email phone owner person_stage last_touch_at raw(jsonb) updated_at! score tier last_activity_at ai_note ai_note_generated_at stage_key stage_since first_note first_note_at first_note_checked_at`. One row per CRM person. `raw` holds the full FUB/Zoho payload: tags, source, custom fields, addresses, birthdays when present.
- **deals** `id! business_id! source_crm! external_id! contact_id stage_id name value secondary_value expected_close segment_tag referral_partner next_action_at stage_entered_at status! raw`. Barely used: Bayway doesn't use FUB deals.
- **activities** `id! business_id! source_crm external_id type contact_id deal_id occurred_at notes raw direction`. Calls, notes, appointments, emails, and now FUB texts (PR #165).
- **tasks** `id! business_id! source_crm! external_id! contact_id deal_id title task_type due_at priority owner is_completed! raw updated_at!`. Mirrors FUB and Zoho tasks.
- **calendar_events** `id! source_account! external_id! title starts_at ends_at location is_all_day! raw`
- **contact_events** `id! user_id! business_id! contact_id! kind! starts_at! duration_min! note remind_min status! reminded_at`. Meetings and calls Sales OS schedules itself (pushed to Google Calendar).
- **metrics_daily** `id! business_id! date! metric_key! value!`. Daily counters such as `calls`, `live_conversations`, `owner_conversations`. The dialer bumps these through `dialer_metric_bump()`.
- **settings** `key! value(jsonb)!`. Includes the per-business daily and weekly **targets** (`metric_targets`), priority rules, and quiet days by stage.
- **sync_log**, **oauth_tokens**, **crm_actions** (the audit trail of every write-back: `action! request! results status!`), **user_roles**

### Daily work
- **work_items** `kind! title status! waiting_on check_back_on due_on notes review_docs focus_week focus_role checklist(jsonb)!`
- **queue_snoozes** `user_id! item_key! until! count!`, **dial_skips**, **lead_snoozes**, **bad_numbers**
- **workbench_days** `user_id! day! lists pulled_in closed_at wrap(jsonb)`. Day plan and end-of-day wrap.
- **growth_checkins** `week_start! done! total! note`. Weekly focus.
- **briefing_sends**, **slack_alerts_sent**

### Pipeline and loans
- **loans** (ARIVE): `arive_loan_id! business_id! loan_officer role! borrower_* co_borrower_* contact_id amount purpose stage stage_group property_address property_state lender title_company closed_on funded_on firm_closing_on application_on rate loan_type term_months buyer_agent_* seller_agent_* scenario_auto! scenario_override comp_override raw lock_date lock_expires_on arive_closing_on close_override first_imported_at! last_seen_at!`
- **lead_ratings** `contact_id! temperature! est_amount close_month rated_at! score_at_rating`
- **lead_quick_facts** `contact_id! field! value!`, **contact_summaries** (AI summary per contact), **contact_stage_events**
- **borrower_doc_tracking** + **borrower_docs** (needs-list per borrower, `doc_type status first_requested_at received_at`)
- **market_notes** (lock-watch daily note)

### Past clients (today's refi radar)
- **past_client_property** `contact_id! address city state zip county recording_date sale_price orig_loan_amount rate_actual term_months loan_type lender market_value homestead parcels_owned kept_prior_home! source confidence is_manual!`
- **pmms_weekly** `week_date! rate_30_fixed! rate_15_fixed` (Freddie Mac PMMS)
- **opportunity_estimates** `contact_id! est_rate est_balance est_value est_equity est_ltv years_owned inputs!`
- **opportunity_picks** `pick_date! contact_id! rank! score! kind! reason_codes[]! ai_note status! outcome_note crm_action_id`
- **enrichment_review** (property-match candidates for approval)

### Partners
- **partner_profiles** `contact_id name! email phone brokerage partner_type! partner_stage! stage_since! source! next_touch_due notes har_url closings_12mo volume_12mo avg_price buyer_side_pct areas preferred_lender score score_parts`
- **partner_stage_events**, **partner_classes**, **class_attendance**
- **contact_relationships** (FUB relationships, e.g. a borrower's agent), **contact_relationship_syncs**

### Dialer and outreach
- **dialer_lists**, **dialer_leads**, **dialer_sessions**, **dialer_calls** (outcomes: `no_answer voicemail owner_unavailable bad_number not_interested do_not_call callback_requested interested appointment_set application_sent`; `is_connect` is generated from them), **dialer_push_queue**, **dialer_scripts** (`max_attempts min_retry_hours hours_guard sms_template email_*`), **dnc_numbers**
- **bot_drafts** (`bot draft_type status original_* final_* change_pct reason outcome fub_note_id`), **bot_changes**, **bot_files** (the bot's self-edit and learning loop)

### MPG only (don't touch)
- **mpg_prospect_lists**, **mpg_prospects**, **mpg_touches**

### Marketing and reference
- **source_aliases**, **marketing_spend** (lead-source ROI)
- **reference_lenders**, **reference_links**

### Key views and functions
`v_active_pipeline`, `v_bayway_contacts`, `v_mpg_contacts`, `v_people` + `search_people()`, `v_bayway_activity`, `v_mpg_activity`, `v_tasks`, `v_lead_signals`, `v_priority_leads`, `v_dial_contacts`, `v_loan_agents`, `v_partners`, `v_partner_due_today`, `v_lock_watch`, `v_contact_touches`, `v_reply_candidates`, `v_bot_approval_weekly`, `v_growth_weeks`, `v_enrich_progress`, `v_dialer_lists`. Write RPCs: `set_borrower_doc`, `seed_borrower_docs`, `partner_funnel`, `call_connected`, `derive_stage`, `mpg_stage`.

## 5. Edge functions and schedules

| Function | Schedule | Does |
|---|---|---|
| `fub-sync` + `fub-webhook` | every 2 min + webhook | FUB people, tags, stages → `contacts` |
| `fub-activity-sync` | every 2 min | calls, notes, appointments, emails and texts (per contact) → `activities`; `[CA bot draft]` notes → `bot_drafts` |
| `fub-task-sync` | 15 min | FUB tasks → `tasks` |
| `zoho-sync`, `zoho-activity-sync`, `zoho-task-sync` | 15 min | MPG mirror (calls only for activity) |
| `outlook-sync` | 15 min | two ICS feeds → `calendar_events` |
| `gcal-push` | 5 min | `contact_events` → Google Calendar |
| `sheets-docs-sync` | 15 min | Google Sheet needs-lists → `borrower_docs` |
| `score-fub-leads` | nightly | lead score and tier |
| `opportunity-nightly` | weekdays 6–7 AM CT | past-client picks with AI notes |
| `pmms-refresh` | Fridays | Freddie Mac rate |
| `where-it-stands` | nightly | contact summaries |
| `quiet-publish` | weekdays 6:30 AM CT | quiet deals → FUB `CA Quiet` tag for Duet |
| `daily-briefing` | weekdays 3 runs | briefing email (owner and assistant) |
| `slack-alerts` | 5 min | Slack pings (new lead, lock expiry, etc.) |
| `crm-action` | on demand | every write-back to FUB or Zoho (stage move, task, note, call log) |
| `dialer-crm-check`, `dialer-crm-push`, `enrichment-import`, `bot-repo` | on demand | dialer CRM match and push, property enrichment, bot file edits |

All cron calls go through `private.invoke_edge()` with the `CRON_SECRET` gate (migrations 0080, 0083).

## 6. Feature inventory, for the Updog comparison

**In Sales OS (built):**
- Daily work: Today queue with groups, batches, snooze and outcomes; saved lists; per-business daily targets with Behind / On pace; weekly and monthly call metrics; weekly focus check-ins; daily briefing email; Slack alerts; assistant Workbench with end-of-day wrap
- Calls: Power Dialer (CSV lists, DNC list, calling-hours guard, scripts, retry limits, CRM push queue); a 5-attempt new-lead call cadence with weekday theme lists; post-call outcome sheet; auto call counts
- Pipeline: the eight-stage Bayway board with health, quiet limits and stage moves written back to FUB; lead temperature and forecast; speed-to-lead banner; lock watch and hard dates; borrower needs-list
- Loans: ARIVE CSV import with stage groups, lender spread, funded, commission estimate, lock dates
- Past clients: daily picks from rate gap, equity, PMI, anniversary, ARM, engagement and move-up window, with property matching and an AI note (`/bayway/opportunities`)
- Partners: realtor CRM with stages, HAR production stats, score, next-touch due, classes and attendance, partner funnel
- People: full record page with an AI "where it stands" summary, activity, docs, quick facts, CRM deep links, search palette
- Communication: email replies from FUB surfaced in Today; FUB texts stored (only the texts that go through FUB); Duet bot drafts approved in Sales OS and sent through Outlook `mailto:`
- Reports: month cards, lead-source ROI with marketing spend, analytics
- Calendar: merged Outlook ICS feeds plus Google push for Sales OS meetings

**Spec'd, not built** (from `docs/superpowers/specs/2026-10-28-growth-features-design.md` and the unmerged `docs/audit-and-growth-roadmap` branch):
- Calendar marketing layer: marketing items (post, email, open house, event) with an idea backlog, and Buffer auto-publish
- Outlook unreplied and flagged emails (needs a Microsoft 365 app registration)
- Settings → Integrations tab
- Overview goal metrics as first planned (superseded by `metric_targets`)
- Replies for MPG (waits on Zoho email sync) and replies by text (waits on a business texting line)
- Under Contract pipeline after Disclosed (mentioned in code, no spec)

**Named in the brief, but no spec exists (confirmed with you):** refi radar as its own spec (the built Opportunities feature covers most of it), points and streaks, journeys, and weekly partner/borrower status updates. The only status-update piece today is the Partners "Copy update" idea in the growth spec.

**Not in Sales OS at all:** points, streaks or leaderboards; journeys or drip sequences of any kind; bulk email sending; a text sending channel (you text from personal iMessage); landing pages or calculators; handwritten cards; birthday, anniversary or holiday automations (outside of opportunity picks); RETR or other market data beyond PMMS; Zapier; PhoneBurner; a team or league view.

## 7. Guardrails every later spec must respect

1. **MPG stays untouched:** `mpg_*` tables, `mpg_stage()`, Zoho sync functions and MPG rows in shared tables. New Bayway features add `business_id = 'bay'` filters, never drop them.
2. **The All / MPG / Bayway switch:** any new screen reads `BusinessContext`. In All mode, Bayway-only features show a Bayway label or hide.
3. **FUB sync:** FUB stays the system of record for Bayway people and stage tags. New features add columns or tables beside `contacts`. They don't overwrite `contacts` fields the sync owns. Writes go through `crm-action`, and the FUB footprint stays on `CA`-prefixed tags and notes (the shared-account rule from the Duet spec).
4. **Zoho sync:** no changes.
5. **Compliance answer of 2026-11-16:** borrower data may go to an AI provider. Anything that *sends* to borrowers (texts, email blasts) is new ground and needs its own compliance check (see `05`).
