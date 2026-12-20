# 02: Updog data model → Sales OS

Phase 2 of the Updog study. For each Updog object: its fields, types, required fields, defaults, dropdown values, relationships, delete behavior, whether it comes from ARIVE or is native, and where it lands in Sales OS. The SQL is in `proposed-migrations.sql`, which is **not applied**. The full MCP tool list is in `02a-updog-mcp-tools.md`.

**Evidence tags.** OBSERVED means I saw it, and the source follows in brackets: `[mcp:tool_name]` for an Updog MCP tool's schema or response, `[ui:/path]` for an Updog screen seen in Phase 1, `[api]` for the public REST docs. INFERRED means I'm reasoning from what I saw, not reading it.

**Data rule.** The Bayway Updog account is empty, so every read returned zero rows. Field names, enums and shapes below come from schemas and empty responses. All sample values are made up.

**Scope.** Bayway only (`business_id = 'bay'`). Nothing here changes an MPG table, the All/MPG/Bayway switch, or the FUB and Zoho syncs (see §8).

---

## 1. Findings that shape the design

1. **Updog's contact model uses Salesforce person-account field names.** The names look like `PersonMobilePhone`, `Work_Phone__pc`, `RETR_Agent_Buyer_Count_12Mo__c` [mcp:updog_contact_update]. It is likely Salesforce-backed, or migrated from Salesforce (INFERRED). For us this only affects naming. We map to plain snake_case.
2. **Leads and loans are separate objects.** A *lead* is a tracker row for a contact. It has its own statuses and its own loan details [mcp:updog_lead_create], and it can be linked to an ARIVE loan or create one [mcp:updog_lead_link_loan, updog_lead_arive_create_or_retry]. A *loan* is the ARIVE file with 17 statuses [mcp:updog_contact_filter_create]. Sales OS has neither split: a Bayway lead is a FUB person with stage tags, and `loans` is a CSV import. **Proposal:** keep FUB as the lead system of record, add a small `lead_details` table for the loan scenario, and enrich `loans`.
3. **ARIVE owns loan data, and Updog writes back very little.** The writes are status moves, agent and co-borrower links, and a few fields [mcp:updog_pipeline_loan_status_move, updog_loan_fields_update, updog_loan_buyer_agent_set]. It matches people to loans by email and holds ARIVE API keys [mcp:updog_arive_connection_status] [ui:/settings/integrations]. Sales OS should **read** ARIVE and write back nothing in v1.
4. **Points are computed by Updog, not entered by the user.** "occurrence time and awarded points remain service-controlled" [mcp:updog_activity_correct]. Deleting an activity removes its scoring effects [mcp:updog_activity_delete]. **Proposal:** use a points ledger that is derived from activities and can be rebuilt.
5. **Every write is a pending action that the user confirms** [mcp:updog_get_capabilities]. That matches our `crm_actions` + `crm-action` edge function pattern, so we keep it.
6. **DogBot is a downloadable Mac app.** It is served from a Supabase storage bucket [mcp:updog_mac_status, `downloadUrl`]. It sends **60 texts a day, 5 seconds apart** by default [mcp:updog_mac_status: `dailyLimit 60`, `pacingSeconds 5`]. Phase 5 covers it in depth.

---

## 2. Contact

**Updog shape** [mcp:updog_contact_create, updog_contact_update, updog_import_submit row schema]

