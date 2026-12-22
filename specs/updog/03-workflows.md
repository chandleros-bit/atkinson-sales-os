# 03: Workflows

Phase 3 of the Updog study. Each workflow is written as **trigger → conditions → steps → end state**, first as Updog does it and then as Sales OS should. Where a Sales OS spec already covers the ground, this file gives a **diff against that spec** (ADD / CHANGE / KEEP) and does not rewrite it.

**Tags.** OBSERVED means seen, with the source in brackets: `[mcp:tool]` for an Updog MCP schema, description or response; `[ui:/path]` for an Updog screen from Phase 1; `[spec:file]` for an existing Sales OS spec. INFERRED means reasoned, not seen. Tables and fields refer to `02-data-model.md` and `proposed-migrations.sql`.

**Scope.** Bayway only unless a row says otherwise. These features were kept in Phase 1. Leaderboards, leagues and Power Hours are skipped and only summarized in §17.

**Specs these diffs are against** (all in `docs/superpowers/specs/`):
`2026-12-10-today-queue-design.md` (Today), `2026-10-30-arive-loans-import-design.md` (ARIVE import), `2026-10-29-dialer-cadence-design.md` (cadence), `2026-12-10-replies-design.md` (Replies), `2026-12-10-duet-bot-drafts-design.md` (Duet), `2026-11-03-temperature-forecast-briefings-design.md` (Briefings), `2026-10-29-contact-events-design.md` (Contact events).

---

## 1. Starting the day: Updog "My Day" vs Sales OS "Today"

### How Updog does it
- **Trigger:** the LO opens Home or My Day, or the morning "Your Day" email arrives. The email goes at **08:00** in the LO's time zone, with **weekends off** by default and a setting for birthday reminder days [mcp:updog_your_day_get `settings`].
- **What's in it** [mcp:updog_your_day_get]:
  - **Yesterday:** points against the goal, activities by kind, streak, loan milestones (credit pulls, pre-approvals, submissions, locks, fundings, funded volume), new leads, goals, and rank on the points board.
  - **Today:** calendar events, the call queue, occasions (birthdays and anniversaries), "posts to share".
  - **Worth a look:** loans, leads and partners, each with a link, plus how many journey steps are due, gifts that need an address, and refi and pipeline items.
- **My Day page** [ui:/my-day]: a day calendar on the left and an *Event Queue* on the right. Call blocks are calendar events with their own queue (§3). Journey tasks are prioritized for Home [mcp:updog_journey_home_tasks]. The Tasks page orders them overdue → today → no date (longest waiting first) → each of the next 14 days, with a count of the later ones [mcp:updog_journey_task_rails].
- **End state:** the LO works events and queues in time order. Points fill the ring (§2).

### Diff vs Today [spec:today-queue] and Briefings [spec:temperature-forecast-briefings]
Today is a single queue in a fixed group order (Handed to you → Replied to you → Overdue → Due today), served in batches of 10. Updog is organized by time of day (calendar first). **KEEP the queue.** It is the better design for one LO, and the spec says "the order stays predictable". Take three Updog ideas into it:

| # | Change | Where |
|---|---|---|
| ADD | **Journey to-dos** join the queue as `work_items` with `kind='journey_step'` (§7). They sort into Overdue or Due today by `due_at` like any other work item. No new group. | Today §2 |
| ADD | **Call blocks** (§3). When a block's start time arrives, its uncalled items form the **current batch**, ahead of the normal order, labeled "Call block 10:00–11:00". When the block ends or is cleared, the normal batch comes back. The "batch is fixed" rule still holds inside the block. | Today §3 |
| ADD | **A points ring** at the top of the right column, above Today's numbers: "62 / 100" with the four bucket colors (§2). Today's numbers stays. | Today §8 |
| ADD | **Occasions line** in the right column: birthdays and home anniversaries today or this week, from `v_occasions` (§11). Each name opens the record page. | Today §8 |
| CHANGE | **Daily briefing** (owner email, 7:30 AM): add **Yesterday's points / streak** to *Numbers*, **Occasions today** to *Today*, and a **Journey steps due** count. No other change. The send time stays 7:30, since the briefing goes out before Updog's 08:00. | Briefings §3 |
| KEEP | No greeting, no morning brief on the page, no AI ordering. | Today §1, Out of scope |

---

## 2. Activity → points → streak → goals

