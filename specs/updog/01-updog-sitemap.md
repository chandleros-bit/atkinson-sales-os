# 01 — Updog sitemap and feature map

**Date:** 2026-12-19
**Read from:** the logged-in Updog app at `whats.updogcrm.com` (Chrome, read-only: I only navigated, opened menus and popovers, and closed dialogs without saving), Updog's public developer docs (`updogcrm.com/developers`), its tutorials page and its marketing homepage.
**Compared against:** `00-sales-os-baseline.md`.

## Before you read

- **This Updog account is empty.** ARIVE isn't connected ("Automatic updates: Off"), there are 0 contacts, leads, loans and relationships, email sender setup isn't done, and no journey has anyone enrolled. So nearly every screen showed its empty state. Layouts, filters, settings and rules are observed; how screens look with data is inferred from the docs, the tutorial descriptions and the marketing site. No client data appeared anywhere, so none could leak into these files.
- **The Updog MCP isn't connected to this session yet.** Its address is `https://whats.updogcrm.com/api/mcp` with remote OAuth (OBSERVED: Settings → Integrations). The public REST reference (`/api/v1`, OpenAPI 3.1 at `whats.updogcrm.com/assets/api/openapi.v1.json`) covers the same objects and is the main source for Phase 2.
- **Tags:** IN = already in Sales OS. SPEC'D = a Sales OS spec exists, not built. NEW = neither. PARTIAL = Sales OS has part of it, and the difference is named.
- **Evidence:** OBSERVED (screen or doc it came from) or INFERRED (my reading, not seen).
- Updog's copy, templates and images are not reproduced here. Feature descriptions are in my words.

---

## 1. Sitemap