| Field (Updog) | Our name | Type | Req | Notes |
|---|---|---|---|---|
| FirstName / LastName | first_name / last_name | text | one of them | Update refuses blank names [mcp:updog_contact_update] |
| PersonEmail | email | text | email **or** a phone | "A phone number or account.PersonEmail is required" |
| PersonMobilePhone (Phone is the older alias) | phone_mobile | text | ↑ | |
| Work_Phone__pc / PersonHomePhone | phone_work / phone_home | text | no | |
| PersonMailingStreet/Unit/City/StateCode/PostalCode | mail_* | text | no | State is a 2-letter code |
| Date_of_Birth__pc | birthday | text → date | no | Import accepts MM/DD with no year [mcp:import row schema] |
| Referred_By__pc | referred_by_contact_id | uuid → contact | no | Must be a contact id, never a name |
| Referral_Source__pc | referral_source | enum | no | sphere_of_influence, friend_family, facebook, instagram, youtube, tiktok, linkedin, social_media, online_marketing, offline_marketing, event_or_class, purchased_lead |
| Team_Leader__pc, Brokerage__pc, Family_Name__pc | team_leader, brokerage, family_name | text | no | Brokerage feeds the brokerage rollup [mcp:updog_relationships_brokerages] |
| Facebook/LinkedIn/Instagram/Tik_Tok_URL__pc, Websites__pc[] | social_urls jsonb | text | no | |
| RETR_Agent_* (company, profile URL, buyer/seller count + volume over 12 mo) | partner_profiles.* | int/num | no | RETR production stats |
| topics[] | contact types + tags | text[] | no | Updog's own types: **Client, Referral Partner, Real Estate Agent, VIP, Friends/Family, Industry Professional, Organization, Past Client, Lead, Recruit**. An update replaces the whole list. |
| doNotContact | do_not_contact | bool | no | Blocks texting [mcp:updog_text_write] |
| marketingConsent | consent row | bool | no | **Defaults to true** on create when there is an email [mcp:updog_contact_create]. ⚠ See §6.3. |
| custom fields | custom jsonb | text/number/date/yes-no/dropdown | no | Lists: contact and loan [mcp:updog_custom_field_create]. 50 of each [ui:/settings/custom-fields] |

**Relationships:** loans by role (borrower, co_borrower, buyer_agent, listing_agent, referral_partner, title_agent, transaction_coordinator) [mcp:updog_contact_filter_create]; notes, activities, journey runs, texts, upcoming events, merge history (last 20 merges) [mcp:contact_* tools].
**Delete:** permanent. Bulk delete has "no undo" [mcp:updog_contacts_bulk_delete]. Merge keeps a parent record and records where each surviving field value came from [mcp:updog_contacts_merge, updog_contact_merge_history].
**Origin:** native, plus people ARIVE adds from loans (INFERRED from the ARIVE email matching).

