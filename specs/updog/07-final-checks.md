# 07: Final checks

Done 2026-12-19, at the end of the Updog study. Covers:
1. a recheck of the MVP features against live Updog;
2. MPG and sync safety;
3. open questions and the LO's answers;
4. what couldn't be reached;
5. the privacy scan.

## 1. MVP recheck in live Updog (read-only)

Re-read through the MCP toolbox (`mode=call`, which refuses writes). Nothing was created, changed, sent or enrolled.

| MVP feature | Recheck source | Result | Spec impact |
|---|---|---|---|
| Points and daily ring | `updog_activity_progress` | OBSERVED: four buckets (Conversation; In person; Social; Fitness, capped at 16 a day). Daily goal 100. A separate planner-points figure. | Matches `03` §2 and `06` M2. No change. |
| Streaks | `updog_streak_current` | OBSERVED: current and best streak, a goal status ("Paused"). Freezes: 15 banked at most, the next one earned in 10 days, used automatically, with a repair option. | Freezes stay **v2** (matrix row). No change. |
| Goals | `updog_goals_list` | OBSERVED: an empty list (account has no goals) | Shape still INFERRED from Phase 2. No change. |
| Refi math | `updog_refi_opportunities_list` | OBSERVED defaults: comp 12 eighths (1.5%), $3,000 flat cost, 0.5% minimum drop, 48-month maximum payback. Pricing goes stale after a day. Green/yellow/red counts. | Matches `06` M5 defaults. Updog also prices against a list of wholesale lenders (names not copied), which supports keeping live pricing in **v2**. |
| Journeys (starters) | `updog_journeys_list` | OBSERVED: 5 starters, all **off**. Application started (milestone `app_intake`, 1 automatic text). Pre-approval to the agent (`preapproval_date`, purchase only, text **held for review**). Just funded (`loan_funded`, 28 steps, including gift steps and texts or emails every 3 months up to month 60). Listing agent conquest (`disclosed`, 4 call to-dos tied to milestones). Refi check-in (manual, 3 steps). | Confirms that steps anchor on a start or a later milestone, and the auto-vs-review send mode. **Change:** Updog's starters ship with *pause on reply* **off**. Sales OS keeps it **on** by default (safer). Gift steps stay out (RESPA). |
| Cards | `updog_card_suggestions_list` | OBSERVED: no suggestions (empty account) | No change. |
| Call blocks, status updates, weekly updates, texts, occasions | Phase 2–4 reads (`updog_call_queue_get`, `updog_loan_updates_get`, `updog_partner_updates_get`, `updog_client_updates_get`, `updog_mac_status`, `updog_contact_birthdays`) | Not re-run. These were read earlier today, and the account is empty, so a re-read would show nothing new. | None |

## 2. MPG and sync safety (checked against `proposed-migrations.sql`)

| Check | Result |
|---|---|
| New tables collide with existing names | **None.** All 23 new tables and `v_occasions` were checked against the live schema summary from Step 0. |
| Existing tables altered | `loans` gets nullable columns only. `partner_profiles` gets `is_starred`, defaulting to false. `contact_events` gets a nullable `loan_id`. `activity_logs` (a new table) gets a foreign key. **No change to `contacts`, `activities` or `tasks`**, the tables the FUB and Zoho syncs upsert. |
| Triggers, functions, deletes or updates on existing data | **None.** The only `drop` statements are `drop constraint if exists` on the new `activity_logs` and `drop policy if exists` before re-creating owner policies on new tables. |
| `business_id` | 9 tables carry it, defaulting to `'bay'`. 4 of those are Bayway-only by check (`lead_details`, `journeys`, `email_campaigns`, `text_outbox`), and `v_occasions` filters to `bay`. The rest are child tables keyed to a parent that has it (`journey_steps` → `journeys`, etc.) or to `contact_id`. The All / MPG / Bayway filter keeps working, because MPG views never read these tables. |
| RLS | All 23 tables get `public.is_owner()` for all operations, the same as `bot_drafts`. The assistant gets nothing until decided (`06`, open decisions). |
| Writes to FUB, Zoho or ARIVE | **None** in the SQL. In the specs, FUB writes go only through `crm-action` with CA notes and tags. Nothing writes to Zoho or ARIVE. |
| Spec consistency fix made today | `03-workflows.md` §7 now marks the `match_filter` journey filter as **v2**, to match the build plan (v1 filters on start value + loan condition only). |