| Area | Screen | URL | Purpose | How to reach it |
|---|---|---|---|---|
| Home | Home | `/` | Daily Progress ring (points by category), streak, goals, Effort & Results chart, Daily Digest (up next, unscheduled events, birthdays, anniversaries, open and stalled tasks), set-up checklist | Sidebar, logo |
| Daily work | My Day | `/my-day` | Day calendar (Google/Outlook events plus Updog events) with an **Event Queue** of unscheduled items, e.g. a "New Call Block", to drop on the calendar | Sidebar; Home → Open My Day |
| Daily work | Tasks | `/tasks` | Tasks due today, plus a **Journeys** tab (follow-ups journeys lined up, worked one person at a time) | Sidebar |
| Daily work | Texts | `/texts` | Texting setup (iPhone app, Mac DogBot, Android manual mode) and, once set up, the text inbox / Needs attention queue | Sidebar |
| AI | Ask Updog | `/ask-updog` | Chat over the account's contacts, activities and pipeline. Changes need confirmation. | Sidebar; header button |
| People | Contacts | `/contacts` | All contacts with segment chips (All, Past Clients, Active Loans, Referral Partners & Agents, Leads), filters, search, bulk email actions, per-page select | Sidebar |
| Pipeline | Lead Tracker | `/lead-tracker` | Leads board or list. Tabs: Active, Expired, Snoozed, Credit Repair, All, Cancelled. Kanban columns: New Leads → Credit Pulled → Pre-Approved. Add Lead. | Sidebar "Leads" |
| Pipeline | Relationship Tracker | `/relationship-tracker` | Referral partners scored over a 60-day window. Views: All, Priority, Needs Attention, Risers, Prospects, Connections, Partners. Columns: score, change, last activity, tasks, leads, funded loans, last lead. | Sidebar "Referral Partners" → Tracker |
| Pipeline | Untracked Agents | `/relationship-tracker/network` | Agents seen on loans but not tracked yet, with funded volume by agent | Referral Partners submenu |
| Pipeline | Needs Referral Source | `/relationship-tracker/sources` | New ARIVE applications with no referral source, for you to assign; funded volume by source | Referral Partners submenu |
| Pipeline | Brokerages | `/relationship-tracker/brokerages` | Partners rolled up by brokerage (INFERRED from the name; empty) | Referral Partners submenu |
| Pipeline | Recruits | `/recruiting` | LO recruiting pipeline: Sourced → Talking → Comparing → Submitted → Won / Passed / Snoozed, with heat, 12-month volume, RETR inbox, import | Sidebar |
| Loans | My Pipeline | `/pipeline` | ARIVE loans. KPIs: in process, closing this month, locked, floating. Tabs: In process, Early stage, Closed. "Updated in the last N days" filter, sort by closing date. Loan status updates waiting for review show here. | Sidebar "Loans" |
| Loans | Refi opportunities (Beta) | `/refi` | Past clients whose loan would save money at today's pricing; "Watch an outside loan" adds a loan closed elsewhere | Loans submenu |
| Loans | Comparisons | `/comparisons` | A page sent to one borrower comparing loan options side by side | Loans submenu |
| Marketing | Email Campaigns | `/email` (+ `/campaigns`, `/managed`, `/sign-up`, `/loan-updates`, `/partner-updates`, `/client-updates`, `/audience`, `/settings`) | Readiness checklist, consent, broadcasts and sequences, Managed Marketing, milestone updates, weekly partner and client updates, sending allowance | Sidebar "Marketing" |
| Marketing | Journeys | `/journey-builder` | Trigger → steps (to-do, email, card, text) → stop rules, with five starter journeys | Marketing submenu; Tasks → Journeys |
| Marketing | Landing Pages | `/landing-pages` | AI-built lead pages and calculators, QR codes; answers become leads | Marketing submenu |
| Marketing | Social posts | `/social-posts` | Post calendar, ideas, library, posted; LinkedIn auto-post, Facebook/Instagram shared from the phone | Marketing submenu |
| Marketing | Video messages | `/videos` | Short video sent by email or text, with a watched notification | Marketing submenu |
| Marketing | Handwritten Cards | `/cards` | Handwrytten cards: send, suggested, order history; 13 card designs; first 3 free, then a per-card price | Marketing submenu |
| Marketing | My Merch | `/gifts` | Branded merch store, orders, logos | Marketing submenu |
| Reports | Analytics | `/analytics` | Tabs: Overview, Funnel, Effort, Growth. Results (activities, credit pulls, preapprovals, submissions, locks, fundings, active pipeline), ratios, turn times, day-by-day chart, Rhythm (active and quiet days) | Sidebar "Reports" |
| Reports | Goals | `/goals` | Activity, outcome, growth and personal goals shown as rings | Reports submenu |
| Reports | Activity Log | `/activity-log` | Filterable, date-ranged list of logged activities | Reports submenu |
| Teams | Leaderboards | `/leaderboards` | Company and Global boards by points, dials, texts, face-to-face, open houses, social posts, streak, credit pulls, locks, fundings, volume | Reports submenu |
| Teams | Leagues | `/leagues` | Opt-in "Updog Social": private seasons with picked colleagues, plus **Power Hours** (live calling with colleagues) | Reports submenu |
| Teams | Wrapped | `/wrapped` | Year-in-review summary | Reports submenu |
| Setup | Get set up | `/get-set-up` | Onboarding: seven core features, setup steps with prize tiers | Sidebar badge |
| Settings | Settings | `/settings/*` | Account, Billing, App, Email, Domains, Branding, Company, Assistants, Integrations, Custom fields (50 contact + 50 loan fields) | Sidebar |
| Global | Header | every page | Search (Ctrl K), Streak popover, To-dos sticky note, Record Activity, Ask Updog | Top bar |

**Not reachable from this account:** branch and company views (Lead a branch, Run a company, Company analytics, Split the bill), because this is a single-LO account under one company. Power Hours, which need Updog Social turned on. The DogBot Mac app and the iPhone app themselves. Landing page and comparison builders, which create a record as soon as they open. Every populated screen (see "Before you read").

---

## 2. Feature map by group

### Daily work