**Sales OS home:** `contacts`, which FUB syncs (`source_crm='fub'`, `raw`). FUB already holds name, email, phone, address, tags, source and birthday in `raw` (INFERRED: FUB has a birthday field. Confirm it's populated). **Proposal:** add **`contact_extras`**, keyed by `contact_id`, for fields FUB doesn't hold cleanly: referral_source enum, referred_by, do_not_contact, birthday override, home-purchase anniversary, social URLs. Writes go to Sales OS only. A field also gets pushed to FUB through `crm-action` only when the user edits it there, and only for fields FUB already has. Contact types map to FUB tags plus the existing `partner_profiles` and saved lists. No new type column.

## 3. Lead

**Updog shape** [mcp:updog_leads_list, updog_lead_create, updog_lead_update_status, updog_lead_get]

- **status** enum: `New, Credit Pulled, Pre-Approved, Graduated, Credit Repair, Waiting, Expired, Cancelled` [mcp:updog_leads_list]. Graduated means the lead turned into a loan in process (INFERRED). The tracker tabs are Active, Expired, Snoozed (= Waiting), Credit Repair, All, Cancelled [ui:/lead-tracker].
- Moves the user makes: **Waiting** (needs a revival date and a reason of up to 2,000 characters), **Credit Repair** (optional note of up to 500 characters and a `creditRepairCheckOn` date; "does not expire"), **Cancelled** [mcp:updog_lead_update_status]. Revive [mcp:updog_lead_revive].
- Dates: `receivedOn` is the LO's own date if set, otherwise the earlier of the arrival date and `appliedOn`. `creditReportOn` comes from ARIVE or a manual entry [mcp:updog_leads_list description, updog_lead_received_date_set, updog_lead_credit_report_date_set].
- **Loan details** (when no ARIVE loan is linked): loanPurpose `Purchase|Refinance`; loanType `Conventional, VA, FHA, USDARuralDevelopment, NonQM, HELOC, HELOAN`; loanAmount (0–100M); currentRate (0–100); propertyValue; occupancy `PrimaryResidence, SecondHome, Investment`; propertyState (2 letters); propertyZip (5 or 9 digits); firstTimeBuyer bool [mcp:updog_lead_create `details`]. Creating the lead in ARIVE as well adds email, leadSource and dateOfBirth [mcp:updog_lead_create `arive`].
- **Lead score**: a history (past month or all time) plus a page of "impacts", the events that moved the score [mcp:updog_lead_score_history, updog_lead_impacts]. The formula isn't exposed (INFERRED: activity- and milestone-driven).
- Linking: link or unlink a loan, ARIVE convert, duplicates [mcp:lead_* tools]. Leads arrive by API post with first_name, last_name, name, email, phone, source, message, marketing_consent [api].
- **Delete:** no lead delete tool exists. The terminal state is Cancelled (OBSERVED by absence in the tool list).

**Sales OS home:** the Bayway stage tags on FUB persons. Waiting maps to `lead_snoozes`. Credit Repair maps to the parked **Nurture/Credit Repair** stage. Temperature lives in `lead_ratings`. **Proposal:** add **`lead_details`**, keyed by `contact_id`: purpose, loan type, amount, current rate, value, occupancy, state, zip, first-time buyer, received_on, credit_pulled_on, credit_repair_note, credit_repair_check_on. Lead score: reuse `contacts.score` and add a `score_events` ledger only if we need the "why it moved" list (v2).

## 4. Loan

**Updog shape** [mcp:updog_pipeline_list, updog_pipeline_loan_get, updog_contact_filter_create, updog_contact_loan_add, updog_lead_create]

- **Status** enum (17): `app_intake, qualification, pre_approved, loan_setup, disclosed, submitted_to_uw, approved_with_conditions, re_submittal, clear_to_close, docs_out, docs_signed, loan_funded, loan_finalized, broker_check_received, adverse, suspended, archived` [mcp:updog_contact_filter_create].
- **Tabs:** early-stage is App Intake → Pre-Approved; in-process is Loan Setup → Docs Signed; then closed [mcp:updog_pipeline_list]. KPIs: inProcessCount/Volume, closingThisMonthCount/Volume, lockedCount, floatingCount [mcp:updog_pipeline_list response].
- **Milestones** (more detailed than status, and they drive journeys and status emails): application received, disclosed, submitted to underwriting, appraisal ordered, title ordered, title received, HOI ordered, HOI received, approved with conditions, appraisal scheduled, appraisal inspected, appraisal received, appraisal waived, CD signed, re-submittal, clear to close, docs out, funded [mcp:updog_loan_updates_get matrix keys]. The journey triggers add qualified, credit pulled, preapproved, intent to proceed, locked, loan setup, post-closed, broker check received, suspended, adverse [ui:/journey-builder].
- **Fields** (from the filter vocabulary): purpose, type, occupancy, property_type, lien, state, city, county, zip, amortization (fixed/adjustable), locked (bool), first_time_buyer, rate, amount, ltv, credit_score, days_in_status, funded date, app_date, preapproved_date, locked_date, cd_signed_date, ctc_date, est_closing, lock_expiration, credit_expiration, first_payment, lender, lead_source [mcp:updog_contact_filter_create].
- **Payment** breakdown from ARIVE: P&I, property tax, HOI, MI, flood, HOA, other, total (dollars per month) [mcp:updog_pipeline_loan_get].
- **People on the loan**: borrower, co_borrower, buyer_agent, listing_agent, referral_partner, title_agent, transaction_coordinator, each with relationship status and last activity [mcp:updog_pipeline_loan_get, updog_contact_filter_create].
- **Six borrower steps**, each with the date it was reached, shown on the client progress tracker [mcp:updog_pipeline_loan_get]. The step names weren't returned (empty account).
- **Historical loans** (not from ARIVE): fundedOn (required), loanAmount, interestRate, creditScore, loanType, loanPurpose, property street/city/state/zip. Adding one gives the contact the Past Client type and a loan anniversary. It is refused if ARIVE has a closing for the same person within 45 days [mcp:updog_contact_loan_add].
- **Type and purpose groups** for reporting: type va/fha/conventional/usda/jumbo/non_qm/heloc/reverse/other; purpose purchase/refinance/other [api].
- **Delete:** no loan delete. ARIVE archive maps to `archived` [mcp:updog_contact_filter_create].

**Sales OS home:** `loans` (CSV import keyed by `arive_loan_id`). It already has amount, purpose, stage, stage_group, rate, loan_type, term, lender, title company, application/lock/closing/funded dates, buyer and seller agent name/company/email/phone. **Proposal:**
- add columns `status_key` (the 17-value enum above), `status_entered_at`, `occupancy`, `property_type`, `lien`, `amortization`, `ltv`, `credit_score`, `first_time_buyer`, `preapproved_on`, `cd_signed_on`, `ctc_on`, `credit_expires_on`, `first_payment_on`, `payment` jsonb, `lead_source`, `is_historical`;
- add **`loan_milestones`** (loan_id, milestone_key, reached_at, source). This is the event table that status updates, journeys and outcome goals read from;
- add **`loan_parties`** (loan_id, role, contact_id or partner_id, name/email/phone snapshot). This replaces the flat agent columns over time, and the flat columns stay for compatibility.

## 5. Referral partner (relationship)

**Updog shape** [mcp:updog_relationships_list, updog_relationship_update, updog_relationship_score_*, updog_relationships_trending, updog_relationships_brokerages]

- **status** `Prospect | Connection | Partner` and `isStarred` [mcp:updog_relationship_update]. Tracking starts and stops [mcp:updog_relationship_start_tracking/stop_tracking].
- **Counts** per window (30/60/90 days/all): referralCount (people referred), loansCount (their loans at any stage), fundedLoansCount. A window counts a referral by the date the person applied and a funding by the funded date [mcp:updog_relationships_list].
- **Score:** stats, history (week, month, year, all) and impacts. Trend: rising or declining [mcp:updog_relationship_score_*, updog_relationships_trending]. UI columns: score, change, last activity, tasks, leads, funded loans, last lead. Views: Priority, Needs Attention, Risers, Prospects, Connections, Partners [ui:/relationship-tracker].
- Brokerage rollup, network, team, referrals, referred loans [mcp:relationship_* tools]. Untracked agents come from loans [ui:/relationship-tracker/network].

**Sales OS home:** `partner_profiles` already has partner_stage, score, score_parts, closings_12mo, volume_12mo and brokerage, and `partner_stage_events` exists. **Proposal:** add `is_starred`. Stage mapping goes in a view. Add `partner_score_events` (v2) only if the "why it moved" list is wanted. Referral counts come from a view over `loan_parties` where role = referral_partner or buyer_agent.

## 6. Activity, points, streaks, goals

### 6.1 Activity
[mcp:updog_activity_log (schema read in chat), updog_activity_correct, updog_activity_delete, updog_activity_progress]

| kind | Needs contact | Extra fields | Points [ui:/goals, homepage] | Bucket |
|---|---|---|---|---|
| phone | yes | outcome `no-answer` / `conversation` / `meeting-scheduled` | 1 / 8 / 10 | conversation |
| text | yes | | 2 | conversation |
| thank-you-card | yes | | 4 | conversation |
| face-to-face | yes | | 12 | in-person |
| event-self-hosted | no | attendeeIds ≤ 50 | 20+ | in-person |
| event-partner-hosted | yes | attendeeIds | 10+ | in-person |
| open-house-sponsored | yes | attendeeIds | 20+ | in-person |
| open-house-stop-by | yes | attendeeIds | 10+ | in-person |
| social-media-post | no | platform `facebook, instagram, linkedin, tiktok` | 4 | social |
| social-media-dm | yes | | 2 | social |
| workout | no | workoutType (28 values, e.g. running, weightlifting, yoga, pickleball, other-*); durationMinutes band 30/45/60 | 4/6/8, **max 16 a day** | fitness |

Common fields: optional note {title, body} (needs a contact), `myDayEventId` (logged against a planned event or call block), `callQueueItemId` (marks the call done), timezone [mcp:updog_activity_log]. A correction can change the outcome or label only [mcp:updog_activity_correct]. A delete removes the scoring too.

### 6.2 Points, streak, goals
- Daily goal **100 points**. Four buckets with colors and help text. `plannerPoints` are points from planned events [mcp:updog_activity_progress].
- Streak: currentStreak, personalBest, goalStatus, freezes {banked, **capacity 15**, nextIn days, auto, lastUsedOn, repairable}. With auto off, a missed day ends the streak, and a repair is offered for **3 business days** at one freeze per missed business day [mcp:updog_streak_current, updog_streak_freeze_mode, updog_streak_freeze_use].
- Goals: metric `activity, points, applications, credit-pulls, preapprovals, locks, fundings, funded-volume, new-leads, tracker-adds, recruits-won, streak, personal, conversations, appointments, deals-under-contract, closings, closed-volume, gci`; cadence `daily, weekly, monthly, yearly, standing, none`; optional activityKind, callOutcome (`conversation|meeting-scheduled`), segment (`anyone, agents-partners, leads, past-clients, vips, recruits`), goalType `boolean|quantity`, dueOn, weekdaysOnly, startsOn. A goal can be checked in, and a check-in can be undone [mcp:updog_goal_create, updog_goal_check_in*].

**Sales OS home:** `activities` (FUB-synced calls, texts, emails and notes) and `dialer_calls`. **Proposal:**
- **`activity_points`**: a ledger with one row per scoring event: activity_id or dialer_call_id or local_log_id, kind, outcome, bucket, points, occurred_on, voided_at. Rebuilt nightly from the source rows. Edits only void rows, which makes Updog's delete-removes-scoring behavior natural.
- **`activity_logs`**: activities FUB can't hold (face-to-face, events, open houses, social, workouts). Optionally mirrored to FUB as a CA-prefixed note through `crm-action`.
- **`streak_state`** (one row per user) and **`goals`** + **`goal_checkins`**. The unmerged `metric_targets` idea is superseded by `goals`.

### 6.3 Email consent
Consent is one marketing consent per email address, with evidence (topic, method `existing-relationship | verbal | written | web-form | documented-import`, receivedAt, reference, attested). It never transfers to a new address. Stopping all email is tracked separately [mcp:updog_email_consent_summary, updog_contact_email_status, updog_email_import_campaign_preview]. ⚠ The `marketingConsent` default of **true** on contact create is convenient, but it is weak evidence under CAN-SPAM norms and the TCPA does not apply to email. **Proposal:** **`email_consent`** (contact_id, email, status, method, evidence_ref, received_at, withdrawn_at), defaulting to *no consent*.

## 7. The rest of the objects

| Object | Updog shape (OBSERVED) | Sales OS home | Proposal |
|---|---|---|---|
| **Note** | title (optional), body (≤ 5,000 on import); belongs to a contact; can ride along with an activity; bulk create [mcp:updog_note_*, updog_import row schema] | FUB notes in `activities`; CA notes through `crm-action` | No new table |
| **Pipeline stage** | Four separate systems: lead status (8), loan status (17) and milestones, relationship status (3), recruit stage (skipped) | `stages` + FUB tags + `derive_stage()` | Mapping in §8; no new stage table |
| **Call block** | A calendar event with `eventType Call_Block`, `focusAreas` from `VIPs, All_Referral_Partners, Pre_Approved_Clients, All_Leads, Loan_Status_Updates, Past_Clients`, `queuedFor` date, duration, recurrence. Queue items can be added, removed, reordered and marked done; suggestions per area can be dismissed or snoozed, with counts excluding people already queued [mcp:updog_calendar_event_create, updog_call_queue_*, updog_call_suggestions_list, updog_call_suggestion_counts] | `contact_events`, `calendar_events` (Google), `workbench_days.lists`, `dialer_*` | **`call_blocks`** + **`call_block_items`** (see SQL). Focus areas map to our saved lists (§8.3) |
| **Meeting / event** | eventType `Call_Block, Power_Hour, Phone_Conversation, Text_Conversation, Face_To_Face_Meeting, Open_House_Sponsored, Open_House_Stop_By, Event_Self_Hosted, Event_Partner_Hosted, Time_Block`; contactId and loanId; isVirtual + guestEmail (Face_To_Face only; a guest event can't recur); recurrence daily/weekly/monthly, interval 1–12, byWeekday/byMonthday, endsOn **or** occurrenceCount [mcp:updog_calendar_event_create] | `contact_events` (kind, starts_at, duration) + `calendar_events` | Add `event_type` values and `loan_id` to `contact_events`; recurrence in v2 |
| **Task** | To-do: `content` ≤ 255 characters only; complete, reopen, schedule [mcp:updog_todo_*]. Journey to-dos carry activityKind, an HTML script with merge fields, a `with` role and a due time [mcp:updog_journey_get] | `tasks` (FUB) + `work_items` | Journey to-dos become `work_items` with `kind='journey_step'` and `source_key` = run step id |
| **Past client** | The Past Client type is auto-set when a loan funds or a historical loan is added; birthdays and loan anniversaries can be listed for today, this week or last week [mcp:updog_contact_loan_add, updog_contact_birthdays, updog_loan_anniversaries] | `past_client_property`, `opportunity_*`, saved list `past_clients` | Anniversary comes from `loans.funded_on`, birthday from `contact_extras`, in a view `v_occasions` |
| **Campaign** | kind `custom|managed`; draft, preview, test, schedule (once/yearly), publish, archive; broadcast runs; bulk email with a permission review; 10 managed program keys `agent-market-update, borrower-market-update, weekend-warrior, refinance-opportunities, borrower-holidays, agent-holidays, birthday, loan-anniversary, first-payment, google-review`, each with an audience filter, state, memberships and queue [mcp:updog_email_*] | none (`bot_drafts` is the nearest thing) | **`email_campaigns`**, **`email_campaign_steps`**, **`email_campaign_members`**, **`email_sends`**. Managed programs are rows with `kind='program'` and a `program_key` |
| **Journey** | name ≤ 100 characters; start/stop {kind, value}, kinds `contact-added, lead-added, lead-status, loan-milestone, relationship-added, relationship-status, recruit-stage, tag, manual, vertisure-sent, deal-stage`; filter (same tree as contact filters); loanCondition; pauseOnReply; isOn; ≤ 50 steps [mcp:updog_journey_save, updog_journeys_list] | none | **`journeys`** |
| **Journey step** | kind `todo, email, card, text, tag, gift`; timing {anchor `previous, start, date, milestone, deal-date, birthday`, amount 0–3650, unit `days, weeks, months, hours`, at HH:00/HH:30, milestone, direction, repeat weekly/monthly/quarterly/yearly, every, times}; sendMode `auto|review`; channel `note|branded`; recipients (roles `client, co-borrower, buyer-agent, listing-agent, referral-partner, title, transaction-coordinators, referred-by, co-client, other-agent, lender` or a contactId, ≤ 12); per-step loan condition; email {subject, html}; text {words ≤ 1,000}; card {designId, message ≤ 300}; gift; with role; attachments ≤ 3 [mcp:updog_journey_save] | none | **`journey_steps`** |
| **Journey run** | per contact; start, pause, resume, cancel, step advance; working hours; "crowded days" check [mcp:updog_journey_run_*, updog_journey_working_hours_get, updog_journey_crowded_days_get] | none | **`journey_runs`** + **`journey_run_steps`** |
| **Card** | designs, handwriting fonts, unit price, free cards left; batch order; sender return address; suggestions this week [mcp:updog_cards_catalogue, updog_cards_order_batch, updog_card_sender_get, updog_card_suggestions_list]. $4.95 each, first 3 free [ui:/cards] | none | **`card_orders`** (provider = handwrytten) |
| **Text** | written to a contact, waits in *Texts waiting* until the LO presses Send; skipped after **3 days**; **50 waiting max**; merge fields {first_name} {last_name} {full_name} {my_first_name}; refused when there's no number, the contact said STOP, or Do Not Contact is set [mcp:updog_text_write]; group texts [mcp:updog_group_text_write]; bulk status [mcp:updog_bulk_text_status] | `bot_drafts` (email drafts) | **`text_outbox`** (see SQL); delivery details in `05` |
| **Message template** | the user's own text/email templates with the same merge fields, most recently used first [mcp:updog_message_templates_list] | `dialer_scripts.sms_template` | **`message_templates`** |
| **Loan comparison** | kinds buying / refinancing / buy-now-or-wait; options with down payment (cents and %), refi loan amount, debts, wait, horizon, growth assumption; printed figures in cents; borrower's questions; LO disclaimer; opens tracked [mcp:updog_loan_comparison_get, updog_loan_comparisons_list] | none | **`loan_comparisons`** (v2, needs compliance review) |
| **Refi settings** | goalCompEighths (12 = 150 bps), costPctBp, costFlatCents (300000 = $3,000), minDropPct 0.5, maxPaybackMonths 48; lenders on/off; green/yellow/red; byEighth graph (17 buckets) [mcp:updog_refi_opportunities_list] | `opportunity_*`, `pmms_weekly`, `settings` | Settings row `refi_rules` in `settings` (jsonb). No table |
| **Status-update settings** | per-milestone × recipient matrix (borrowers, buyer-agent, listing-agent, title, buyer/listing TC, other); sendMode automatic|wait (held 7 days); prerequisites `licensed-name, mailing-address`; texts per milestone [mcp:updog_loan_updates_get] | none | `settings` key `loan_updates` (jsonb), plus `email_sends` for the log |
| **Landing page** | skipped by decision | — | — |

---

## 8. Stage mapping and safety

### 8.1 Updog → the eight Bayway stages

| Bayway stage (FUB tag) | Updog lead status | Updog loan status / milestone | Fit |
|---|---|---|---|
| 1 New Lead | New | — | ✅ |
| 2 Attempted | (none) | — | **Gap:** Updog has no "attempted". It shows up only as activity with outcome no-answer |
| 3 Contacted/Working | (none) | — | **Gap:** same; Updog's equivalent is a conversation logged plus the lead score |
| 4 Application/Estimate Sent | (none) | app_intake / qualification (*Application started*) | ≈ Updog treats app-started as a loan milestone, not a lead status |
| 5 Application Received | Credit Pulled | qualification + *Credit pulled* / *Application complete* | ≈ Credit pull is our nearest marker |
| 6 Pre-Approved | Pre-Approved | pre_approved | ✅ |
| 7 Disclosed | Graduated | loan_setup → disclosed | ✅ via the loan, not the lead |
| 8 Nurture/Credit Repair | Waiting / Credit Repair | — | ✅ (Waiting maps to `lead_snoozes`) |
| Lost | Cancelled / Expired | adverse, suspended | ≈ Expired is time-based in Updog (INFERRED). We have no auto-expire |
| — (past Disclosed) | — | submitted_to_uw … loan_funded, loan_finalized | **Gap in our 8:** Sales OS tracks these as `loans.stage` / `stage_group` from ARIVE, not as person stages. Keep it that way |

**Takeaways:** our first three stages are activity states that Updog doesn't model. Its loan statuses after Disclosed are richer than ours. No change to `derive_stage()` is proposed. The new `loans.status_key` and `loan_milestones` sit beside it.

### 8.2 Partner status → `partner_profiles.partner_stage`
Our seven stages are richer than Updog's three [OBSERVED: the `partner_stage` check constraint in our migrations]. Mapping for display and reporting only, with no data change:

| Updog | Sales OS `partner_stage` |
|---|---|
| Prospect | prospect, dream_20 |
| Connection | invited, attended_class, one_to_one |
| Partner | referring, top_partner |

`is_starred` is the only Updog field we lack.

### 8.3 Call-block focus areas → Sales OS saved lists
VIPs → FUB tag VIP (new saved list), All_Referral_Partners → `partners`, Pre_Approved_Clients → stage 6, All_Leads → stages 1–5, Loan_Status_Updates → loans in process with a milestone in the last 7 days, Past_Clients → `past_clients`.

### 8.4 MPG and sync safety (checked against the proposed SQL)
- Every new table that carries `business_id` defaults it to `'bay'` with `check (business_id in ('bay','mpg'))`, the same as `bot_drafts`, so the All/MPG/Bayway switch filters them for free. Nothing reads or writes the `mpg_*` tables or Zoho.
- No trigger, column change or constraint touches `contacts`, `activities` or `tasks`, the tables the FUB sync upserts. New data hangs off them by `contact_id` FKs with `on delete cascade` (extras) or `set null` (logs), so a FUB re-sync can't fail on them.
- `loans` only gets **nullable** columns, so the CSV import keeps working unchanged.
- Every write back to FUB stays in `crm-action` with CA-prefixed notes and tags. Nothing writes to ARIVE.

## 9. Read responses captured (structure only, sample values made up)

`updog_leads_list` → `{leads: [], total: 0, counts: {New, Credit Pulled, Pre-Approved, Graduated, Credit Repair, Waiting, Expired, Cancelled}, nextCursor}`
`updog_contacts_list` → `{contacts: [], total, nextCursor}`
`updog_pipeline_list` → `{tab, window, today, total, volume, summary: {inProcessCount, inProcessVolume, closingThisMonthCount, closingThisMonthVolume, lockedCount, floatingCount}, groups: [], facets: {purposes, loanTypes}, nextCursor}`
`updog_activity_progress` → `{date, buckets: [{bucket, label, icon, color, helpText, points, count}×4], totalPoints, totalActivities, plannerPoints, goal: 100, goalMet, window: {from, to}, best}`
`updog_streak_current` → `{currentStreak, personalBest, goalStatus, freezes: {banked, capacity: 15, nextIn: 10, auto: true, lastUsedOn, repairable}, runStartedOn, boardStreak}`
`updog_your_day_get` → `{day: {date, timezone, firstName, covers, yesterday: {points, goal, goalMet, activities, kinds, streak, loans: {creditPulls, preapprovals, submissions, locks, fundings, fundedVolume}, newLeads, goals, board}, today: {events, queue: {total, people}, occasions, birthdaysComing, postsToShare, postIdeas}, worthALook: {loans, leads, partners, journeySteps, giftsNeeding, refi, pipeline}, goingOut, empty}, settings: {on, at: "08:00", weekends: false, timezone, birthdayReminderDays}}`
`updog_journeys_list` → `[{id, name, start: {kind, value}, stop, hasFilter, loanCondition: {version, loan: [{op, field, values}]}, stepMilestones, pauseOnReply, isOn, starter: {key, steps: [...]}, stepCount, runsInProgress, updatedAt}]`
`updog_journey_get` → steps carry `{id, position, name, activityKind, script (HTML with {{first-name}} {{lo-name}}), references, kind, timing, sendMode, channel, together, recipients, email, card, text, tag, gift, condition, with, attachments, approved}`
`updog_refi_opportunities_list` → `{pricedAt, pricedOn, stale, setupDone, compEighths, numbers: {goalCompEighths, costPctBp, costFlatCents, minDropPct, maxPaybackMonths}, counts: {all, green, yellow, red, waiting, greenSavesCents, worthCents}, rows: [], graph: {byEighth[17], people, priced, waiting}, wins, journeys, journey: {journeyId, mode}, lenders: [{name, on}]}`
`updog_loan_updates_get` → `{entitled, on, sendMode, waiting, matrix: {<milestone>: {borrowers, buyer-agent, listing-agent, title, buyer-transaction-coordinator, listing-transaction-coordinator, other-contacts}}, readiness: {senderReady, missing}, recentSends, forecast, edited, texts, textGroup}`
`updog_insights_funnel` → rungs app-started → credit-pulled → preapproved → locked → funded; stage rates with the previous period; median days per hop; waiting loans per rung
`updog_mac_status` → `{state, name, number, lastSeenAt, pausedUntil, copying, copyStopped, sendsPictures, sentToday, waiting, dailyLimit: 60, pacingSeconds: 5, leftToday, handsFree, zone}`
`updog_email_managed_catalogue` → `{programs: [{key, state, automatic, audience, suggestedAudience: {kind: "filter", filter: {version: 1, root: {kind: "group", combinator, children: [{kind: "condition", field, operator, value}]}}}, activeMemberships, queuedMessages, nextQueuedAt}], turnOnOffer, turnOn}`
`updog_arive_connection_status` → `{connected, leadSources, matchedTo: {email, pending, noLoansFound}, stopped, keyLink, state}`

**Filter tree** (used by contact filters, journeys and managed audiences): `{version: 1, root: {kind: "group", combinator: "AND"|"OR", children: [condition | group | loan box]}}`, nested at most 5 levels. A loan box is `{kind: "loan", which: any_loan|latest_loan|any|latest, roles?, conditions: [{kind: "loan-condition", field, operator, value}]}` [mcp:updog_contact_filter_create]. **Proposal:** store the same jsonb shape in `journeys.filter` and `email_campaigns.audience`, and evaluate it in one SQL function so all features share it.

## 10. Open questions

1. Does FUB hold birthdays for Bayway contacts today? This sets whether `contact_extras.birthday` is a fallback or the main source.
2. ~~Partner stage values~~ Resolved in §8.2.
3. The ARIVE API: which milestone dates does it expose? Without it, `loan_milestones` is fed by the CSV import's dates only. Phase 5 covers this.
4. Updog's lead score and relationship score formulas aren't exposed, only their histories and impacts. Our partner score (`score_parts`) stays as is.
5. The six borrower-progress step names weren't returned (empty account). Phase 4 will check the progress tracker screen.
6. 155 write-tool schemas weren't paged (see `02a`). None of them is needed for the data model. I can page them if Phase 3 needs exact inputs.