**Verdict:** the proposed schema doesn't touch MPG data, the business filter, or the tables the syncs write. The remaining risk is behavioral: two systems messaging the same person. It's covered by the rollout rule in `06` (turn Updog's automations off first).

## 3. Open questions: answers from the LO (2026-12-19)

| # | Question | Answer | Effect on the specs |
|---|---|---|---|
| 1 | Milestone date columns in the saved ARIVE report | **Yes, the LO will add them** | M1 imports the dates as planned |
| 2 | Where "referred by" lives in FUB | **Not tracked anywhere** | No FUB mapping. The **Who sent these?** queue (M4) asks the LO to pick the referrer for each new loan and stores it in `loan_parties` (role `referral_partner`). That is the only source. |
| 3 | Holidays that don't break a streak | **Federal bank holidays** | `streak.test.js` covers the 11 Federal Reserve holidays. The list is kept in `settings.holidays` and seeded yearly. |
| 4 | Cards per month | **Under 10** | Cards stay manual for good. The **card API row is now skip**. |
| 5 | Assistant access to the new items | **Owner only for now** | All new tables stay `is_owner()` only. No Workbench changes. |
| 6 | MPG calls toward daily points | **Bayway only** | As written. The ring and streak hide on MPG pages. |
| 7 | Devices | **iPhone, no Mac** | v2 texting = the iPhone Shortcuts relay. The **Mac relay row is now skip**. |
| 8 | Updog during the build | **Cancel Updog; nothing on** | No overlap risk. The rollout rule stays as a guard only. Updog data isn't migrated (nothing in it). |
| 9 | ⚖ Texas SB 140 exemption | **Unknown; the LO will ask compliance** | Still blocking. Marketing texts stay drafts the LO sends by hand. Loan-status texts are unaffected. |
| 10 | ⚖ Marketing email rules | **Unknown; the LO will ask compliance** | Still blocking. Marketing email stays off. Status and weekly updates go as Outlook drafts. |
| 11 | ⚖ GLBA vendor review | **Unknown; the LO will ask compliance** | No new vendor sees borrower data in the MVP. Each v2 vendor waits for the answer. |
| 12 | ⚖ RESPA | **Cards to agents are fine; no gifts** | Matches the specs. Gift steps stay out. |
| 13 | Client names in pushed calendar titles | **First name + last initial** | **New M3 task:** `gcal-push` shortens names in titles for all pushed events, existing ones included (e.g. "Call · Jordan R."). |
| 14 | AI data rule for the ask-your-book chat | **Covered by the earlier answer** | The chat stays v2 and is no longer blocked. The SSN, DOB and credit denylist still applies. |
| 15 | Bayway IT: Graph or a sending subdomain | **Unknown; the LO will ask IT** | The MVP uses Outlook drafts. The v2 sender waits. |
| 16 | ARIVE Direct API docs and Zapier trigger | **The LO will contact ARIVE** | The ARIVE v2 rows wait for the answer |
| 17 | Vendor prices | **Skipped for now** | Check them only when the v2 feature that needs them starts |

**Still open (4):** #9 Texas SB 140, #10 email rules, #11 vendor review (all compliance); #15 Bayway IT; plus the ARIVE reply (#16). None of them blocks M1–M7.

## 4. Unreachable or not verified

| Item | Why | What the specs did instead |
|---|---|---|
| Updog Home page | Redirected to setup while loading | Used the Phase 1 nav notes and the My Day MCP shapes |
| Populated screens (real rows, charts, journeys running) | The Updog account is nearly empty | Layouts with data are INFERRED from MCP response shapes |
| Tours over Tasks, Journeys, Goals and Cards | Closing them changes a setting | Screenshots taken with the tour showing. Noted in `04-screens/README.md` |
| RETR sync stats | `updog_retr_contact_sync_stats` is classed as a write and was refused | RETR skipped anyway |
| DogBot internals | Not downloaded (needs permission; a vendor binary) | The mechanism is INFERRED from help guides (`05` §7) |
| iPhone hands-free Shortcut | Not installed (it would send texts) | INFERRED from help guides |
| Updog's Zapier app | Invite-only | Capabilities taken from the help guide |
| ARIVE Direct API | No public docs | Open question 16 |
| PhoneBurner and Handwrytten APIs | No account. Not tested | Skipped or kept manual in the MVP |
| Email warm-up and allowance behavior over time | No sends allowed | Numbers OBSERVED from `email_status` / `email_send_projection`. Behavior INFERRED |
| Every write flow (confirm dialogs, what gets enrolled) | Read-only rule | Described from tool schemas and help guides. Marked INFERRED |
| Vendor and legal facts | Web sources, not primary | Cited in `05`, marked ⚖ or "confirm" |

## 5. Privacy scan

Every file in `specs/updog/` (markdown, SQL, CSV) was scanned for email addresses, phone numbers, the owner's name, the Supabase project ref, and the client and partner names seen during the study. Result: **no client or partner data in any file.** The only match is the app's own project name in `00-sales-os-baseline.md`, which is the product name (it's also the repo name), not personal data. The Supabase project ref doesn't appear anywhere. The 9 screenshots in `04-screens/img/` were checked by eye in Phase 4 and are blurred past reading.