| Feature | What it does | Evidence | Sales OS |
|---|---|---|---|
| My Day calendar + Event Queue | One day view. Calendar events from Google/Outlook sit beside Updog events. Unscheduled items (a call block, an event from a journey) wait in a queue until dropped on a time. | OBSERVED `/my-day` | **PARTIAL.** Today is a queue, not a calendar. Calendar is separate and has no queue-to-calendar scheduling. |
| Call blocks | A named block of calls you schedule on My Day and dial through (PhoneBurner can start a session from one) | OBSERVED Event Queue item, Integrations text; rules INFERRED | **PARTIAL.** Power Dialer lists and "Power dial the calls" exist, but nothing is time-blocked on a calendar. |
| Record Activity + points | Log an activity from anywhere. Each type earns points: phone call 8, text conversation 2, thank-you card 4, face-to-face 12, self-hosted event 20+, partner event 10+, sponsored open house 20+, open-house stop-by 10+, social post 4, social DM 2, workout 4–8. Call outcomes: no answer 1, conversation 8, meeting set 10. | OBSERVED Record Activity dialog; outcome points from the homepage | **NEW.** Sales OS counts calls and conversations (`metrics_daily`) but has no points. |
| Daily Progress ring | Today's points split into Conversation, In Person, Social, Fitness, with a personal best | OBSERVED Home | **NEW** (Today's numbers bars are the closest thing) |
| Streaks | 100 points in a day keeps a streak alive. Automatic streak freezes (earn one about every 10 days, hold up to 15), weekly and monthly calendar, 5 PM phone reminder of points still needed | OBSERVED Streak popover; reminder from the homepage | **NEW.** No points-and-streaks spec exists (confirmed). |
| Goals | Activity goals (count logged calls and meetings), outcome goals (track themselves from pipeline: credit pulls, preapprovals, fundings), growth goals and personal goals, shown as rings | OBSERVED `/goals` | **PARTIAL.** Per-business daily, weekly and monthly targets (`metric_targets`) with Behind / On pace. No rings, outcome goals tied to ARIVE milestones, or personal goals. |
| Activity Log | Date-ranged, filterable log of everything recorded | OBSERVED `/activity-log` | **IN** (Activity feed, Bayway and MPG) |
| Notes + AI summaries | Notes on the contact, plus an AI summary of them for the next call | OBSERVED homepage | **IN** (`contact_summaries`, where-it-stands) |
| To-dos sticky note | Quick personal to-do list in the header | OBSERVED header | **PARTIAL** (`work_items` and Tasks; no scratch-pad) |
| Daily Digest | Birthdays and loan anniversaries today or this week, open and stalled journey tasks | OBSERVED Home | **PARTIAL.** Daily briefing email covers the day; no birthday or anniversary surfacing. |
| Calendar sync | Two-way: Updog events go onto Google/Outlook, and those events show on My Day | OBSERVED Integrations | **IN** (Outlook ICS read + Google push) |
| Evening summary / Rhythm | Active vs quiet days, best day | OBSERVED Analytics | **PARTIAL** (end-of-day wrap for the assistant) |

### Loans

| Feature | What it does | Evidence | Sales OS |
|---|---|---|---|
| ARIVE live sync | Loans, contacts and leads from ARIVE through its API keys, several times an hour. Loans keep about 30 ARIVE milestones. New-loan and status-change events. | OBSERVED Integrations, journey trigger list, API docs; frequency from the homepage | **PARTIAL.** Sales OS imports an ARIVE CSV by hand (`loans`). No API, no milestone history. |
| My Pipeline | Loans in process, early stage and closed, with locked/floating counts and closing this month | OBSERVED `/pipeline` | **IN** (Bayway › Loans panels, lock watch, hard dates) |
| Loan status updates | Branded email (and optional text) to borrowers, agents, title and TCs as a loan hits each of 18 milestones. Send automatically or hold for review; a held update is dropped after 7 days. Per-milestone recipient grid. | OBSERVED `/email/loan-updates` | **NEW** |
| Weekly client updates | Weekly email to borrowers with loans from setup through docs signed (updated in the last 60 days), with a progress tracker; agents not copied | OBSERVED `/email/client-updates` | **NEW** (named in your brief; no spec) |
| Refi opportunities | Weekday morning pricing of past clients' loans (4 lenders' pricing). Lists clients with a rate drop of 0.5%+ and break-even within 48 months, with monthly savings and months to recover, at your goal comp. Add outside loans to watch. Emails you when someone new is in the money. Actions: Compare, Start journey. | OBSERVED `/refi`; thresholds and mechanics from the homepage | **PARTIAL.** Opportunities picks use the PMMS rate gap, equity, PMI, ARM and anniversary, not live lender pricing or break-even. |
| Comparisons | Borrower-facing page comparing loan options side by side | OBSERVED `/comparisons` | **NEW** |
| Loan narrative | Underwriting notes kept on the loan until copied into ARIVE | OBSERVED tutorials | **NEW** (small) |
| Vertisure | Send a loan for a homeowners insurance quote | OBSERVED Integrations, journey "Sent to Vertisure" trigger | **NEW** |

