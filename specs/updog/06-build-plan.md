# 06: Build plan

This plan builds the MVP rows of `feature-matrix.csv` (28 features) in seven milestones, each one shippable on its own, followed by the v2 list.

**Rules for every milestone:**
- Specs only until each milestone's own design spec is written and approved, in the usual `docs/superpowers/specs/` format.
- Migrations are split out of `proposed-migrations.sql` into numbered files at build time, taking the next free numbers (0094+ today).
- Nothing touches MPG, FollowUpBoss stages or Zoho (`05` §10).

## Before any of it

| Gate | Why | Who |
|---|---|---|
| The 2026-12-10 specs 1–4 are shipped: navigation, pipeline quiet limits, record page, Today queue | Almost every Updog feature lands in Today, the record page or the new nav | Build |
| Replies spec (5 of 6) shipped before Journeys | Pause on reply uses its rule | Build |
| Compliance answers on Texas SB 140, email templates and sender, GLBA vendors, RESPA (`05` §11) | Needed before any **automatic** outbound message. Milestones 1–6 work without them, because they only make drafts and links | the LO → Bayway compliance |
| Bayway IT answer on Graph or a sending subdomain | Decides the v2 sender | the LO → Bayway IT |
| ARIVE reply on Direct API docs and the Zapier trigger | Decides the v2 ARIVE sync | the LO → ARIVE |

The LO's answers to the open questions (2026-12-19) are in `07-final-checks.md` §3 and are built into the milestones below.

## Milestones

### M0. Home shell (size S, no migration)
- **Code:** `src/pages/Home.jsx`; `/` renders Home; Today moves to `/today`; `/?list=` redirects to `/today?list=`; Sidebar, saved-list links and route tests updated (`04-screens/00-home.md`, Routes and navigation).
- **Shows now:** header, **Open Today · N left**, Goals from today's per-business targets, and the digest's **Up next** and **Open tasks**. Every other card is hidden until its milestone flag is on.
- **Done when:** the app opens to Home; every old `/?list=` link lands on the same Today list; Today looks unchanged.
- **Tests:** `Home.render.test.jsx`, plus updated `App.routes`, `Layout.nav` and `Sidebar` tests.

### M1. Loan data foundation (size M)
- **Migration:**
  - `loans` nullable columns (status_key and dates).
  - `loan_milestones`, `loan_parties`.
- **Code:**
  - `ariveImport.js`: optional milestone date headers → `loan_milestones`.
  - Stage-change detection → `status_key` + `status_entered_at`.
  - `loan_parties` from the agent and co-borrower columns.
  - **`raw` denylist** (SSN, DOB, credit, income, assets, account numbers).
  - Pipeline KPI tiles, milestone dots, lock badge.
