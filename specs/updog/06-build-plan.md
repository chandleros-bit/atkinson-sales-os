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

## Release 1: quick wins (decided 2026-12-20)

The LO picked these to ship first (#2 added the same day): the smallest pieces with the most impact for Bayway. They come from inside the milestones below. Each row says where its full spec lives. Release 1 is **about 13–18 build sessions** (INFERRED from the sizes). Everything not listed waits for the milestones in their normal order.

| Order | Piece | Size | Taken from | Notes |
|---|---|---|---|---|
| 1 | **Strip sensitive fields** from `loans.raw` (SSN, DOB, credit, income, assets, account numbers) | S | M1 | Ships on its own first. It's a fix to the existing import plus a one-time cleanup of rows already stored. |
| 2 | **Use the FUB loan fields** for refi, anniversaries and loan agents | S | new (found 2026-12-20) | **No migration.** `contacts.raw` already carries the FUB custom fields (`PEOPLE_FIELDS = 'allFields'`), but `opportunity-nightly` doesn't read them, so all 123 estimates use the PMMS guess and none use an actual rate. Fill gaps **only where `past_client_property` and `loans` have nothing**, in this order: ARIVE → county/paid → FUB. `customInterestRate` → `rate_actual` (296 of 815 past clients have it). `customTotalLoanAmount` → `orig_loan_amount` (426). `customCAClosingDate` → `recording_date` (426), which turns on home and loan anniversaries before ARIVE dates exist. `customSubjectProperty` → `address` (426). `customMortgageType` → `loan_type` (426), so `knownArm` works. `customPurchasePrice` → `sale_price` (300). `customBuyerAgent` and `customSellerAgent` (about 290–300) seed `loan_parties` when #4 ships, matched to partner contacts by name, with unmatched names going to the **New agents** queue. Counts are OBSERVED on 2026-12-20 (field names and counts only). **First step:** inspect the value formats (`6.5` vs `6.5%`, date style, address in one field or several) and write a parser with tests. Record each value's source as `fub` in `inputs`. |
| 3 | **ARIVE milestone dates** → `loan_milestones`, `status_key`, `status_entered_at` | M | M1 | Needs the date columns in the LO's saved ARIVE report (agreed). Pipeline KPI tiles, dots and lock badge stay in M1, not Release 1. |
| 4 | **Loan parties** from the CSV agent and co-borrower columns | S | M1 | Same import change as #3, so ship them together. |
| 5 | **Weekly client updates with documents still needed** | S | pulled forward from M6 | **No migration.** A Friday job writes one draft per open loan into the existing `bot_drafts` table (`bot = 'weekly_client'`, `draft_type = 'email'`), listing what's still open in `borrower_docs`. You approve it in Drafts, it opens in Outlook, and a CA note is logged through `crm-action`, as today (OBSERVED `0072_bot_drafts.sql`, `0021_borrower_docs.sql`). M6 later moves it onto `message_templates`. Skip loans with nothing outstanding. |
| 6 | **Who sent these?** and **New agents from your loans** queues | S + S | M4 | Need #4 (and #2 seeds it). Who sent these? saves the referrer as `loan_parties` role `referral_partner`. Partner starred and needs-attention views stay in M4. |
| 7 | **Home shell** | S | M0 | As written in M0. |
| 8 | **Log activity, points, daily ring, streak** | S each | M2 | One migration (`activity_logs`, `activity_points`, `streak_state`). The ring and streak show on Home. The `goals` tables, goal rings and the Effort tab stay in M2. |
| 9 | **Meeting set** call outcome | S | M2 | Adds one outcome to the existing four. Counts toward points. |
| 10 | **Credit repair check-on date** and the Waiting list | S | M4 | Builds on the existing 5-try move to Nurture / Credit Repair. Needs `lead_details` from M4's migration, and only that table. |

**Settings flags:** `updog_r1_privacy` (#1), `updog_r1_fub_fields` (#2), `updog_m1` (#3–4), `updog_r1_client_updates` (#5), `updog_m4_queues` (#6, #10), `updog_m0` (#7), `updog_m2_points` (#8–9). Each can be turned off on its own.

**Next after Release 1** (medium, high impact): loan status updates at milestones (M6, needs #3), refi math (M5, no migration, now on real rates from #2), weekly partner updates (M6). Then the rest of M2–M4, then M6 and M7.

**Done when Release 1 is out:**
- No new import stores SSN, DOB or credit fields, and the old rows are cleaned.
- Refi estimates use the actual FUB rate wherever FUB has one, and anniversaries show from FUB closing dates.
- Pipeline loans carry milestone dates and agents.
- Every Friday there is one client update draft per open loan with documents outstanding.
- Referrers are captured for new loans.
- The app opens to Home with the ring and streak.
- Credit repair leads resurface on their check-on date.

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
  - Reports › **Effort** tab. (Built 2026-12-21 with goals and the briefing's points line; migration 0105 holds only `goals`, and points are still scored live, with no ledger or `streak_state`.)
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
- **Migration:** `message_templates`, `email_sends`, `text_outbox`, `card_orders`. (Built 2026-12-21: `text_outbox` and `text_stops` in migration 0106, for loan status texts only.)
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
> **Changed 2026-12-21: journeys run in FollowUpBoss, not here.** The LO's CA plans already exist there (OBSERVED, FUB action plans list). Sales OS only supplies the trigger FUB can't see: after an ARIVE import, borrowers funded in the last 14 days get the tag `CA Just Closed` (`src/lib/fundedTagData.js`, `crm-action` `add_tag`, tags limited to `_shared/plan-tags.ts`). A FUB automation on that tag starts the plan. Off switch: `settings.updog_m7_funded_tag = false`. The list below is kept for reference and isn't planned.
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
- **Release 1 = quick wins first.** Ten small pieces pulled from M0, M1, M2 and M4, plus client weekly updates pulled forward from M6 and the new FUB loan-fields step (see "Release 1" above). The milestones keep the rest.