### Pipeline (leads, partners, recruiting)

| Feature | What it does | Evidence | Sales OS |
|---|---|---|---|
| Lead Tracker | Leads board: New → Credit Pulled → Pre-Approved, with Expired, Snoozed, Credit Repair and Cancelled tabs. ARIVE leads land here. | OBSERVED `/lead-tracker` | **IN.** The eight-stage Bayway board is richer; Updog's lead stages are fewer (see Phase 2 mapping). |
| Lead posting address | A URL that any web form or lead vendor posts to; creates or matches the contact and adds a lead, with notes | OBSERVED developer docs | **NEW** (Sales OS leads come only through FUB) |
| Relationship Tracker | Partner score over a 60-day window with change ("Risers"), Needs Attention, Priority, prospects vs partners, leads and funded loans per partner | OBSERVED `/relationship-tracker` | **IN** (Partners: stages, HAR stats, score, next-touch due, funnel). Risers and score change are missing. |
| Untracked Agents | Agents seen on loans but not yet tracked, with funded volume | OBSERVED `/network` | **PARTIAL** (`v_loan_agents` from ARIVE; no "promote to partner" queue) |
| Needs Referral Source | New applications with no source assigned | OBSERVED `/sources` | **NEW** (small) |
| Weekly partner updates | Weekly email (plus optional text) to each buyer's agent listing your shared clients and where each stands; note for the week above the list | OBSERVED `/email/partner-updates` | **SPEC'D, thinly.** The growth spec has a manual "Copy update" button. No weekly send. |
| Recruits | LO recruiting pipeline with RETR inbox | OBSERVED `/recruiting` | **NEW.** Not relevant unless you recruit. |
| Contact upload | Unlimited contact import; an AI can run the import through the MCP | OBSERVED Integrations, pricing | **PARTIAL** (dialer CSV import; FUB holds the contacts) |
| Contacts segments | Past Clients, Active Loans, Partners & Agents, Leads, from loan roles | OBSERVED `/contacts` | **IN** (People tabs) |
| Analytics | Funnel (activities per credit pull, credit → preapproval), turn times (credit → preapproval, credit → submission), Growth tab | OBSERVED `/analytics` | **PARTIAL.** Reports and analytics exist; no ARIVE-milestone turn times. |

### Marketing

| Feature | What it does | Evidence | Sales OS |
|---|---|---|---|
| Email broadcasts | One email to a filtered group; delivery, open and click results | OBSERVED `/email` | **NEW** |
| Email sequences | Up to 10 emails spaced over weeks | OBSERVED `/email` ("Start a sequence"); cap from the homepage | **NEW** |
| Consent + sign-up page | Only contacts with logged marketing consent get marketing email; a public newsletter sign-up page; consent change log | OBSERVED `/email/audience`, `/email/sign-up` | **NEW** |
| Sending guardrails | 2,500 custom emails a month; at most 1 routine email a day and 3 a week per contact across campaigns; one-click unsubscribe; licensed company name and mailing address required in the footer | OBSERVED `/email` (allowance, footer checklist); caps from the FAQ | **NEW** |
| Managed Marketing (10 programs) | Agent market update (Mondays), borrower market update (alternate Wednesdays, skips in-process and recently funded), agent weekend prep (alternate Fridays), past-client opportunities (twice a month plus rate-move editions), holiday emails for borrowers and for agents, birthday, first loan anniversary, first-payment reminder (11 days before), Google review asks (10, 24 and 42 days after funding). Each program has an editable audience rule. | OBSERVED `/email/managed` | **NEW** |
| Journeys | Trigger (contact added, lead added, lead status, loan milestone, relationship added or status, recruit stage, tag, manual, sent to Vertisure) + conditions (loan filters, people filters, ALL/ANY groups) + steps (calendar to-do, email, card, text) with a delay or a set day and time + stop rule (loan milestone or tag) + pause on reply (email or text). Starter journeys: application started, pre-approval to the agent (purchase only), just funded (28 steps), listing-agent conquest at Disclosed (purchase only), refi check-in (manual). "Change with AI" edits a journey. | OBSERVED `/journey-builder` | **NEW** (no journeys spec exists, confirmed). Sales OS has one fixed 5-try new-lead call cadence. |
| Landing pages + calculators | AI-written branded pages, 20 templates, 10 calculators, English/Spanish, custom domain, QR codes, NMLS footer, cookieless stats | OBSERVED `/landing-pages`; details from the homepage | **NEW** |
| Handwritten cards | Handwrytten cards from a contact or a journey step | OBSERVED `/cards` | **NEW** |
| Social posts | Post calendar, idea bank, library; LinkedIn auto-post | OBSERVED `/social-posts`, Integrations | **SPEC'D** (growth spec: calendar marketing layer + Buffer) |
| Video messages | Recorded video to one person, with a watched notice | OBSERVED `/videos` | **NEW** |
| Merch store | Branded merch | OBSERVED `/gifts` | **NEW** (skip candidate) |

