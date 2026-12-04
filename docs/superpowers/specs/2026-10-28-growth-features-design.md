# Growth features (marketing, partners, retention, email, integrations): Design

**Date:** 2026-10-28
**Status:** Draft for review, 2026-10-28. Partly built since, often to a newer spec; see below.
**Plan:** `docs/superpowers/plans/2026-10-28-growth-features-roadmap.md`
**Related mockup:** Marketing tab proposal on the design canvas (https://claude.ai/artifact/MEBWPWc5K1EiiB4NJMqXt5). This spec replaces that single Marketing tab with the six pieces below.

## Status (2026-12-04)

Checked against `main`. Several items shipped from later, narrower specs instead of this one.

| # | Item | State |
|---|---|---|
| 3 | Lead Sources & ROI | **Shipped**, from `2026-11-05-lead-sources-roi-design.md`. Includes `source_aliases`, `marketing_spend`, `roi.js` and the Spend sheet. |
| 2 | Referral Partners | **Shipped for Bayway**, to the Bayway Bot Engine doc rather than this design. `/bayway/partners` covers FUB realtors and agents from Arive loans, with `partner_profiles`, stages, classes and a funnel card. The MPG partners side (POS resellers, CPAs, software partners) and the `referral_partners` / `lead_referrals` tables here were not built. |
| 4 | Past-client retention | **Shipped for Bayway** as `/bayway/opportunities`: daily past-client picks, property matches (`past_client_property`) and the weekly PMMS rate (`pmms_weekly`, `pmms-refresh`). Not built: the MPG retention reasons (rate increase, statement review) and the `client_loans` CSV import. |
| 1 | Calendar marketing layer and post scheduler | **Not built.** |
| 5 | Outlook unreplied and flagged emails | **Not built.** Needs a Microsoft 365 app registration and consent (open question 5). |
| 6 | Integrations tab | **Not built.** Sync Status covers live status for the synced sources. |

## Scope

Six requests from Chandler, each sorted into **Fits now**, **Waits** (needs a prerequisite, an account, a paid feed or a decision) and **Doesn't fit** (belongs in another tool, or carries legal or privacy risk that outweighs the value).

1. Social post scheduler and campaigns in the Calendar tab
2. Referral Partners tab
3. Lead Sources & ROI card in Analytics
4. Past Client Retention tab
5. Outlook email sync: unreplied emails and tasks
6. Integrations tab

## What the data actually holds (checked 2026-10-28)

These checks change the plan, so they come first.

| Assumption | Reality |
|---|---|
| "Bayway referral partner field is synced" | Not synced. `fub.ts` maps `referral_partner: null` (a TODO). FUB raw has no referrer field; custom fields aren't requested (no `fields=allFields`). |
| "MPG Software_Referral field is synced" | The field syncs, but it's **blank on all 661 MPG leads**, and so are `Referrer` and `Agent_Referral_Group`. `Reseller` is `false` everywhere. |
| Realtors | **179 Bayway contacts have FUB stage `Realtors`**: the realtor partners already live in FUB, with `last_touch_at` / `last_activity_at`. `sourceTable` already excludes them from lead counts. |
| Lead sources | Bayway: Past Client 713, Realtor 180, Realtor Referral 13, Lendgo 19, Import 20, PrivateMortgageLeads 17, Lendingflow 12, MalachiDSCR 6, Facebook 3. MPG: Web Research 370, "Chandler"/"Chandler Atkinson" 21, INOWWI 3, META Advertising Campaign 1, PYE POS 1. |
| Closed deals and revenue | `deals` holds 7 open rows. There is no closed revenue per loan or merchant anywhere in the OS. Closed counts come from stages (`bayOutcome` / `mpgOutcome`). |
| Past clients | ~713 Bayway contacts with source Past Client (stage Nurture). **0 have a close date**; no loan amount, rate or loan type. 917 of the first 1,000 Bayway contacts have an address. |
| MPG retention signals | Zoho has `Rate_Increase_Recently`, `Current_Processor`, `Monthly_Volume_1` (blank), `Statement_Status`, `Email_Drip_Campaign`. No processing-volume feed. |
| Outlook | Calendar only, via published ICS feeds. No mail access. No Microsoft Graph app. |
| AI | No model is wired in. `contacts.ai_note` is reserved; the doc says an `ANTHROPIC_API_KEY` secret is deferred. |
| OS-owned writes | `work_items` (0041) set the pattern: per-user RLS (`user_id = auth.uid()`) for select/insert/update/delete, written straight from the browser. CRM writes go through `crm-action`. |

**Consequence:** partner ranking by "leads sent and deals closed" and past-client anniversaries can't run on synced data alone. Both need a link or an import the OS doesn't have yet (designed below).

## Cross-cutting decisions

- **Nav.** Add a **Grow** group with **Partners** and **Past clients**. Integrations becomes a tab inside Settings (next to Sync status), not a new nav link. Campaigns and posts live in Calendar; ROI lives in Analytics. Nav goes from 9 to 11 links.
- **Books.** Every new page follows the All / MPG / Bayway switch, like Pipeline and Contacts.
- **Storage.** New OS-owned tables use the `work_items` RLS pattern. Nothing new writes to FUB or Zoho except through `crm-action`.
- **Sending.** The OS doesn't send email or texts. FUB and Zoho send; the OS decides who and when, then hands off with a Call, Text or Copy step. The one exception is posting through Buffer (item 1, Waits).
- **Compliance (Bayway is a mortgage business):**
  - **RESPA Section 8.** Never track or calculate referral fees or "pay per referral" for mortgage partners. Co-marketing with realtors must split costs by actual use; the campaign record notes each party's share.
  - **Reg Z / MAP Rule trigger terms.** Mortgage ads that state a rate, payment, down payment or term need the full disclosures. Posts get an NMLS ID and Equal Housing check (item 1).
  - **TCPA.** Texting stays in FUB, which handles consent.
- **AI is one later switch.** Post drafts and email action extraction both need `ANTHROPIC_API_KEY` and Chandler's OK to send email text to the API. Every v1 feature below works without AI.

---

## 1. Calendar: marketing plan and social post scheduler

### Fits now (v1)

A **Marketing layer** on the Calendar page, toggled next to meetings ("Meetings · Marketing · Both").

- **Marketing items** with a type: `post`, `email`, `open_house`, `event` (mixers, chamber, seminars), `other`. Fields: book, title, date/time, status (`idea`, `draft`, `scheduled`, `done`, `skipped`), **source tag**, optional partner (co-hosted open house, joint post), notes, cost.
- **Week planner** (Mon–Sun columns) above or replacing the month grid when the Marketing layer is on. Drag to reschedule. Matches the "Campaigns" strip in the mockup.
- **Post composer** for `post` items:
  - Channels: LinkedIn, Facebook, Instagram, Google Business Profile, X.
  - A live character count for each channel.
  - One image upload (Supabase Storage).
  - **Copy text** and **Mark posted**, so it works with no API at all.
- **Compliance check** on Bayway posts, shown inline, warns but never blocks:
  - NMLS ID missing
  - Equal Housing wording or logo missing
  - Trigger terms found (rate %, APR, monthly payment, "$X down", loan term), with a note that full disclosures are required
  - Both NMLS IDs come from Settings.
- **Recurring slots:** "Market Monday", "Merchant tip Thursday" create a draft each week so the plan never starts blank.
- **Source tags feed ROI.** A source tag is a lead-source value (picked from existing FUB/Zoho sources, or a new one). Leads whose source matches show up under that source in item 3, and the item shows "[n] leads since". Spend entered on an item rolls into that source's monthly spend.
- **Ideas list.** An `idea` status with no date keeps a backlog. Seasonal prompts (first-time-buyer season, tax season for merchants, holiday hours) can be seeded as ideas.

### Waits

- **Auto-publish through Buffer.** Buffer's GraphQL API is open on every plan with a personal API key (announced May 2026), which fits a single-user OS: no third-party OAuth needed. Needs a Buffer account with channels connected. `scheduled` posts are pushed to Buffer, and status comes back as `done`. Phase 6.
- **AI post drafts** ("write this week's rate update for LinkedIn") once `ANTHROPIC_API_KEY` is approved. Drafts always land as `draft` for review because of the compliance rules.

### Doesn't fit

- Posting straight to the Meta, LinkedIn or Instagram APIs: app review, page tokens and per-platform rules for one user. Buffer covers it.
- Social analytics, engagement inbox and replies: Buffer's API keeps most of that UI-only; use Buffer or the platforms.
- Email blast sending: stays in FUB / Zoho. An `email` item is the plan and the reminder.

---

## 2. Referral Partners tab

### Fits now (v1)

**Who is a partner:**
- **Bayway:** contacts with FUB stage `Realtors` (179 today), read from `contacts`. Nothing to enter.
- **Everyone else** (builders, POS resellers, CPAs, attorneys, insurance agents, MPG software partners): a new `referral_partners` table. A partner can point at a synced contact (`contact_id`) or stand alone (name, company, phone, email).
- **Partner type** (`realtor`, `builder`, `pos_reseller`, `cpa`, `attorney`, `insurance`, `other`), **book**, and **tier** A / B / C.

**Linking leads to partners** (the missing piece). New table `lead_referrals (contact_id, partner_id, linked_at, how)`:
- **Link partner** button on the lead quick look, Workbench row menu and contact card (manual).
- **Auto-suggest:**
  - Bayway leads with source `Realtor` / `Realtor Referral` show "Which realtor?" with a type-ahead over partners.
  - Zoho leads with `Software_Referral` or `Referrer` filled are matched by name automatically, if those fields ever get filled.
- **Optional, after the Phase 0 check:** if Chandler creates a FUB custom field such as "Referring Partner", `fub-sync` requests custom fields and fills the link itself.

**Page layout** (from the mockup's partner card, expanded to a page):
- **Header stats:** active partners, partners due for a touch, leads referred (90 days), share of closed business from partners.
- **Leaderboard,** sortable:
  - partner, type, tier
  - leads sent, apps / qualified, closed: from linked leads' outcomes via `bayOutcome` / `mpgOutcome`, in a 90-day / 12-month / all window
  - last referral, last touch
  - a **"Due for a touch"** flag.
- **Touch cadence** by tier: A every 14 days, B 30, C 60, set in Settings. Last touch is the newer of synced activity (`last_activity_at`) and OS-logged touches.
- **Row actions:**
  - **Call** (`tel:`, as Workbench does).
  - **Log touch:** for a synced contact, `crm-action` logs a call or note in FUB / Zoho. For an OS-only partner, it goes to `partner_touches`. Touch types: call, text, coffee/lunch, event, gift, co-marketing, other.
- **Partner drawer:**
  - linked leads with stage chips
  - touch history
  - notes, birthday, business anniversary
  - their marketing items (from item 1).
- **Thank-you prompts:** when a linked lead reaches Application Received (Bayway), Qualified (MPG) or Closed, add a "Thank [partner]" work item to the Workbench (`work_items`, existing table).
- **Status update text:** a Copy button builds a short plain-text update on the partner's referrals (stage only, no loan details) to text or email from FUB.

**Growing new partners:**
- **Recruiting board:** stages Prospect → Met → Active → Top. Prospect sources include realtors met at open houses, CPAs from networking, POS resellers from MPG deals.
- **"New partners this month"** fills the existing Reports metric `new_referral_partners` automatically (a partner moving to Active), instead of typing it in.
- **Quiet partners:** Active partners with no referral in 6+ months get a "Re-engage" filter.

### Waits

- **Writing the lead→partner link back to FUB / Zoho** (a custom field). Needs the field to exist first (Phase 0). Phase 2b.
- **Partner co-branded Homebot digests:** a Homebot feature, if Chandler adopts Homebot (see item 4).

### Doesn't fit

- **Referral fee / payout tracking for Bayway partners (RESPA Section 8).** MPG reseller residual splits are legal but are accounting, not marketing; leave them to the processor or residual tool.
- **A partner-facing portal** (partners logging in to see loan status): privacy, GLBA and build cost. The Copy update covers it.

---

## 3. Lead Sources & ROI (Analytics card)

### Fits now (v1)

Replaces the "Lead sources" card on Analytics. Built on the existing `sourceTable`.

- **Columns per book.** Source, leads, contacted %, the book's progress columns (Bayway: App / estimate, App received; MPG: Qualified), **closed**, **revenue**, **spend**, **cost per lead**, **cost per close**.
- **Closed:**
  - Bayway: person stage Closed / Past Client, plus the board Closed column.
  - MPG: the closed stage, which needs mapping (open question 4).
  - New outcome `closed` for MPG in `mpgOutcome`.
- **Revenue:** there's no per-deal revenue in the data, so v1 uses **average revenue per close** for each book, typed once in Settings: Bayway average commission per loan, MPG first-year residual per merchant. Revenue = closed × average, labeled "est.". Real per-deal revenue waits.
- **Spend form:** a "Spend" button opens a month × source grid for the book: paid sources only (Lendgo, Lendingflow, PrivateMortgageLeads, Facebook, META Advertising Campaign…), plus a "Free source" toggle that hides a source from the grid. Stored in `marketing_spend (book, source, month, amount)`. Marketing items (item 1) with a cost add to their source's month.
- **Cost math:** spend in the window ÷ leads created in the window; spend ÷ closed. A source with no spend shows "—", not $0.
- **Source cleanup:** `source_aliases (book, raw, label)` merges raw values, e.g. "Chandler" + "Chandler Atkinson" → "Self-sourced", and "Realtor" + "Realtor Referral" → "Realtor referral". Edited inline from the card.
- **Window picker:** 30 / 90 / 180 days / 12 months.
- **KPI tiles** above the table: new leads, cost per lead, cost per close, partner share. Partner share needs item 2's links and shows "—" until links exist.

### Waits

- **Real revenue per closed loan or merchant:** needs an LOS or commission report import (item 4's loan import can carry a revenue column) or MPG residual data.
- **Speed to first contact by source** (from the research list): cheap once `first_note_at` / first activity is joined. Optional add-on in the same phase if time allows.

### Doesn't fit

- **Multi-touch attribution** (HubSpot style): leads carry one source, and there's no web-tracking pixel. Single-source is honest for this data.

---

## 4. Past Client Retention tab

Homebot's model (verified from its loan-officer pages): a monthly branded **Home Digest** with value, equity, market and refi / cash-out / sell / buy scenarios, plus **engagement alerts** when a client keeps looking at refi or buying tools. Other retention tools add bureau "trigger" alerts (credit inquiry, listed for sale).

### Fits now (v1)

**Who:**
- **Bayway:** contacts with source Past Client or stage Closed / Past Client (~713).
- **MPG:** merchants in a closed / won stage (mapping: open question 4).

**Loan import.** The OS has no close dates, so v1 adds `client_loans`:
- **Columns:** contact, close date, loan amount, rate, loan type, term, property address, revenue.
- **Import:** a **CSV import** from the LOS closed-loans report: match by email, then phone, then name, then confirm unmatched rows. One import back-fills history; after that, add rows as loans close.
- **Phase 0:** if FUB custom fields already hold close date / rate, sync those instead.

**This week's list.** One ranked list, every row with Call, Text (opens FUB) and Done:
- Home anniversaries (close date).
- Birthdays (FUB / Zoho birthday, if present; Phase 0 check).
- **Annual review due:** 12 months since the last review.
- **Touch due:** past clients past the cadence (default quarterly).
- **Refi watch:** rate − current 30-yr rate ≥ threshold (default 0.75 pt). The current rate comes from Freddie Mac's weekly PMMS through FRED (series `MORTGAGE30US`), a free API key.
- **Rate-type watch:** ARMs nearing first reset; FHA loans that could drop MIP by refinancing to conventional. Needs loan type and term from the import.
- **MPG:**
  - `Rate_Increase_Recently = true`: re-price before they shop.
  - **Statement review due:** 12 months since the last one.
  - Merchant anniversaries.

**Marking contacts done.** Done logs the touch through `crm-action`, and feeds the Reports metric `past_client_touches` automatically.

**Review request.** After an anniversary or a fresh close, a Copy button builds a review ask with Chandler's Google review link (Settings).

**Homebot without building Homebot.** If Chandler subscribes to Homebot, its FUB integration writes engagement events into FUB. The OS already syncs FUB activity, so an **"Engaged this week"** section lists past clients whose latest activity came from Homebot, highest intent first. No new API.

### Waits

- **Equity estimates in the OS:** needs a home-value API (RentCast AVM, low-cost with a free tier; ATTOM, paid) against the 917 addresses. Phase 6, and only if Chandler doesn't use Homebot, since Homebot already does this.
- **Real revenue per loan** in ROI: from the same import's revenue column.
- **MPG processing-drop alerts:** need processor or residual data (Merchant Central / processor portal export).

### Doesn't fit

- **Building the monthly digest emails ourselves:** sending email at scale, deliverability, and home-value data licensing. Use Homebot (or the CRM's drips) and read the signals.
- **Credit-inquiry / listing trigger alerts** (MonitorBase style): paid credit-bureau data under FCRA permissible-purpose rules. Vendor product only.

---

## 5. Outlook email sync: unreplied and to-do emails

### Fits (after Microsoft setup; Phase 5)

**Access.** Microsoft Graph, delegated permission:
- **Scopes:** `Mail.ReadBasic` + `offline_access` for v1. ReadBasic gives sender, recipients, subject, times, conversation and flag. It doesn't give the body, which keeps v1 privacy-light.
- **Mailboxes:** both, MPG and Bayway. Open question 5: same tenant? Is admin consent needed?
- **Tokens:** refresh tokens stored server-side (Supabase Vault), the same idea as `oauth_token_cache` (0039).

**Sync.** Edge function `outlook-mail-sync` runs every 15 minutes (pg_cron, like `outlook-sync`):
- reads Inbox and Sent Items for the last 14 days
- stores message metadata in `email_threads (mailbox, conversation_id, last_inbound_at, last_outbound_at, from_email, from_name, subject, flag_status, contact_id, partner_id)`.

**Unreplied rule (no AI):**
- A thread is unreplied when its last message is inbound, the sender isn't Chandler, and it's older than 4 business hours.
- Skipped: `noreply`/`no-reply`, newsletter or notification domains (editable mute list), and senders Chandler never replied to before.
- **Priority** when the sender matches a contact, partner or past client (email match), or the thread is flagged.

**Where it shows:**
- **Workbench:** a third lane group, "Emails to answer", with an "Open in Outlook" deep link (`webLink`), **Create task** (`work_items`) and **Dismiss**.
- **Overview:** an alert tile with the count.
- **Flagged emails** become to-dos automatically: a flagged message shows as a work item until it's unflagged or completed in Outlook.

**Partner touches:** an email exchange with a partner counts as a touch (item 2).

### Waits

- **AI task extraction** ("send the appraisal by Friday" → a task with a due date) and thread summaries. Needs `Mail.Read` (body), `ANTHROPIC_API_KEY`, and Chandler's OK to send email text to the model.
- **Calendar through Graph instead of ICS:** fixes canceled-meeting handling at the source and adds attendees. Optional once Graph is connected.

### Doesn't fit

- **Replying or sending from the OS.** Outlook stays the mail client.
- **Storing full email bodies** in the OS database in v1.

---

## 6. Integrations tab (Settings → Integrations)

One card per integration, with what it powers, status (Connected / Not connected / Error, plus last sync from `sync_log`), and a setup link. Secrets are set with `supabase secrets set` per the setup docs. The page never takes API keys in a browser form. The only in-page **Connect** button is Microsoft 365 (OAuth).

| Integration | Powers | When |
|---|---|---|
| Follow Up Boss | Bayway leads, activity, tasks, write-back | Live |
| Zoho CRM | MPG leads, activity, tasks, write-back | Live |
| Outlook calendars (ICS) | Calendar, Today's events | Live |
| Google Sheets (borrower docs) | Docs status | Live |
| Microsoft 365 (Graph) | Unreplied emails, flagged-email tasks; later, calendar | Phase 5 |
| FRED (Freddie Mac PMMS) | Refi watch current rate | Phase 4 |
| Homebot (through FUB) | "Engaged this week" past clients | Phase 4, if subscribed |
| Buffer | Auto-publish scheduled posts | Phase 6 |
| Anthropic API | Post drafts, email action items, AI lead notes | Phase 6, on approval |
| RentCast (home values) | Equity estimates | Phase 6, only without Homebot |
| LOS (name TBD) | Closed loans: close date, rate, revenue | CSV now; API later if the LOS has one |

**Not suggested** (low value here, or duplicates FUB / Zoho / Outlook): Zapier / Make catch-all, Twilio, Calendly, Mailchimp, Google Ads / Meta Ads APIs, Slack, Google Business Profile API (needs approval; a review link covers it), processor APIs (no single processor, per-ISO access).

---

## Open questions (Phase 0, answer before building)

1. **FUB custom fields:** do any exist for closing date, interest rate, loan type, birthday or referring partner? (We'll list them with one API call to `/v1/customFields`.) If yes, sync them, which shrinks the CSV import.
2. **Which LOS does Bayway use** (Arive, LendingPad, Encompass…), and can it export a closed-loans CSV with close date, rate, amount, type and term?
3. **Who are the MPG partners today** (software and POS resellers, ISOs, CPAs)? Is a short list enough to seed `referral_partners`?
4. **Which MPG stage means "signed merchant"?** None of the current stages (Initial lead, Open, Pending…) is clearly "won".
5. **Microsoft 365:** are both mailboxes in one tenant? Can Chandler grant admin consent for an app registration?
6. **Social channels and Buffer:** which channels (LinkedIn, Facebook, Instagram, GBP)? OK to open a Buffer account later?
7. **AI:** OK to add `ANTHROPIC_API_KEY` and send post prompts and, later, email text to the Claude API?
8. **Homebot:** already subscribed, or considering it? That decides between "read Homebot via FUB" and "build equity estimates".
9. **Average revenue per close** for each book, for ROI v1.