### How Updog does it
- **Trigger:** an activity is logged, by hand, from a call queue item, by PhoneBurner, or by Ask Updog [mcp:updog_activity_log; ui:/settings/integrations PhoneBurner].
- **Conditions:** calls, texts, cards, face-to-face meetings, partner events and DMs need a contact. A note needs a contact. Workouts take no contact and are counted in **bands** (30 / 45 / 60 minutes, rounded down; under 30 minutes isn't recorded) [mcp:updog_activity_log].
- **Steps** (OBSERVED unless marked):
  1. Points are awarded by the service (the table in `02` §6.1). The user can't edit points; a correction changes only the outcome or label [mcp:updog_activity_correct].
  2. Points go into one of four buckets: Conversation, In Person, Social, Fitness. Fitness is capped at **16 a day** [mcp:updog_activity_progress].
  3. When the day's total reaches **100**, the day counts toward the streak. **Weekends and holidays don't break a streak**, but hitting 100 on one still counts toward it [mcp:updog_setup_checklist_get, "Keep a five-day streak"].
  4. On a missed business day: if auto freeze is on and one is banked, a **freeze** is spent and the streak lives. Otherwise the streak ends, and a repair is offered for **3 business days** at one freeze per missed day. Freezes bank up to **15**, and one is earned every **10** days (`nextIn: 10`; INFERRED: 10 qualifying days) [mcp:updog_streak_current, updog_streak_freeze_mode, updog_streak_freeze_use].
  5. Goals tick: an activity goal by kind, or by call outcome (conversation, meeting-scheduled) and segment (agents-partners, leads, past-clients, VIPs); production goals from loan milestones (applications, credit pulls, pre-approvals, locks, fundings, funded volume) [mcp:updog_goal_create]. A goal can be checked in by hand, and a check-in can be undone [mcp:updog_goal_check_in, updog_goal_check_in_undo].
  6. Deleting an activity removes its points [mcp:updog_activity_delete].
- **End state:** ring and streak updated, goal progress updated, best day kept [mcp:updog_activity_personal_best].

### How Sales OS should do it
- **Trigger:** any of
  - (a) a `crm-action` `log_call` from Today, the record page or the Dialer;
  - (b) the FUB sync bringing in a call or text logged elsewhere;
  - (c) an `activity_logs` row (face-to-face, event, open house, social, workout, card);
  - (d) a dialer call.
- **Steps:**
  1. A pure function `pointsFor(source_row)` returns `{bucket, kind, outcome, points}` from the `settings.points_rules` table. Defaults are Updog's values: phone no-answer 1 / talked 8 / meeting set 10, text 2, card 4, face-to-face 12, self-hosted event 20, partner event 10, sponsored open house 20, open-house stop-by 10, social post 4, DM 2, workout 4/6/8.
  2. An `activity_points` upsert keyed by `(source_table, source_id)`, so a re-sync can't double count. Voicemail counts as no-answer (1). Bad number scores 0.
  3. A nightly job, `points-rollup` at 11:55 PM Central, rebuilds today's ledger from sources, voids rows whose source is gone, and updates `streak_state` (business days by the Bayway holiday calendar in `settings`; INFERRED that federal holidays are enough).
  4. Goals read `activity_points` (activity goals) and `loan_milestones` (production goals). No goal stores its own count.
- **Diff vs Today §5 (Done on a call):**
  - ADD a fifth outcome, **Meeting set**. It logs as a conversation, scores 10, and opens the existing contact-events "schedule" sheet [spec:contact-events] for the meeting.
  - KEEP Talked / Voicemail / No answer / Bad number and their follow-up rules.
  - KEEP the 5-try stop.
- **Diff vs Briefings §1 (Numbers):** the per-business call targets stay. Points are a Bayway-and-owner view, and MPG gets no points in v1 (keeps the MPG side untouched).
- **End state:** ring, streak and goals are always derivable from source rows. Nothing is hand-entered except `activity_logs` and goal check-ins.

---

## 3. Call blocks

### How Updog does it
- **Trigger:** the LO creates a calendar event of type **Call_Block** (optionally recurring daily, weekly or monthly) with **focus areas**: VIPs, All_Referral_Partners, Pre_Approved_Clients, All_Leads, Loan_Status_Updates, Past_Clients [mcp:updog_calendar_event_create, updog_call_suggestions_list]. It can also be scheduled from an unscheduled event with `queuedFor` (a day without a time) [mcp:updog_calendar_event_create].
- **Conditions:** suggestions come per focus area. If the block has no areas, it uses all of them. People already queued for that event are left out of the counts [mcp:updog_call_suggestion_counts]. A suggestion can be dismissed or snoozed [mcp:updog_call_suggestion_dismiss, updog_call_suggestion_snooze]. The ranking inside an area isn't exposed (gap, `01` §3).
- **Steps:** the LO adds people to the block's queue (one or many), reorders it, removes people, and sets each item's status [mcp:updog_call_queue_add/reorder/remove/set_status]. Calling and logging the activity with `myDayEventId` + `callQueueItemId` marks the item done [mcp:updog_activity_log]. PhoneBurner can dial a block [ui:/settings/integrations].
- **End state:** the block's queue is cleared. Calls are scored (§2), and planned-event points show as `plannerPoints` [mcp:updog_activity_progress].

### How Sales OS should do it
- **Trigger:** **+ Call block** on Calendar or Today: pick a start time, a length (default 60 minutes) and focus areas. Optionally mirror it to Google Calendar through the existing gcal push [docs/phase-gcal-push-setup.md].
- **Fill rule** (our own; Updog's ranking is not visible):
  1. For each focus area, take people from the existing list builders. The area → list mapping is in `02` §8.3: VIPs → FUB tag VIP; referral partners → `buildThemeList('partners')`; pre-approved → stage 6; leads → `buildDialList` lead cadence; loan status updates → the Tuesday theme list; past clients → Opportunities picks.
  2. Leave out anyone snoozed (`queue_snoozes`, `dial_skips`), anyone already called today, and anyone in another block today.
  3. Fill to `duration_min / 4`, so a 60-minute block holds about 15 calls (INFERRED pace; editable). Areas share the space in the order the user picked them.
  4. Write `call_block_items` with a one-line `reason` ("Pre-approved 21 days, no touch 9 days").
- **Steps:** at start time the block becomes Today's current batch (§1). **Power dial the calls** runs the existing Dialer on the block's items. Each outcome writes through `crm-action` as now and sets the item to `done` with `activity_ref`. **Skip** sets it to `skipped`.
- **End state:** the block is `done` when all items are done, skipped or removed, or when its end time passes; unfinished items go back to the normal queue. A summary line goes into the queue's done area: "Call block: 12 calls, 4 talked."
- **Diff vs cadence:** KEEP the weekday themes. A recurring "Tuesday 10:00 Loan status updates" block is simply the Tuesday theme on the calendar. ADD the theme name as the block's default focus area on its weekday.
- **Diff vs Contact events:** none. Contact events stay one-person reminders. Call blocks are a separate table.
- **As built (LO decisions, 2026-12-21; `src/lib/callBlocks.js`):** these replace the fill rule above where they differ.
  - Past clients: today's picks, then closing anniversaries in the next 14 days, then no contact in 90 days, longest first.
  - Referral partners: starred, Top Partner, Referring, Dream 20, other stages, then prospects. Within each, longest without contact first. Anyone touched in the last 14 days is left out.
  - VIPs is left out for now, and so are repeating blocks.
  - Areas take turns, so they share the space evenly. Space one area can't use goes to the others.
  - Items store the call's `outcome`, not an `activity_ref`.

---

## 4. ARIVE → Sales OS loan data

### How Updog does it
- **Trigger:** the ARIVE API connection, using keys from ARIVE User, Branch or Company settings. People are matched by email [ui:/settings/integrations; mcp:updog_arive_connection_status `matchedTo.email`].
- **Steps** (OBSERVED from tool behavior):
  - Loans come in with **status and dated milestones**. The milestone keys look like ARIVE's own date field names: `credit_order_date`, `preapproval_date`, `lock_date`, `sent_to_processing_registered`, `submit_to_underwriting`, `title_ordered_date`, `hoi_ordered_date`, `appraisal_scheduled_date`, `appraisal_waiver_date`, `initial_cd_signed`, `re_submittal_date`, `broker_check_date` and more [mcp:updog_journey_create].
  - "Application complete" is **the earlier of the TRID date and the borrower's online application** [mcp:updog_journey_create].
  - ARIVE leads can be linked to Updog leads and converted [mcp:updog_lead_arive_*]. A lead turns **Graduated** ("Submitted to Setup") once its loan is in process (INFERRED from the label).
  - **Writes back to ARIVE:** move a loan **forward one status** with a date (never back, never to a status already passed, never on an ARIVE-set-aside or non-ARIVE loan, and ARIVE's own rules can refuse), without ARIVE's email. The move queues Updog's status updates [mcp:updog_pipeline_loan_status_move]. Also buyer/listing agent, co-borrower and some loan fields [mcp:updog_loan_*_set, updog_loan_fields_update].
  - Historical loans added by hand are refused within 45 days of an ARIVE closing for the same person [mcp:updog_contact_loan_add].
- **End state:** pipeline tabs, milestone-triggered journeys and status updates, funnel insights, and past-client anniversaries all run from one loan record.

### Diff vs ARIVE import [spec:arive-loans-import]
The CSV import stays the v1 path, and the API comes later (Phase 5 checks cost and access).

| # | Change |
|---|---|
| ADD | **Optional headers for milestone dates.** If the saved ARIVE report adds them, they're stored: `Credit Pulled Date`, `Pre-Approval Date`, `Lock Date`, `Disclosed Date`, `Submitted to UW Date`, `Approved w/ Conditions Date`, `Clear To Close Date`, `Docs Out Date`, `CD Signed Date`, `Appraisal Ordered/Received Date`, `Title Ordered/Received Date`, `HOI Ordered/Received Date`, `Est. Closing`, `Lock Expiration`, `Credit Expiration`, `First Payment Date`. Each date upserts a `loan_milestones` row (`source='csv'`, unique per loan + milestone), so re-imports are idempotent. |
| ADD | **Status change detection.** When `Stage Name` changes from the stored value, set `loans.status_key` (the mapping table below) and `status_entered_at` = import time, and write a `loan_milestones` row for the new stage if no dated header covered it (`reached_at` = import time, marked approximate in `raw`). |
| ADD | **Milestone events** fire after confirm: for each new `loan_milestones` row, enqueue the status-update check (§5) and the journey start check (§7). With CSV this is batchy (as often as the LO imports), so the **status-update default is "wait for review"**, not auto. |
| ADD | **Loan parties.** Upsert `loan_parties` from the buyer/seller agent and co-borrower columns. Agents are matched to `partner_profiles` by email, then phone (same rule as the Tuesday theme in [spec:dialer-cadence]). |
| CHANGE | **Stage groups** stay as they are. `status_key` is added beside `stage`: App Intake→app_intake, Qualification→qualification, Pre-Approved→pre_approved, Loan Setup→loan_setup, Disclosed→disclosed, Submitted to UW→submitted_to_uw, Approved w/ Conditions→approved_with_conditions, Re-Submittal→re_submittal, Clear To Close→clear_to_close, Docs Out→docs_out, Docs Signed→docs_signed, Loan Funded→loan_funded, Loan Finalized→loan_finalized, Broker Check Received→broker_check_received, Adverse→adverse. |
| KEEP | Browser-side parsing, the scenario rules, the contact match order, no deletes, no write-back to FUB. **No write-back to ARIVE** in any version proposed here. |
| OUT | Moving loans forward in ARIVE from Sales OS (Updog does this). It's risky with ARIVE's own rules and gains little for one LO. Re-check in Phase 5. |

---

## 5. Loan status updates at milestones

### How Updog does it
- **Trigger:** a loan reaches one of **18 milestones**: application received, disclosed, submitted to underwriting, appraisal ordered, title ordered, title received, HOI ordered, HOI received, approved with conditions, appraisal scheduled, appraisal inspected, appraisal received, appraisal waived, CD signed, re-submittal, clear to close, docs out, funded [mcp:updog_loan_updates_get `matrix`]. Appraisal received is manual only [ui:/email/loan-updates].
- **Conditions:**
  - Updates are on, and the sender is ready (licensed company name and mailing address are needed for the footer) [mcp:updog_loan_updates_get `readiness.missing`].
  - The recipient's cell is on for that milestone in the matrix. Defaults: borrowers, buyer's agent and listing agent on; title, both TCs and others off; appraisal received/waived off for the listing agent [mcp:updog_loan_updates_get].
  - Audiences can be paused per loan [mcp:`pausedAudiences`].
  - An ARIVE-off confirmation (`ariveOffConfirmedAt`) shows Updog asks the LO to turn off ARIVE's own milestone emails so borrowers don't get two.
- **Steps:**
  1. `sendMode=automatic`: the email goes as the loan reaches the milestone. `wait`: it's held in *waiting* until the LO sends it from the loan in My Pipeline, and **dropped after 7 days**.
  2. An optional text goes from the LO's own number right after the email, per milestone, with merge fields {first_name} and {property_street}. A text group setting says who gets it (borrowers; the buyer's agent optional) [mcp:updog_loan_updates_get `texts`, `textGroup`].
  3. Loan status emails don't count against the sending limit [mcp:updog_email_send_projection].
- **End state:** a row in recent sends. The loan timeline shows "last loan status email" [mcp:updog_pipeline_list].

### How Sales OS should do it (new; no existing spec)
- **Trigger:** a new `loan_milestones` row (from §4).
- **Conditions:**
  - `settings.loan_updates.on = true`.
  - The milestone × role cell is true (store Updog's default matrix).
  - The recipient has an email.
  - A borrower is not `do_not_contact`.
  - The loan isn't a scenario file.
  - **Consent is not needed** for these. They are transactional messages about an active loan the person is party to (INFERRED: transactional under CAN-SPAM; Phase 5 confirms).
- **Steps:**
  1. Build one email per role from templates in `message_templates` (channel email, name `status:<milestone>:<role>`), with merge fields `{first_name}`, `{property_street}`, `{milestone}`, `{lo_name}`, `{lo_phone}`.
  2. Write `email_sends` with `status='held'`, `held_until = now() + 7 days`.
  3. Show it in Today's **Handed to you** group as one row per loan ("Status update ready: Clear to close · borrower, 2 agents"). **Review** opens the drafts. **Send** queues them.
  4. v1 sends through the briefing's Gmail SMTP path [spec:temperature-forecast-briefings §3] *only if* Phase 5 approves it for client mail; otherwise it opens Outlook drafts like Drafts does today [spec:duet-bot-drafts decision 3].
  5. Texts: if a text is on for the milestone, write a `text_outbox` row after the email (§12).
- **End state:** `email_sends` set to sent (or skipped with a reason). A CA note on the borrower in FUB through `crm-action add_note` ("CA status update sent: Clear to close"). Held items not sent in 7 days are set to `skipped`.
- **Diff vs Today §2:** ADD a new row kind under *Handed to you*: `status_update`.

---

## 6. Weekly partner updates and weekly client updates

### How Updog does it
- **Partner updates.**
  - Trigger: weekly, by default **Thursday 10:00** in the LO's zone [mcp:updog_partner_updates_get `weekday:4, sendAt:"10:00"`].
  - Who: the buyer's agent on a loan, and partners with a lead, pre-approval, loan in process or closing since the last update [ui:/email/partner-updates].
  - Content: greeting, intro, a list of shared clients and where each stands, closing, sign-off, all with defaults the LO can edit. An optional text goes after the email [mcp:updog_partner_updates_get `defaultWords`, `text`].
  - A preview "opens" before the send (`nextOpensAt`), with an email to the LO (`notifyEmail`). Partners can stop them (`stopped`). The last 8 weeks of delivered/opened counts are kept.
- **Client updates.**
  - Trigger: weekly, by default **Friday 10:00** [mcp:updog_client_updates_get].
  - Who: borrowers and co-borrowers on loans from Loan Setup to Docs Signed that were updated in the last 60 days [ui:/email/client-updates].
  - Content: intro, closing, and the **progress tracker** with six borrower steps (on by default) [mcp:updog_client_updates_get `showTracker`]. **Needs** lists what the LO still needs from the borrowers, oldest first, and an item stays until a client update thanks them for it [mcp:updog_client_update_needs_get].
- **End state:** sent, opened, stopped counts per week.

### How Sales OS should do it (new)
- **Trigger:** a pg_cron job `weekly-updates` (CRON_SECRET gate). Thursday 9:00 AM builds partner drafts and Friday 9:00 AM builds client drafts: one hour before Updog's send time, so the LO reviews them first.
- **Partner draft** (one per partner with activity since the last update):
  - Rows come from `loan_parties` (buyer_agent, listing_agent, referral_partner) joined to open `loans`, plus `lead_details` / stage 4–6 leads whose FUB "referred by" matches the partner (INFERRED: FUB relationship or source field. Check during the build).
  - Each row is the first name and last initial, the stage in plain words, and the next date ("Clear to close · closing Fri 12/27").
  - **Only first name + last initial**, never loan amounts or rates (privacy; INFERRED, same caution as Updog).
- **Client draft** (one per loan in loan_setup…docs_signed, updated in the last 60 days):
  - The tracker from `loan_milestones`.
  - **Needs:** pulled from the existing **borrower docs** feature (`borrower_docs` with `status` not received). A doc received since the last update gets a "thanks for sending" line.
  - This is the natural join of Updog's "needs" with [docs/phase-borrower-docs-setup.md].
- **Steps:** the drafts land in Today → Handed to you as one row each: "Weekly partner updates: 6 ready". Review shows all of them, and **Send all** or a per-row skip. Sending goes the same way as §5 step 4. Partners or clients who reply "stop" get `email_campaign_members.status='removed'` for that campaign kind.
- **End state:** `email_sends` rows; a CA note on each recipient in FUB.
- **Diff vs borrower docs:** ADD one read (open docs per loan for client drafts). No change to how docs are tracked.

---

## 7. Journeys

### How Updog does it
- **Trigger** (start kind → value) [mcp:updog_journey_create, updog_journey_save]:

  | Start | Values |
  |---|---|
  | contact-added | (none) |
  | lead-added | (none) |
  | lead-status | New, Credit Pulled, Pre-Approved, Application Complete, Graduated, Credit Repair, Waiting, Expired, Cancelled |
  | loan-milestone | app_intake, application_complete, qualification, credit_order_date, preapproval_date, disclosed, intent_to_proceed, lock_date, sent_to_processing_registered, submit_to_underwriting, appraisal_*, title_*, hoi_*, approved_with_conditions, initial_cd_signed, re_submittal_date, clear_to_close, docs_out, docs_signed, loan_funded, post_closed, broker_check_date, suspended, adverse |
  | relationship-added / relationship-status | Prospect / Connection / Partner |
  | tag | a tag name |
  | manual | (none) |

  (Recruit-stage, vertisure-sent and deal-stage exist but are out of scope.)
- **Conditions:**
  - `filter`: the contact-filter tree, with loan boxes. Only matching people start.
  - `loanCondition`: loan type, purpose, occupancy, property type, rate type, lien, first-time buyer, state; loan amount or LTV at least / under.
  - **A milestone journey starts only for loans that reach the milestone on or after the day it was switched on.** Earlier loans get nothing, and Updog explains this when asked [mcp:updog_journey_open_loans_get]. A separate "start for open loans" action exists [mcp:updog_journey_open_loans_start].
- **Steps:**
  1. Each step is scheduled from its anchor: previous step, start, a fixed date, a milestone, or a birthday. The offset is in hours, days, weeks or months, at a half-hour time; it can repeat [mcp:updog_journey_save].
  2. **Working hours** are Mon–Fri 08:00–18:00. To-dos are placed at **09:00** for **15 minutes** [mcp:updog_journey_working_hours_get].
  3. Step kinds:
     - **todo:** a task with a call or text script and a `with` role (call the listing agent, not the borrower).
     - **email:** `channel` note (a plain personal email) or branded.
     - **text:** from the LO's number.
     - **card:** handwritten.
     - **tag:** adds a tag.
     - **gift:** sends a gift.
  4. `sendMode` is `auto` or `review`. Review items wait on the Tasks page, copy by copy, with a reason when a copy is held [mcp:updog_journey_review_get].
  5. Per-step loan condition (for example "only if purchase") [mcp:updog_journeys_list "Just funded" steps].
  6. **Pause on reply:** a reply by email (from the mailbox) or by text (from DogBot) pauses the run [ui:/journey-builder].
  7. **Crowded days:** when more than **50** steps would come due on one day, Updog holds them and asks the LO to spread them at 10–50 a day or stop [mcp:updog_journey_crowded_days_get].
- **Stop:** a stop trigger (loan milestone or tag), a manual cancel, or the end of the steps [mcp:updog_journey_run_*].
- **End state:** run done, stopped or cancelled. Every step is logged as an activity where one applies.
- **Starter journeys** [mcp:updog_journeys_list; ui:/journey-builder]:
  - *Application started*: one text to the client, auto.
  - *Pre-approval to the agent*: purchase only, one text to the buyer's agent, review.
  - *Just funded*: 28 steps over 5 years. Thank-you text and email day 1, agent thank-yous, closing gift, scam warning day 10, referral ask day 20, one-month check-in, then quarterly alternating text and email to month 60, a home-anniversary card at week 51 and a loan anniversary email at week 52.
  - *Listing agent conquest*: purchase, starts at Disclosed, call to-dos with the listing agent at Disclosed, approved with conditions, CTC, and funded + 1 day.
  - *Refi check-in*: manual, 3 to-dos on day 0, 2 and 7.

### How Sales OS should do it (new; v1 = to-dos and drafts only, per Phase 1)
- **Trigger events** (the only kinds in v1):
  - `loan_milestone`: a new `loan_milestones` row.
  - `lead_stage`: a Bayway stage change in `contact_stage_events`.
  - `partner_stage`: a `partner_stage_events` row.
  - `tag`: a FUB tag seen by the sync.
  - `contact_added`: a new Bayway contact.
  - `manual`: Start journey on the record page or the Refi row (§10).
- **Conditions:**
  - `journeys.is_on`.
  - **v2 only:** the filter tree matches, using one shared SQL function `match_filter(contact_id, filter)` (`proposed-migrations.sql` §L). In v1, journeys filter only on the start kind and value plus `loan_condition` (see `06-build-plan.md`).
  - `loan_condition` matches.
  - The contact is not `do_not_contact`.
  - The **switched-on rule** (copy Updog's): a milestone journey only starts for events with `reached_at >= switched_on_at`. Plus a one-time **Start for open loans** button that shows the count first.
  - No running run of the same journey for the same contact and loan (the unique key).
- **Steps** (edge function `journey-tick`, every 15 minutes, CRON_SECRET):
  1. **Start:** create `journey_runs` + `journey_run_steps` with `due_at` from the anchor rules. Times are moved into working hours (Mon–Fri 8–6 Central; to-dos at 9:00).
  2. **Due to-do step:** create a `work_items` row (`kind='journey_step'`, title = step name, the script in `notes`, `contact_id` = the `with` role's contact if set). It shows in Today (§1). Done in Today → run step `done`.
  3. **Due email step:** create a `bot_drafts` row (`bot='journey'`), so the existing Drafts review and Outlook-open flow does the sending [spec:duet-bot-drafts]. Approve → `done`.
  4. **Due text step:** a `text_outbox` row with `status='waiting'` (§12).
  5. **Due card step:** a `card_orders` draft (§13).
  6. **Tag step:** `crm-action add_tag` with a CA-prefixed tag only.
  7. **Crowded-day guard:** if more than 25 steps come due in one day (lower than Updog's 50, because the LO reviews everything), hold the extra ones and show one Today row: "Journey steps held: 31 due Tuesday. Spread over 3 days?"
- **Pause on reply:** the Replies rule [spec:replies §2] marks the contact replied → every running run with `pause_on_reply` is paused (`paused_reason='reply'`). Texts join this when they're visible (§12).
- **Stop:** the stop trigger seen → `stopped`; the last step done → `done`.
- **v1 starter journeys** (rewritten in our own words, Bayway only):
  - *Just funded*: to-dos and drafts, with the gift steps left out.
  - *Listing agent conquest*.
  - *Refi check-in*.
  - *Pre-approval to the agent*: a review draft.
- **Diff vs cadence:** KEEP the lead cadence as it is (it's already a journey for new leads, in code). A journey never starts for a contact who is on the lead cadence (stages 1–3), so they don't collide.
- **Diff vs Duet:** ADD `bot='journey'` as a draft source. Duet itself is unchanged.

---

## 8. Managed Marketing programs

### How Updog does it
- **Who writes:** "A real person at Updog writes emails to agents and past clients. Choose which emails go out" [mcp:updog_setup_checklist_get]. Editions are approved by Updog; the LO sees what goes out in the next 35 days and can skip an edition [mcp:updog_email_managed_coming_up, updog_email_managed_edition_skip].
- **Programs and suggested audiences** [mcp:updog_email_managed_catalogue]:

  | Program | Suggested audience | Rhythm [ui:/email/managed] |
  |---|---|---|
  | Agent market update | type = Real Estate Agent | Mondays |
  | Borrower market update | funded loans > 0 OR type Client / Past Client / Lead | alternate Wednesdays; skips anyone in process or funded in the last 180 days |
  | Weekend warrior | agents | alternate Fridays |
  | Refinance opportunities | funded loans > 0 | twice a month + rate moves; same 180-day skip |
  | Borrower holidays / Agent holidays | as above | holidays |
  | Birthday | everyone | on the day |
  | Loan anniversary | funded > 0 | first anniversary |
  | First payment | funded > 0 | 11 days before |
  | Google review | funded > 0 | 10, 24, 42 days after funding |
- **Conditions:**
  - Marketing consent is logged for the address [mcp:updog_contact_email_status].
  - Frequency caps of 1 routine email a day and 3 a week per contact [ui:/email FAQ].
  - Allowances: 2,500 enrolled people and 10,000 emails per period. Custom campaigns get 2,500 sends a month. Test sends are capped at 20 a day [mcp:updog_email_status `limits`].
  - **Warm-up:** the daily sending limit rises after each clean day, up to **850 a day** [mcp:updog_email_send_projection].
- **Steps:** turn on a program → review (a forecast and a sample of the content) → active → editions queue → send → weekly report Sunday 6 PM with opens, clicks, unsubscribes, spam reports and bounces [mcp:updog_email_managed_review, updog_email_weekly_report].
- **End state:** a member gets each edition until they unsubscribe or leave the audience.

### How Sales OS should do it
Only the **occasion programs** are kept for v1, because they need no ghostwriter: **birthday, loan anniversary, first payment, Google review, holidays (borrowers and agents).** Market updates and the weekend warrior need fresh writing every week. Those are parked for v2, with a draft from the existing `market_notes` table (daily market notes already exist) for the LO to edit.

- **Trigger:** a daily job `programs-tick` at 7:00 AM Central.
- **Conditions:**
  - The program is `on`.
  - The person is in the audience (filter tree).
  - **`email_consent.status='granted'`** for the address. The default is no consent; see `02` §6.3.
  - The frequency cap counted from `email_sends`: at most 1 a day and 3 a week of routine email.
  - Not in process / not funded in the last 180 days where the program says so.
- **Occasion dates:**
  - Birthday: `contact_extras.birthday`.
  - Loan anniversary: `loans.funded_on` + 1 year (first only, like Updog; INFERRED that yearly is also fine).
  - First payment: `loans.first_payment_on − 11 days`, else funded + about 1 month (INFERRED).
  - Google review: funded + 10 / 24 / 42 days, stopping once a review is marked done.
  - Holidays: a fixed list in `settings`.
- **Steps:** the email is built from the program's template → `email_sends` held → Today *Handed to you* row: "4 program emails ready (2 birthdays, 1 anniversary, 1 review ask)" → Send all. A **Send automatically** setting per program is allowed only after 4 weeks of reviewed sends with no edits (the same idea as the Duet approval-rate view).
- **End state:** sent; unsubscribes set `email_consent.status='withdrawn'`.
- **Gate:** none of this ships until the email sender in `05` (domain authentication, unsubscribe link, physical address) is done.

---

## 9. Broadcasts and sequences

### How Updog does it
- **Trigger:** the LO creates a custom campaign: draft → preview → test → schedule (once or yearly) → publish [mcp:updog_email_campaign_*].
- **Conditions:** the audience is a saved filter, a contact-view selection (segments: all, past clients, active loans, referral partners, leads; presets such as tasks due, last call no answer, all listing agents, **past clients with rate > 7.5%**, closed last month, closed 3–6 months ago, more than 3 referrals) or a list of ids [mcp:updog_email_permission_group]. The bulk permission review shows consent counts before sending [mcp:updog_email_bulk_review].
- **Steps:** send at the warm-up limit. People already waiting go first. Status updates don't count [mcp:updog_email_send_projection]. Broadcast runs can be cancelled [mcp:updog_email_broadcast_cancel].
- **End state:** a report per campaign.

### How Sales OS should do it
- Same trigger and steps as Updog, using `email_campaigns` (kind broadcast or sequence) and `email_sends`. The audience is picked from **saved lists** (Today §7) or a filter tree.
- A **consent review screen** is required before Send: "212 selected · 148 with consent · 64 will be skipped".
- **Sequences** are a campaign with steps (`email_campaign_steps.wait_days`), with members advancing daily.
- **Diff vs Briefings "Set aside":** that spec set aside "Brevo blast emails, OS-owned drips". This workflow **reverses that**, *if* the sender in `05` is approved. Until then it stays set aside. Note: a Brevo connector exists in this workspace, which is one sender option for `05`.

---

## 10. Refi: live pricing and the math

### How Updog does it
- **Trigger:** weekday-morning pricing from four wholesale lenders (on/off per lender). `pricedOn` is the last pricing day, with `stale` when old [mcp:updog_refi_opportunities_list; ui:/refi].
- **Inputs (settings, set once):**
  - `goalCompEighths` = 12, the comp the LO wants in eighths of a point, so 12 = 1.50%.
  - `costPctBp` = 0 and `costFlatCents` = 300000 ($3,000 flat closing cost).
  - `minDropPct` = 0.5 and `maxPaybackMonths` = 48 [mcp:updog_refi_opportunities_list `numbers`].
- **Steps** (INFERRED from the fields; the formula isn't exposed):
  1. For each funded past-client loan (plus outside loans the LO "watches" [ui:/refi]), price a new loan of the same type at the goal comp. That gives the best new rate.
  2. Drop = current rate − new rate.
  3. Monthly savings = P&I(current balance, current rate, remaining term) − P&I(new amount, new rate, new term). The new amount = current balance + costs when financed.
  4. Payback months = costs ÷ monthly savings.
  5. **Green:** drop ≥ 0.5% and payback ≤ 48 months. **Yellow:** close to one limit. **Red:** neither. People are counted "waiting" when their loan is too new (INFERRED: a seasoning rule).
  6. `graph.byEighth` has 17 buckets, which reads as the count of people by rate drop in eighths from 0 to 2.0% (INFERRED).
  7. Rows offer **Compare** (builds a borrower comparison page) and **Start journey**, with a mode of `wait` or auto start [mcp:`journey: {journeyId, mode}`].
- **End state:** "wins" counts funded refis with comp and savings [mcp:`wins`].

### Diff vs the Opportunities picks (opportunity scoring, `opportunity_estimates`, `pmms_weekly`)
Sales OS already estimates rate, balance, equity and LTV per past client and scores picks with `RATE_GAP_HIGH`/`RATE_GAP` from the PMMS weekly average.

| # | Change |
|---|---|
| ADD | **A `refiMath()` pure module:** inputs are the current rate, an estimated balance (`opportunity_estimates.est_balance`), remaining term, a candidate rate, and the costs from `settings.refi_rules`. Outputs are drop, monthly savings, payback months and color. Same thresholds as Updog by default (0.5%, 48 months, $3,000 flat, 0 bp). |
| ADD | **Candidate rate source**, in order: (1) a manual "today's par rate" the LO types each morning on the Opportunities page (one number per loan type; the fastest win); (2) later, a pricing API (Phase 5). PMMS stays as the fallback, marked "estimate". |
| CHANGE | **Scoring:** `RATE_GAP_HIGH` / `RATE_GAP` are replaced by green / yellow from `refiMath()` when a candidate rate exists for the day; otherwise today's rules stay. |
| ADD | **Start journey** on a green row starts *Refi check-in* (§7). **Compare** waits for the comparison page (v2). |
| ADD | **Comp line:** the estimated comp at `goal_comp` (amount × 1.50%) on each green row, using the ARIVE import's comp setting where it differs. |
| KEEP | Equity, PMI, investor, move-up, anniversary and ARM signals, unchanged. |

---

## 11. Birthdays and anniversaries

- **Updog:** lists of birthdays and funding anniversaries for today, this week or last week [mcp:updog_contact_birthdays, updog_loan_anniversaries]; occasions in Your Day [mcp:updog_your_day_get]; the birthday and loan-anniversary programs (§8); card suggestions each week [mcp:updog_card_suggestions_list].
- **Sales OS:**
  - **Trigger:** the daily `v_occasions` view.
  - **Steps:** Today's right-column occasions line (§1); the briefing line (§1); a card suggestion (§13); program emails if they're on (§8).
  - **End state:** an occasion is "handled" when any activity is logged for that contact that day.
- **Diff vs cadence:** the spec says "Home anniversaries aren't tracked (no close-date data in FUB)". **CHANGE:** they are now tracked from `loans.funded_on` (ARIVE import) and `past_client_property.recording_date` (fallback). The Wednesday past-client theme can rank people with an anniversary within 14 days first.

---

## 12. Texting from your own number

### How Updog does it
- **Trigger:** a text is written: by the LO, a journey step, a status update, a partner update or bulk [mcp:updog_text_write, updog_group_text_write].
- **Conditions:**
  - Refused if the contact has no number, replied STOP, or is Do Not Contact.
  - Refused when 50 texts are already waiting.
  - Quiet hours 8 AM–9 PM in the client's zone [ui:/texts].
  - DogBot pacing: 60 a day, 5 seconds apart [mcp:updog_mac_status].
- **Steps:**
  1. The text waits in *Texts waiting*.
  2. The iPhone Shortcut (hands-free) or the Mac DogBot sends it through Messages from the LO's own number. Group texts only work from the iPhone [ui:/texts].
  3. On Android, the LO sends by hand, with reminder emails at 8 AM and 4 PM.
  4. A text not sent in **3 days** is skipped.
  5. DogBot can copy the Messages history back into Updog if macOS grants Full Disk Access [mcp:updog_mac_status `copying`, `copyStopped`]. That is how replies are seen (and how pause-on-reply works for text).
- **End state:** sent, and logged as a text activity (2 points).

### How Sales OS should do it (full design in `05`)
- **Trigger:** a `text_outbox` row (from a journey, a status update, a weekly update, or **Text** in Today / Dialer).
- **Conditions:** `contact_extras.no_text = false`, not `do_not_contact`, a valid E.164 number, inside 8–9 in the contact's zone (Central by default), fewer than 50 waiting.
- **Steps** (v1, no device relay):
  1. The text shows in Today → Handed to you as "Text ready: …".
  2. **Send** opens `sms:` with the body filled in (the [spec:dialer-cadence] Text button already does this on the phone).
  3. **Log text** marks it `sent` and writes the CA note through `crm-action` (the existing "Log text").
  4. Not sent in 3 days → `expired`.
- **v2:** a relay on the LO's Mac or iPhone that sends from `text_outbox` and reads replies back. This is Phase 5's main hard part.
- **Diff vs Replies §4 ("Texts later"):** CHANGE "when a business texting line exists" to "**when a device relay exists**". The reply rule is unchanged. Inbound texts read by the relay write `activities` with `type='text'`, `direction='inbound'`.
- **STOP handling:** any inbound text matching STOP / UNSUBSCRIBE / QUIT / END / CANCEL (case-insensitive, the whole message) sets `contact_extras.no_text = true` and adds a CA note. This needs the v2 relay to see replies. In v1 the LO marks it by hand on the record page.
- **As built (2026-12-21; `src/lib/textOutbox.js`, migration 0106):** these replace the lines above where they differ.
  - Only loan status texts to the borrower are lined up, after an ARIVE import: Disclosed, Approved with conditions, Clear to close and Funded unless Settings says otherwise. Marketing, journey, bulk and typed-in texts are not built.
  - A loan gets one text per milestone, ever. A newer milestone replaces one still waiting.
  - STOP is its own table, `text_stops`, keyed by phone number, instead of `contact_extras.no_text`, so it outlives a contact that is deleted or merged. It also turns off every Text button in the app for that number.
  - Hours are 8 AM to 9 PM in every time zone the number's area code could be in. They can be narrowed, not widened.
  - Marking a text sent comes first and the CA note second, so a failed note can't cause a second text.
  - If the STOP list can't be read, nothing is lined up or shown.

---

## 13. Handwritten cards

- **Updog:**
  - **Trigger:** card suggestions each week (birthdays, anniversaries, closings), a journey card step, or by hand [mcp:updog_card_suggestions_list, updog_cards_order_batch].
  - **Conditions:** a mailing address; a payment method on file; free cards left [mcp:updog_cards_catalogue, updog_card_payment_method_summary].
  - **Steps:** design + font + message (≤ 300 characters) + the sender's return address → batch order → status per card → cancel allowed before it ships [mcp:updog_card_order_cancel, updog_card_batch_status].
  - **End state:** a thank-you-card activity (4 points).
- **Sales OS:**
  - **Trigger:** the same three sources.
  - **Steps:** a `card_orders` draft → Today *Handed to you* "2 cards ready" → Order → Handwrytten API (Phase 5) → status via webhook or poll.
  - **Gate:** every order needs the LO's tap. **No auto-ordering**, because it spends money.
  - **End state:** an `activity_logs` row `thank_you_card` → 4 points.

---

## 14. Lead intake and partner queues

- **Updog:**
  - A lead posting address and API take first and last name, email, phone, source, message and marketing consent [api].
  - `lead.created` starts *lead-added* journeys unless `startsJourneys=false` [mcp:updog_import_submit row schema].
  - Partner queues: **Untracked agents** are agents on loans but not in the tracker [ui:/relationship-tracker/network]. **Needs referral source** lists loans with no referral source [ui:/relationship-tracker/sources; mcp:updog_loans_referral_review, updog_loan_referral_answer]. A **lead–loan match** question asks whether an ARIVE loan belongs to an existing lead [mcp:updog_loans_lead_matches, updog_loan_lead_match_answer].
- **Sales OS:**
  - **Lead intake:** KEEP FUB as the intake (FUB already takes web leads and the lead cadence runs on them). A posting address is **not needed** unless a source can't post to FUB (`01` item 14). No change.
  - **Untracked agents queue:** a weekly job lists `loan_parties` agents with no matching `partner_profiles` row → a Partners saved-list "New from loans (3)". **Add partner** creates a `partner_profiles` row (stage prospect, source `arive`).
  - **Needs referral source:** a funded or open loan with no `loan_parties` referral_partner and no FUB source → Partners list "Who sent these? (2)". Picking a partner writes `loan_parties`.
  - **Lead–loan match:** the ARIVE import's contact match already does this (email → phone → name). ADD an "unmatched loans" list on the Loans page with **Link to contact**.

---

## 15. Ask-your-book chat

- **Updog:** "Ask Updog" conversations with a daily budget (percent used, blocked, reset time) [mcp:updog_ask_tempo_usage, updog_conversations_list]. It can take actions (log a call, add a contact, set a reminder), and each one needs confirming [mcp:updog_setup_checklist_get "Have Ask Updog do a task"]. The answers are rated [mcp:updog_conversation_message_rate].
- **Sales OS:**
  - **Trigger:** a question in a chat panel on Today or the record page.
  - **Steps:**
    1. The model gets read-only tools over Sales OS views: contacts, loans, milestones, activities, partners, refi rows. These are the same views the app uses, with RLS as the user.
    2. Any action it proposes becomes a `crm_actions` request that the LO confirms. This is the same pending-action pattern as Updog, and it's already ours.
  - **Data rule:** borrower names, amounts and dates may go to the AI provider under Bayway's compliance answer of 2026-11-16 [spec:duet-bot-drafts decision 6]. **Credit scores, SSNs and DOBs are never sent** (INFERRED rule; confirm).
  - **End state:** the answer, plus any confirmed actions logged.
- **Diff:** none (new). It sits beside the existing Workbench assistant role.

---

## 16. Lead lifecycle: waiting, credit repair, expiry

- **Updog** [mcp:updog_lead_update_status, updog_lead_revive, updog_leads_list]:
  - **Waiting:** needs a revival date and a reason. On that date the lead comes back to Active (INFERRED from "revival").
  - **Credit Repair:** an optional note and a check-on date; it never expires.
  - **Expired:** time-based (INFERRED: no activity over a window).
  - **Cancelled:** terminal, but can be revived.
- **Sales OS:**
  - KEEP the **5-try stop** to Nurture/Credit Repair [spec:today-queue §5].
  - ADD on the move to Nurture/Credit Repair: an optional **check-on date** and note (`lead_details.credit_repair_check_on`). On that date the person appears in Today *Due today*: "Credit repair check-in (set 60 days ago)".
  - ADD **Waiting** = snooze until a date with a reason (`lead_snoozes` already has `until_date` and `reason`); no new table.
  - **No auto-expire.** Sales OS doesn't expire leads, because the 5-try stop and the quiet limits already cover it.

---

## 17. Skipped: leaderboards, leagues, Power Hours (for the record only)

- **Leaderboards:** boards by points, dials, texts, face-to-face, open houses, social posts, streak, credit pulls, locks, fundings and volume, for yesterday, today, week, month or a custom range [mcp:updog_branch_board].
- **Leagues:** seasons, standings, prizes and chat.
- **Power Hours:** group calling sessions with invites, a live leaderboard, messages and a call log [mcp:updog_power_hour_*].

All of them need other LOs on the same system. Not proposed. If Bayway ever adds LOs, `activity_points` already has what a board needs.

---

## 18. Diff summary by existing spec

| Spec | ADD | CHANGE | KEEP |
|---|---|---|---|
| Today queue | journey to-dos as work items; call blocks as the current batch; points ring; occasions line; "Meeting set" outcome; Handed-to-you kinds `status_update`, weekly updates, program emails, cards, texts | — | group order, batches of 10, 5-try stop, snooze, no AI order |
| ARIVE import | milestone date headers → `loan_milestones`; `status_key`; stage-change events; `loan_parties`; unmatched-loans list | — | CSV, browser parse, no deletes, no write-back |
| Dialer cadence | block default focus by weekday theme; anniversary-first ranking on Wednesday | "home anniversaries aren't tracked" → tracked from loans | lead cadence, themes, texts via `sms:` |
| Replies | — | "texts later when a business line exists" → "when a device relay exists" | reply rule, email path |
| Duet bot drafts | `bot='journey'` draft source | — | Duet only writes to FUB; never sends |
| Briefings | yesterday's points/streak, occasions, journey steps due | Set-aside "OS-owned drips" lifted *only after* `05` approves a sender | 7:30 send, Gmail path for the briefing itself |
| Contact events | meeting set from the outcome sheet | — | one-person reminders |
| Opportunities scoring | `refiMath()`, manual par rate, comp line, Start journey | rate-gap rules → green/yellow when a rate exists | all other signals |

## 19. Open questions

1. **Sender for client email** (status updates, weekly updates, programs): the existing Gmail app-password path, Outlook (open drafts), or a real sending service on a Bayway domain? This blocks §5, §6, §8 and §9 going automatic. Phase 5 covers it.
2. **ARIVE report columns:** can the saved Pipeline Report add the milestone date columns in §4? If not, milestones are approximate (the import date).
3. **Referred-by for partner updates:** which FUB field holds "who referred this lead" for Bayway today?
4. **Holiday calendar** for streaks: are federal holidays enough?
5. **Card budget:** a monthly cap on card orders?
6. **AI data rule:** confirm credit scores, SSN and DOB stay out of the chat (§15).