### Communication

| Feature | What it does | Evidence | Sales OS |
|---|---|---|---|
| DogBot (Mac) | Mac app that sends Updog's texts through the Messages app from your own number; can copy replies back into Updog; one-person texts only; needs a Mac that stays on | OBSERVED `/texts`, Integrations | **NEW** |
| iPhone app sender | iPhone app sends texts by itself, even locked, through an iOS Shortcuts automation; the only way to send group texts | OBSERVED `/texts` setup steps | **NEW** |
| Manual send mode | Without a Mac or iPhone sender, texts queue under Needs attention; emails at 8 AM and 4 PM when texts wait; open in Messages, send, confirm | OBSERVED `/texts` | **NEW.** The cheapest path for you (see `05`). |
| Group texts | One thread for all borrowers on a loan, optional buyer's agent | OBSERVED `/texts`, homepage | **NEW** |
| Bulk texts | One text personalized to many recipients (cap: 20 on the homepage, 25 in the tutorials) | OBSERVED (conflicting numbers) | **NEW** |
| Quiet hours | Automatic texts only between 8 AM and 9 PM in the client's time zone | OBSERVED `/texts` | **PARTIAL** (dialer calling-hours guard exists) |
| STOP handling | Stops texting anyone who replies STOP | OBSERVED homepage | **PARTIAL** (`dnc_numbers` for calls) |
| Email connect | Gmail/Outlook connected to send from your address and show emails on records | OBSERVED Integrations | **PARTIAL.** Sales OS sees email through FUB and sends with `mailto:`. |
| PhoneBurner | Calls made in PhoneBurner are logged on the contact and count toward points; dial sessions start from a call block, Power Hour or Contacts | OBSERVED Integrations | **PARTIAL.** Sales OS has its own Power Dialer (click-to-call, no auto-dial). |

### Teams

| Feature | What it does | Evidence | Sales OS |
|---|---|---|---|
| Leaderboards | Company and global rank on 11 metrics, by day, week, month or custom | OBSERVED `/leaderboards` | **NEW** |
| Leagues | Private seasons with chosen colleagues and a chosen winning metric; merch prizes | OBSERVED `/leagues` | **NEW** |
| Power Hours | Live group calling hour on a shared board | OBSERVED `/leagues` description | **NEW** |
| Branch / company views | Who's quiet, behind pace or busy without converting; all branches; LOs not on Updog counted from ARIVE | OBSERVED tutorials and homepage only | **NEW** (not reachable) |
| Assistants | Separate login with chosen permissions; add-on covers two | OBSERVED Settings, homepage | **IN** (assistant role, Workbench) |

### AI

| Feature | What it does | Evidence | Sales OS |
|---|---|---|---|
| Ask Updog | Chat over contacts, activities and pipeline; proposes changes and waits for OK | OBSERVED `/ask-updog` | **PARTIAL.** AI notes and summaries; no chat over the book. |
| MCP / ChatGPT / Claude | Remote OAuth MCP server; proposals listed for 7 days; an AI-run CRM import prompt | OBSERVED Integrations | **NEW** (Sales OS has no MCP server; Duet reaches FUB through Composio) |
| REST API, webhooks, Zapier | `/api/v1` with keys (read or read-write), 9 webhook events signed the Standard Webhooks way, 120 req/min, Zapier triggers and actions | OBSERVED developer docs | **NEW** (not needed by you; Supabase is the API) |