- **Depends on:** the LO adding the date columns to the saved ARIVE report (agreed, `07` §3 #1).
- **Done when:**
  - Re-importing the same file creates no duplicates.
  - A stage change creates one milestone row.
  - The tiles match ARIVE's own dashboard.
- **Tests:** `ariveImport.test.js` (headers, idempotency, denylist), `loans.test.js` (KPIs).

### M2. Effort loop: points, streak, goals (size M)
- **Migration:** `activity_logs`, `activity_points`, `streak_state`, `goals`, `goal_checkins`, plus the `settings.points_rules` row.
- **Code:**
  - `pointsFor()` pure module.
  - `points-rollup` cron, 11:55 PM Central.
  - **Log activity** sheet.
  - Home **Daily progress** ring, **Streak** card and effort bars (`00-home.md`). Today does not get the ring.
  - **Meeting set** outcome (opens the contact-events sheet).
  - Goals as rings on Reports › Month.
  - Reports › **Effort** tab.
  - Briefing lines (yesterday's points and streak).
- **Done when:**
  - A logged call scores once even after a re-sync.
  - Deleting a source row voids its points.
  - Weekends don't break a streak.
- **Bayway only:** MPG activity doesn't score, and the ring hides on MPG pages (`07` §3 #6).
- **Holidays:** federal bank holidays don't break a streak, from `settings.holidays` (`07` §3 #3).
- **Tests:** `points.test.js` (every kind and outcome, fitness cap 16, MPG excluded), `streak.test.js` (business days, the 11 Federal Reserve holidays), `goals.test.js`.

### M3. Call blocks and occasions (size M)
- **Migration:**
  - `contact_extras` (birthday, spouse, mailing address, no_text).
  - `call_blocks`, `call_block_items`, the FK from `activity_logs`.
  - `contact_events.loan_id`.
  - `v_occasions`.
- **Code:**
  - Calendar **+ Call block** sheet with the fill rule (`03` §3).
  - Today block mode.
  - `gcal-push` handles blocks, and **shortens every pushed title to first name + last initial** (`07` §3 #13).
  - Birthdays and Anniversaries in the Home digest and in the briefing.
  - Birthday, spouse and address on the record page.
- **Done when:**
  - A block fills from the existing list builders, skips snoozed people, and hands leftovers back at its end time.
  - Year wrap and Feb 29 are handled in `v_occasions`.
- **Tests:** `callBlocks.test.js` (fill, exclusions, end), `occasions.test.js` (wrap, leap day).

### M4. Partners and leads add-ons (size S)
- **Migration:** `partner_profiles.is_starred`, `lead_details`.
- **Code:**
  - Partner views: starred, needs attention, rising.
  - **New from loans** and **Who sent these?** queues, both from `loan_parties`. FUB has no referrer field, so **Who sent these?** is the only source: the LO picks the referrer and it's saved as `loan_parties` role `referral_partner` (`07` §3 #2).
  - Credit repair check-on date and the Waiting list.
- **Tests:** `partnerViews.test.js`, `leadParking.test.js`.

### M5. Refi math (size M, no migration)
- **Code:**
  - `refiMath()` pure module.
  - `settings.refi_rules` with Updog's defaults: comp 1.5%, $3,000 flat, 0.5% minimum drop, 48 months.
  - Par rate strip and comp switcher on the Opportunities page.
  - Green and yellow replace the rate-gap rules when a par rate is set.
  - **Start refi check-in** comes in M7. Until then it's a call to-do.
- **Tests:** `refiMath.test.js` (payback, savings, colors, edge cases such as a negative drop or a missing balance).

### M6. Updates, texts and cards as drafts (size M)
- **Migration:** `message_templates`, `email_sends`, `text_outbox`, `card_orders`.
- **Code:**
  - Status update builder on new milestones, held for review. Default recipient matrix. Drop after 7 days.
  - `weekly-updates` cron: Thursday partner drafts and Friday client drafts. Client drafts use `borrower_docs`.
  - Today *Handed to you* rows for updates, texts and cards.
  - **Sending = open Outlook drafts**, the same pattern as Drafts.
  - Text outbox with `sms:` send and Log text.
  - Manual STOP list.
  - Manual card order and log. This stays permanent at under 10 cards a month (`07` §3 #4).
  - More › Outreach page with the Status updates, Weekly updates and Sender tabs.
- **Done when:** nothing leaves Sales OS without a tap, and every send writes a CA note through `crm-action`.
- **Tests:** `statusUpdates.test.js` (matrix, hold, drop), `weeklyUpdates.test.js` (partner rows show first name and last initial only), `textOutbox.test.js` (quiet hours, STOP, 50 waiting, 3-day expiry).

### M7. Journeys v1 (size L)
- **Migration:** `journeys`, `journey_steps`, `journey_runs`, `journey_run_steps`.
- **Code:**
  - `journey-tick` cron every 15 minutes.
  - Starts on: loan milestone, lead stage, partner stage, tag, added, or manual.
  - **v1 filtering = start value + `loan_condition` chips only.** The filter tree (`match_filter`) is v2.
  - The switched-on rule, plus **Start for open loans** with a count shown first.
  - Working hours.
  - Step kinds: call or text **to-do**, email **draft** (through `bot_drafts`, `bot='journey'`), card draft, CA tag.
  - Pause on reply (Replies rule).
  - Crowded-day guard at 25.
  - Four starters, created **off**: Just funded without gifts, Listing agent conquest, Refi check-in, Pre-approval to the agent.
  - Builder page (desktop), People tab, and the record page Journeys section.
  - Never starts for anyone on the lead cadence (stages 1–3).
- **Tests:** `journeyTiming.test.js` (anchors, working hours, repeat), `journeyStart.test.js` (switched-on rule, unique run), `journeyPause.test.js`.

## Sequence and size

```
M0 ──► M1 ──► M2 ──► M3 ──► M6 ──► M7
  └──► M4      └──► M5 (any time after M1)
```

Effort: **S** ≈ 1–2 sessions, **M** ≈ 3–5, **L** ≈ 6–10. The MVP totals roughly 30–40 build sessions (INFERRED).

## v2 (after MVP, in rough value order)
1. **Email sender:** Graph or Postmark on an approved domain, then automatic status updates after 4 clean weeks.
2. **Consent log** + **occasion programs** (birthday, anniversary, first payment, review ask, holidays).
3. **iPhone Shortcuts text relay** (after the one-week test), then automatic transactional texts only. There is no Mac, so the Mac relay is dropped.
4. **People filter builder** + `match_filter` + journey filters + bulk actions.
5. **ARIVE Zapier bridge**, then the direct read-only API.
6. **Funnel report**, then **Ask-your-book chat**.
7. **Broadcasts and sequences**, then market update programs.
8. Refi live pricing, outside loans, comparison page, relationship score, streak freezes.

## Rollout and rollback
- Each milestone has a `settings` flag (`updog_m1` … `updog_m7`). The UI hides features that are off, and the crons exit early when the flag is off.
- Migrations only add things (new tables, nullable columns). Rollback means turning the flag off. Nothing has to be dropped to undo a milestone.
- Updog is being cancelled with nothing switched on, so there's no overlap. If it ever comes back, turn off its status updates, journeys and programs before M6 and M7 go live.

## Decisions made (2026-12-19)
- **The assistant role:** owner only for now. The new tables keep `is_owner()` RLS, and Workbench doesn't change.
- **Points for MPG work:** Bayway only.

## Decisions made (2026-12-20)
- **Home is the first page.** Sales OS opens to a new Home (`/`) laid out like Updog's Home. Today stays as it is at `/today` (`04-screens/00-home.md`). M0 ships the Home shell first.
