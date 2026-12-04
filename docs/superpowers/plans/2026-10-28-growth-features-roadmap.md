# Growth Features Implementation Plan (roadmap)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status (2026-12-04):** Phase 1a (ROI) shipped. The Partners (Phase 2) and Retention (Phase 4) work shipped for Bayway from later specs. Phases 1b, 3 and 5 are not built. The migration numbers below are out of date: main now uses timestamped migrations. The per-item state is in the spec's Status table.

**Goal:** Ship the six growth features in `docs/superpowers/specs/2026-10-28-growth-features-design.md` in the order that reuses the most work and waits the least on outside setup.

**Architecture:** OS-owned tables follow the `work_items` (0041) per-user RLS pattern and are written from the browser. CRM writes go through the existing `crm-action` edge function. Pure logic goes in `src/lib/*.js` with vitest tests; pages stay thin, as with `analytics.js` / `Analytics.jsx`. New outside data (FRED, Graph, Buffer) comes in through scheduled edge functions that log to `sync_log`, like `outlook-sync`.

**Tech Stack:** React 18, Vite, Tailwind 3, react-router 6, Supabase (Postgres, RLS, edge functions on Deno, pg_cron, Vault, Storage), vitest + jsdom.

**How this plan is cut:** the spec covers six separate subsystems, so this is a roadmap: phases, PRs, files, schema and done-criteria. Each phase gets its own step-by-step TDD plan (`docs/superpowers/plans/2026-10-28-phaseN-*.md`), written when that phase starts, so the code steps match the codebase at that moment.

---

## Ordering logic

1. **Shared plumbing first.** Source aliases, spend and Settings values (Phase 1) are used by the ROI card, campaign source tags (Phase 3) and retention revenue (Phase 4). The Integrations tab shell is built once, and each later phase adds its card.
2. **Synced data before imported data.** Partners (Phase 2) run on 179 FUB realtor contacts that already sync. Retention (Phase 4) needs a loan import, so it comes after.
3. **Outside setup in parallel, build later.** Microsoft 365 app registration, a Buffer account, FRED key and LOS export are things Chandler does. They start in Phase 0 and are ready by the phase that needs them.
4. **Paid, approval-gated or AI work last** (Phase 6), so nothing earlier depends on it.

```
Phase 0  Decisions + data checks (no code)   ── Chandler: M365 app, FRED key, LOS CSV, Buffer
Phase 1  Foundation + ROI card + Integrations shell
Phase 2  Referral Partners tab           ┐ can run in parallel
Phase 3  Calendar marketing layer        ┘ (different files; both read Phase 1)
Phase 4  Past Client Retention tab       (needs Phase 0 LOS CSV, FRED key)
Phase 5  Outlook email: unreplied + flagged (needs Phase 0 M365 app)
Phase 6  Waits: Buffer publish, AI, equity AVM, Graph calendar, FUB link write-back
```

Migrations continue from `0043_work_item_due_on.sql`.

---

## Phase 0: Decisions and data checks (no code)

**Output:** answers to the spec's 9 open questions, recorded at the bottom of the spec.

- [ ] **0.1 List FUB custom fields.** One read-only call with the FUB key, run by Chandler or through a throwaway edge-function invocation:
  ```bash
  curl -s -u "$FUB_API_KEY:" https://api.followupboss.com/v1/customFields
  ```
  Look for close date, rate, loan type, birthday, referring partner. If any exist, note their `name` (e.g. `customClosingDate`). Phase 2 and 4 then sync them with `fields=allFields`.
- [ ] **0.2 MPG "won" stage.** Chandler names the Zoho stage(s) that mean a signed merchant (spec Q4).
- [ ] **0.3 Bayway LOS.** Name the LOS and export one closed-loans CSV (spec Q2). Save it outside the repo; it holds PII.
- [ ] **0.4 Microsoft 365 app** (spec Q5). Chandler registers an Entra ID app:
  - delegated `Mail.ReadBasic` + `offline_access`
  - redirect URI `https://<project>.supabase.co/functions/v1/ms-oauth-callback`
  - admin consent if the tenant requires it.
  Record the client ID, tenant ID and secret as Supabase secrets.