---

## 3. Conflicts and gaps in what Updog says

- Managed Marketing: the app shows "0 of 2,500" contacts, while the homepage FAQ says 1,000 enrolled contacts. Both say 10,000 emails per period.
- Bulk text cap: 20 (homepage) vs 25 (tutorials).
- My Day "Event Queue" showed 0 on first load and 1 item ("New Call Block") later. The item is probably a seeded example.
- Call-block rules (who goes in a block, how many, in what order) aren't described anywhere I could reach. That's the core of "how My Day builds the call list". **Partly answered in Phase 2:** a block has focus areas (VIPs, referral partners, pre-approved clients, leads, loan status updates, past clients), and suggestions are drawn per area. See `02-data-model.md` §7 and §8.3. The ranking inside an area is still not exposed.

---

## 4. Decisions (2026-12-19)

**Keep (all 16 offered):** points + streaks + ring; goal rings + outcome goals; call blocks on the calendar; birthdays + anniversaries; milestone status updates; weekly partner updates; weekly client updates; borrower comparison page; journeys; Managed-Marketing-style programs; broadcasts + sequences; handwritten cards; texting through your iPhone/Mac; refi live pricing math; ask-your-book AI chat; lead intake + partner queues.

**Skip by default (not chosen):** leaderboards, leagues, Power Hours, recruiting, landing pages + calculators, video messages, merch, Wrapped. Social posts stays with the existing growth spec.

The table below was the menu for that decision.

## 5. Summary: NEW features to decide on

Grouped, with my first read on value for a solo Bayway LO. You decide.

| # | NEW feature | Size | My read |
|---|---|---|---|
| 1 | Points, streaks, daily progress ring | S | Cheap; builds on the calls you already log. Strong daily motivation. |
| 2 | Goals as rings, incl. outcome goals from ARIVE milestones | S–M | Extends `metric_targets`. Outcome goals need milestone data. |
| 3 | Loan status updates at milestones (email, optional text) | M | High value for agents and borrowers. Needs milestone data (CSV import or ARIVE API). |
| 4 | Weekly partner updates | S–M | High value, named in your brief. Can start as drafts you send yourself. |
| 5 | Weekly client updates | S | Same machinery as #4. |
| 6 | Journeys (trigger → steps → stop, pause on reply) | L | The biggest build. Starting with to-do and draft steps only keeps it safe. |
| 7 | Managed Marketing programs (birthday, anniversary, first payment, reviews, holidays, market updates) | M–L | Needs an email sender, consent and unsubscribe first. |
| 8 | Email broadcasts and sequences with consent | M–L | Same prerequisites as #7. |
| 9 | Refi: live pricing, break-even and comp math | M | Upgrades the Opportunities picks. Needs a pricing source (see `05`). |
| 10 | Borrower comparison page | M | Public page; compliance review needed. |
| 11 | Texting through your iPhone/Mac (DogBot-style), quiet hours, STOP, group and bulk | L | Your personal iMessage path. Covered in depth in `05`. |
| 12 | Calendar call blocks (queue → calendar) | S–M | Fits Today + Calendar. |
| 13 | Birthdays and anniversaries in the daily view | S | Data may already be in FUB `raw`. |
| 14 | Lead posting address | S | Only if you take leads outside FUB. |
| 15 | Untracked agents and needs-referral-source queues | S | Small Partners add-ons. |
| 16 | Ask Updog-style chat over your book | M | Can ride Supabase + Claude. |
| 17 | Handwritten cards (Handwrytten API) | S–M | Pay per card. |
| 18 | Landing pages + calculators | L | You may have these on the website already. |
| 19 | Leaderboards, leagues, Power Hours | M–L | Need a team. Likely skip for a solo LO. |
| 20 | Recruiting pipeline | M | Skip unless you recruit. |
| 21 | Video messages, merch, social posts, Wrapped | S–M each | Social is already spec'd in the growth spec. The rest are nice-to-haves. |