- [ ] **0.5 FRED API key** (free). Set it with `supabase secrets set FRED_API_KEY=...`.
- [ ] **0.6 Settings values:** average revenue per close for each book, the NMLS IDs (personal and company), the Google review link, and touch cadences (A 14 / B 30 / C 60 days, past clients 90).
- [ ] **0.7 Yes/no decisions:** Buffer account and channels (Q6), Anthropic key (Q7), Homebot (Q8).

---

## Phase 1: Foundation, Lead Sources & ROI, Integrations shell (2 PRs)

### PR 1a: Settings values, source aliases, spend, ROI card

**Files:**
- Create: `supabase/migrations/0044_growth_foundation.sql`
- Create: `src/lib/roi.js`, `src/lib/roi.test.js`
- Create: `src/lib/useGrowthSettings.js` (reads and saves the settings values below)
- Create: `src/components/SpendSheet.jsx` (month × source grid)
- Modify: `src/lib/analytics.js` (`mpgOutcome` gains `closed`; `sourceTable` takes an alias map and returns `closed`)
- Modify: `src/lib/analytics.test.js`
- Modify: `src/pages/Analytics.jsx:220-300` (replace the Lead sources card)
- Modify: `src/pages/Analytics.render.test.jsx`

**Schema** (`0044_growth_foundation.sql`; RLS exactly like `0041_work_items.sql`, with `user_id uuid not null default auth.uid()` and select/insert/update/delete policies on `user_id = auth.uid()`):
```sql
create table if not exists source_aliases (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null default auth.uid(),
  book     text not null check (book in ('bay','mpg')),
  raw      text not null,
  label    text not null,
  is_free  boolean not null default false,   -- hide from the spend grid
  unique (user_id, book, raw)
);

create table if not exists marketing_spend (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null default auth.uid(),
  book     text not null check (book in ('bay','mpg')),
  source   text not null,                    -- the alias label
  month    date not null,                    -- first of month
  amount   numeric(12,2) not null default 0,
  unique (user_id, book, source, month)
);
```
Growth settings (average revenue per close for each book, NMLS IDs, review link, cadences) go in the existing `settings` table under the key `growth`, stored as JSON the way `metric_targets` is. `0012_reports_rls.sql` only lets the app write the `metric_targets` key, so `0044` adds the same insert and update policies for `key = 'growth'`:
```sql
drop policy if exists "authenticated insert growth" on settings;
create policy "authenticated insert growth" on settings
  for insert to authenticated with check (key = 'growth');
drop policy if exists "authenticated update growth" on settings;
create policy "authenticated update growth" on settings
  for update to authenticated using (key = 'growth') with check (key = 'growth');
```

**Logic** (`src/lib/roi.js`, pure):
- `applyAliases(source, book, aliases)` returns the label, or the cleaned raw value.
- `spendInWindow(spendRows, book, source, fromMs, toMs)` sums the months that overlap the window, prorated by days.
- `roiRows(table, spendRows, avgRevenue, window)` adds `closed`, `revenueEst`, `spend`, `costPerLead` (null when spend is 0) and `costPerClose` (null when closed is 0) to each `sourceTable` row.

**Tests:**
- An alias merges "Chandler" and "Chandler Atkinson".
- Spend is prorated across a 90-day window.
- No spend shows null, not 0.
- Closed counts Bayway Past Client / Closed, and MPG uses the stage from 0.2.
- The render test shows the new columns and opens the Spend sheet.

**Done when:**
- The Analytics card shows leads, contacted %, progress columns, closed, revenue (est.), spend, cost per lead and cost per close for each book, with the 30 / 90 / 180 / 365 window.
- Spend saves and reloads.
- Full suite green.

### PR 1b: Integrations tab and nav group

**Files:**
- Create: `src/pages/Integrations.jsx`, `src/pages/Integrations.render.test.jsx`
- Create: `src/lib/integrations.js` (the static catalog from spec item 6: id, name, powers, phase, setup doc, `sync_log` source names), `src/lib/integrations.test.js`
- Modify: `src/App.jsx` (SETTINGS_TABS adds `['/integrations', 'Integrations']`)
- Modify: `src/components/Sidebar.jsx` (new **Grow** group: Partners `/partners`, Past clients `/past-clients`. Both show a "Soon" state until their phase ships, or the group is added in Phase 2. Pick the latter to avoid dead links.)
- Modify: `src/components/Sidebar.render.test.jsx`

**Logic:** `integrationStatus(entry, syncRows)` returns `live` / `error` / `stale` / `not_connected` from the newest `sync_log` row for the entry's sources.

**Done when:** Settings → Integrations lists every card in the spec table, with live status for FUB, Zoho, both Outlook ICS feeds and Sheets, and "Phase N" badges on the rest.

---

## Phase 2: Referral Partners tab (2 PRs, plus an optional 2c)

### PR 2a: Partners, links, touches, page

**Files:**
- Create: `supabase/migrations/0045_referral_partners.sql`
- Create: `src/lib/partners.js`, `src/lib/partners.test.js`
- Create: `src/lib/usePartners.js` (loads FUB `Realtors` contacts, `referral_partners`, `lead_referrals`, `partner_touches`, and linked leads' rows)
- Create: `src/pages/Partners.jsx`, `src/pages/Partners.render.test.jsx`
- Create: `src/components/PartnerDrawer.jsx`, `src/components/LinkPartner.jsx` (type-ahead used on the lead quick look)
- Modify: `src/App.jsx` (route `/partners` → `<Partners/>`, follows the book switch)
- Modify: `src/components/Layout.jsx` (TITLES)
- Modify: `src/components/Sidebar.jsx` + test (Grow group with Partners)
- Modify: `src/components/UpNextRow.jsx` (quick look: a "Referred by" row with LinkPartner)

**Schema** (same RLS pattern):
```sql
create table if not exists referral_partners (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid(),
  contact_id   uuid references contacts(id) on delete set null,  -- null = OS-only partner
  book         text not null check (book in ('bay','mpg')),
  name         text not null,
  company      text,
  phone        text,
  email        text,
  type         text not null default 'other'
               check (type in ('realtor','builder','pos_reseller','cpa','attorney','insurance','other')),
  tier         text not null default 'B' check (tier in ('A','B','C')),
  status       text not null default 'active' check (status in ('prospect','met','active','top','inactive')),
  birthday     date,
  notes        text,
  created_at   timestamptz not null default now(),
  unique (user_id, contact_id)
);

create table if not exists lead_referrals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid(),
  contact_id  uuid not null references contacts(id) on delete cascade,
  partner_id  uuid not null references referral_partners(id) on delete cascade,
  how         text not null default 'manual' check (how in ('manual','auto_zoho','auto_fub')),
  linked_at   timestamptz not null default now(),
  unique (user_id, contact_id)                -- one referring partner per lead
);

create table if not exists partner_touches (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid(),
  partner_id  uuid not null references referral_partners(id) on delete cascade,
  kind        text not null check (kind in ('call','text','email','meal','event','gift','co_marketing','other')),
  note        text,
  touched_at  timestamptz not null default now()
);
```

**FUB realtors become partners:** on page load, `usePartners` upserts a `referral_partners` row (`type 'realtor'`, `book 'bay'`) for each FUB `Realtors` contact that has none. This is idempotent thanks to `unique (user_id, contact_id)`, and no sync change is needed.

**Logic** (`src/lib/partners.js`, pure):
- `lastTouch(partner, contactRow, touches)`: the newest of `last_activity_at` and OS touches.
- `isDue(partner, lastTouchMs, cadenceDays, now)`.
- `partnerStats(partnerId, links, leadRows, book, fromMs)` returns sent / progressed / closed using `bayOutcome` / `mpgOutcome`.
- `rankPartners(rows, sort)`.
- `suggestPartnerFor(lead, partners)`: Bayway source Realtor / Realtor Referral returns `'ask'`; a Zoho `Software_Referral` / `Referrer` value returns a fuzzy name match.

**Tests:**
- Due flags at the 14 / 30 / 60-day tier edges.
- Stats count only linked leads in the window.
- Realtor contacts are never counted as leads.
- Suggestion rules.
- Render test: due flag, Call link, the Log touch button calls `crm-action` for a synced partner and inserts into `partner_touches` for an OS-only one.

**Done when:**
- `/partners` shows the header stats, the leaderboard with a "Due for a touch" flag, Call / Log touch, and the drawer.
- Leads can be linked from the quick look.
- Book switch works.

### PR 2b: Thank-you prompts, recruiting board, auto metric

**Files:**
- Modify: `src/lib/partners.js` (`thankYouDue(links, leadRows, existingWorkItems)`) + tests
- Modify: `src/pages/Partners.jsx` (Recruiting tab: Prospect → Met → Active → Top columns, with drag to change status)
- Modify: `src/lib/useWorkItems.js` or the Workbench data hook (create a "Thank [partner]" item once per lead per milestone; dedupe on a `ref` key)
- Modify: `src/lib/reports.js` (`new_referral_partners` becomes `source: 'live'`, counting partners whose status became active in the window. This needs a `status_changed_at` column: add it in the 2b migration `0046_partner_status_changed.sql`.)

**Done when:** a linked lead hitting App received / Qualified / Closed creates one thank-you work item, the Recruiting board moves partners, and Reports shows new partners automatically.

### PR 2c (optional, after Phase 0.1): FUB referring-partner field

Only if a FUB custom field exists. `fub.ts` requests `fields=allFields` and maps the field to `lead_referrals` with `how 'auto_fub'` (insert-if-missing, matched by partner name). Write-back of manual links to FUB waits for Phase 6.

---

## Phase 3: Calendar marketing layer (1 PR; can run in parallel with Phase 2)

**Files:**
- Create: `supabase/migrations/0047_marketing_items.sql`
- Create: `src/lib/marketing.js`, `src/lib/marketing.test.js`
- Create: `src/lib/compliance.js`, `src/lib/compliance.test.js`
- Create: `src/components/MarketingWeek.jsx`, `src/components/MarketingItemSheet.jsx` (editor, composer, compliance panel, Copy / Mark posted)
- Modify: `src/pages/Calendar.jsx` (layer toggle Meetings / Marketing / Both; the week planner shows when Marketing is on; marketing items render on the month grid)
- Modify: `src/lib/roi.js` (`spendInWindow` also sums `marketing_items.cost` by source tag and month) + tests

**Schema:**
```sql
create table if not exists marketing_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid(),
  book          text not null check (book in ('bay','mpg')),
  kind          text not null check (kind in ('post','email','open_house','event','other')),
  title         text not null,
  body          text,
  channels      text[] not null default '{}',   -- linkedin, facebook, instagram, gbp, x
  image_path    text,                           -- Supabase Storage key
  starts_at     timestamptz,                    -- null = idea backlog
  status        text not null default 'draft' check (status in ('idea','draft','scheduled','done','skipped')),
  source_tag    text,                           -- matches a source alias label
  partner_id    uuid references referral_partners(id) on delete set null,
  cost          numeric(12,2),
  cost_share_note text,                         -- RESPA: who paid what on co-marketing
  repeat_rule   text,                           -- 'weekly:MO' etc. for recurring slots
  external_id   text,                           -- Buffer post id (Phase 6)
  created_at    timestamptz not null default now()
);
```
Plus a private Storage bucket `marketing` with per-user policies.

**Logic:**
- `src/lib/compliance.js`:
  - `checkPost(body, { book, nmls })` returns `[{ level: 'warn', code, message }]`.
  - Codes: `nmls_missing`, `ehl_missing`, `trigger_rate`, `trigger_apr`, `trigger_payment`, `trigger_down`, `trigger_term`.
  - The MPG book returns only the channel length checks.
- `src/lib/marketing.js`:
  - `CHANNEL_LIMITS` (LinkedIn 3000, Facebook 63206, Instagram 2200, GBP 1500, X 280)
  - `weekOf(items, weekStartMs)`
  - `expandRecurring(items, weekStartMs)`, which drafts the recurring slots for a week without duplicates
  - `leadsSince(item, contactRows, aliases)`.

**Tests:**
- Each trigger term fires.
- "NMLS #123456" passes; a missing NMLS warns.
- An MPG post gets no mortgage warnings.
- Recurring expansion is idempotent.
- A source tag counts leads created after the item's date.
- Item cost lands in the ROI spend.

**Done when:** Calendar toggles layers, the week planner creates / edits / drags items, the composer counts characters for each channel, Bayway posts show compliance warnings, Copy and Mark posted work, and a source-tagged item shows its leads and adds its cost to ROI.

**Parallel note:** Phase 3 touches `Calendar.jsx` and `roi.js`; Phase 2 touches the Partners files, `UpNextRow.jsx` and `reports.js`. The only shared files are `App.jsx` / `Sidebar.jsx` (Phase 2 only) and the `referral_partners` FK in `0047`. Merge Phase 2's migration first, or drop the FK from `0047` and add it in a follow-up.

---

## Phase 4: Past Client Retention tab (2 PRs; needs 0.3 CSV, 0.5 FRED key)

### PR 4a: Loan import, rate feed, past-client list

**Files:**
- Create: `supabase/migrations/0048_client_loans.sql`
- Create: `supabase/functions/rates-sync/index.ts` (weekly pg_cron; FRED `MORTGAGE30US` latest observation into `market_rates (series, observed_on, value)`; logs to `sync_log` as `fred`)
- Create: `supabase/functions/_shared/fred.ts`, `fred.test.js` (parse a FRED observations response)
- Create: `src/lib/retention.js`, `src/lib/retention.test.js`
- Create: `src/lib/loanImport.js`, `src/lib/loanImport.test.js` (CSV parse, header mapping, contact matching by email > phone > name)
- Create: `src/components/LoanImportSheet.jsx` (upload, map columns, review unmatched, confirm)
- Create: `src/pages/PastClients.jsx`, `src/pages/PastClients.render.test.jsx`
- Modify: `src/App.jsx`, `src/components/Layout.jsx`, `src/components/Sidebar.jsx` + test (Grow group adds Past clients)
- Modify: `src/lib/integrations.js` (FRED card becomes live)

**Schema:**
```sql
create table if not exists client_loans (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid(),
  contact_id    uuid references contacts(id) on delete set null,
  borrower_name text not null,
  close_date    date not null,
  loan_amount   numeric(14,2),
  rate          numeric(6,3),
  loan_type     text,            -- conventional, fha, va, usda, dscr, arm, heloc...
  term_months   int,
  arm_reset_on  date,
  property_address text,
  revenue       numeric(12,2),   -- feeds ROI when present
  last_review_on date,
  created_at    timestamptz not null default now()
);

create table if not exists market_rates (
  series       text not null,
  observed_on  date not null,
  value        numeric(6,3) not null,
  primary key (series, observed_on)
);
```
`market_rates` is written only by the edge function (service role); authenticated users can read it.

**Logic** (`src/lib/retention.js`, pure):
- `anniversariesThisWeek(loans, now)`
- `birthdaysThisWeek(contacts, now)`, only if a birthday field exists after 0.1
- `reviewDue(loans, now)`
- `touchDue(pastClients, cadenceDays, now)`
- `refiWatch(loans, currentRate, thresholdPts)`
- `rateTypeWatch(loans, now)` (ARM reset within 6 months; FHA)
- `mpgRetention(mpgRows, now)` (`Rate_Increase_Recently`, statement review due)
- `weekList(...)` merges these into one ranked list with a reason chip.

**Tests:**
- Anniversary across a year boundary.
- Refi threshold at exactly 0.75.
- ARM 6-month window.
- An unmatched CSV row is reported, not dropped.
- Email-then-phone-then-name matching.
- The render test shows reasons and the Done button calls `crm-action`.

**Done when:**
- A CSV import back-fills loans.
- `/past-clients` shows "This week" (anniversaries, review due, touch due, refi watch, rate-type watch, MPG rate-increase / statement review) with Call / Text / Done.
- Done logs through `crm-action`.
- FRED rate shows with its date.

### PR 4b: Engagement, review asks, metrics

**Files:**
- Modify: `src/lib/retention.js` (`engagedThisWeek(activityRows)`, which picks FUB activity whose source / type names Homebot; skip if 0.7 says no Homebot) + tests
- Modify: `src/pages/PastClients.jsx` (an "Engaged this week" section; a Copy review ask using the review link from settings)
- Modify: `src/lib/reports.js` (`past_client_touches` becomes `source: 'live'`, counting Done touches) + tests
- Modify: `src/lib/roi.js` (when `client_loans.revenue` exists for closed Bayway contacts, use it over the average and drop the "est." label for those rows) + tests

**Done when:** engagement (if Homebot) lists past clients, review-ask copy works, Reports counts past-client touches automatically, and ROI uses real revenue where imported.

---

## Phase 5: Outlook email, unreplied and flagged (2 PRs; needs 0.4 M365 app)

### PR 5a: OAuth and mail sync

**Files:**
- Create: `supabase/migrations/0049_email_threads.sql` (`email_threads`, `email_mute_list`, `ms_oauth_tokens` in Vault or a service-role-only table; RLS: users read only their own threads)
- Create: `supabase/functions/ms-oauth-start/index.ts`, `supabase/functions/ms-oauth-callback/index.ts` (auth-code flow with PKCE; stores the refresh token server-side; never returns it to the browser)
- Create: `supabase/functions/outlook-mail-sync/index.ts` (every 15 min; Graph `/me/mailFolders/inbox/messages` and `/sentitems/messages` for the last 14 days, `$select` = id, conversationId, from, toRecipients, subject, receivedDateTime, sentDateTime, flag, webLink; upsert by `conversation_id`; logs `outlook-mail-<mailbox>`)
- Create: `supabase/functions/_shared/graph.ts`, `graph.test.js` (token refresh, paging with `@odata.nextLink`, and thread folding: latest inbound vs outbound per conversation)
- Modify: `src/pages/Integrations.jsx` (a Microsoft 365 Connect button per mailbox, plus status)
- Create: `docs/phase-outlook-mail-setup.md` (app registration steps, secrets, cron SQL)

**Tests** (`graph.test.js`):
- Folding a conversation with inbound then outbound marks it replied.
- Paging stops at the 14-day cutoff.
- A refresh-token error is logged as `error` in `sync_log`, with no throw past the function.

### PR 5b: Unreplied rules, Workbench lane, flagged to-dos

**Files:**
- Create: `src/lib/email.js`, `src/lib/email.test.js`
  - `isUnreplied(thread, now, { businessHours: 4 })`
  - `isMuted(thread, muteList)`, covering noreply and the editable domain list
  - `matchSender(thread, contacts, partners)`
  - `rankEmails(threads)`: partner / client / contact first, then flagged, then age.
- Modify: the Workbench lanes (`src/components/WorkLane.jsx` and the data hook) to add an "Emails to answer" group with Open in Outlook (`webLink`), Create task (`work_items`) and Dismiss (stores `dismissed_at` on the thread)
- Modify: `src/pages/Overview.jsx` (alert tile count)
- Modify: `src/lib/partners.js` (an email thread with a partner counts as a touch in `lastTouch`) + tests

**Done when:** unreplied emails from known people show in the Workbench within 15 minutes, flagged emails appear as to-dos until unflagged, muting a sender removes their emails from the list, and partner touch dates include email.

---

## Phase 6: Waits (each its own PR, in any order once its prerequisite lands)

| Item | Prerequisite | Files (main) |
|---|---|---|
| Buffer auto-publish | Buffer account and channels, `BUFFER_API_KEY` | `supabase/functions/buffer-publish/index.ts` (pushes `scheduled` posts and stores `external_id`), `buffer-status` sync, Integrations card |
| AI post drafts | `ANTHROPIC_API_KEY` approved | `supabase/functions/draft-post/index.ts`; the composer adds "Draft with AI", always saving as `draft` and always running `checkPost` |
| AI email action items | Approval to read bodies: change scope to `Mail.Read` and add the key | `outlook-mail-sync` extracts tasks into `work_items` with a due date; a summary chip on the thread |
| Equity estimates | No Homebot; RentCast key | `supabase/functions/home-values/index.ts` (monthly; addresses of past clients); retention gains a cash-out / PMI-removal watch |
| Graph calendar | Phase 5 connected; add `Calendars.Read` | `outlook-sync` switches from ICS to Graph per mailbox |
| FUB link write-back | FUB custom field (0.1) | `crm-action` gains `set_referrer` |
| MPG processing-drop alerts | Processor / residual export | Import like `client_loans`; a retention reason "Volume down X%" |

---

## Out of scope (spec "Doesn't fit")

- Direct Meta / LinkedIn / Instagram API posting; social analytics and inbox.
- Sending email or texts from the OS; building digest emails.
- Referral-fee tracking for Bayway partners (RESPA §8); a partner portal.
- Multi-touch attribution.
- Credit-bureau trigger alerts.
- Replying from the OS; storing email bodies in v1.

---

## Effort and order summary

| Phase | PRs | Rough size | Blocked by |
|---|---|---|---|
| 0 | none | Chandler: ~1–2 hours of setup | none |
| 1 | 1a, 1b | medium + small | 0.2, 0.6 (can use placeholders) |
| 2 | 2a, 2b (+2c) | large + medium | Phase 1 (nav, settings) |
| 3 | 1 | large | Phase 1 (aliases, spend); 2a migration for the partner FK |
| 4 | 4a, 4b | large + medium | 0.3 CSV, 0.5 FRED key, Phase 1 |
| 5 | 5a, 5b | large + medium | 0.4 M365 app + consent |
| 6 | per item | small–medium each | per table above |

Fastest path to visible value: **1a (ROI) → 2a (Partners) → 3 (Calendar) in parallel with 4a (Retention) → 5 → 6.**

## Self-review

- **Spec coverage:** item 1 (Phase 3 + 6), 2 (Phase 2 + 6), 3 (Phase 1a + 4b), 4 (Phase 4 + 6), 5 (Phase 5 + 6), 6 (Phase 1b, with each later phase updating its card). Every open question maps to a Phase 0 task.
- **Names:** `referral_partners`, `lead_referrals`, `partner_touches`, `marketing_items`, `marketing_spend`, `source_aliases`, `client_loans`, `market_rates`, `email_threads` are used the same way throughout. `roi.js` functions are defined in 1a before 3 and 4b extend them.
- **Placeholders:** the code-level steps are left to per-phase plans by design (see "How this plan is cut"); schemas, files, tests and done-criteria are concrete here.
