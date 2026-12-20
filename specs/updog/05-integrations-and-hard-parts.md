# 05: Integrations and hard parts

Phase 5 of the Updog study. For each outside service, this file covers:
- how Updog uses it (OBSERVED or INFERRED);
- whether it has an API;
- what it costs;
- the compliance rules it touches (TCPA, A2P 10DLC, CAN-SPAM and others);
- what Sales OS should do, usually something cheaper.

The last part covers the hard parts: texting from the LO's own iPhone number, sending email, and keeping MPG and the syncs safe.

**Sources.** Updog MCP reads (`updog_mac_status`, `updog_phoneburner_status`, `updog_help_guides_search`, `updog_email_status`), Updog screens, Sales OS docs, and web searches on 2026-12-19 (listed at the end). Prices are from third-party sites unless the vendor's own page is cited, so **confirm them before buying**.

**Not legal advice.** Compliance notes say what the rules generally require and where questions are open. Bayway's compliance officer or counsel should sign off on anything marked **⚖ ask compliance**.

---

## Summary

| Service | Updog uses it for | API? | Cost (est.) | Sales OS recommendation |
|---|---|---|---|---|
| **ARIVE** | Loan and lead sync, milestones, moving a loan forward | Yes: per-user "Direct API Integration" keys; docs not public | $0 extra (comes with ARIVE) | **v1** CSV (done). **v1.5** Zapier bridge for milestone events. **v2** direct API, read-only, once ARIVE shares the docs |
| **Zapier** | Updog as a Zapier app (leads in; new lead and funded events out) | Yes | ~$20–30/mo (Professional, 750 tasks) | Use only as the ARIVE → Sales OS bridge in v1.5 |
| **Google / Outlook calendar** | Two-way calendar on My Day; events written back | Yes | $0 | **Already built** (Outlook ICS read, `gcal-push`). Extend the push to call blocks |
| **PhoneBurner** | Dial a call block in PhoneBurner; calls logged back with recordings | Yes (Professional and up) | ~$140–215 per user per month | **Skip.** Sales OS has its own Power Dialer |
| **RETR** | LO recruiting data and inbox | Yes, as a data layer; pricing unpublished | ~$174–199/mo | **Skip.** Recruiting was dropped in Phase 1 |
| **Handwrytten** | Handwritten cards ($4.95 each in Updog, first 3 free) | Yes, on paid plans | ~$3.75/card retail; API on plans ~$200–250/mo | **v1** manual: order on Handwrytten's site, log in Sales OS. API only if more than about 40 cards a month |
| **DogBot / iPhone** | Texts from the LO's own number through Messages | No public API (Updog's own apps) | Included in Updog Pro | **v1** `sms:` links. **v2** an iPhone Shortcuts relay we build ourselves (no Mac needed) |
| **Email sending** | Updog's own sending service with warm-up, allowances and reports | n/a | Included in Updog | **v1** Outlook drafts. **v2** Postmark or Resend on a domain Bayway approves ⚖ |

---

## 1. ARIVE

### How Updog does it (OBSERVED [mcp:help_guides_search "integrations-arive", "arive-find-keys"])
- **Who connects.** Updog connects with **Just me**, **My branch** or **My company** keys:
  - Personal keys are in ARIVE **User Settings › API Integrations**.
  - Branch keys are in Branch Settings, and company keys are in Company Settings.
- **The keys.** A key set is a **Client ID, Secret Key and API Key**.
  - The **Direct API Integration** tab gives full sync, documents included.
  - The **Zapier** tab gives a lesser sync without documents. Updog's staff connect Zapier keys by hand.
  - If the Direct tab is empty, **Generate Credentials** turns keys on in a few minutes.
  - **Never press Re-Generate** on keys that something already uses. It breaks that integration.
- **Matching.** People are matched to the LO by the email used to sign in to ARIVE.
- **Sync speed.** Pro syncs within minutes during the workday. Otherwise it's hourly.
- **Writes back to ARIVE.** Updog can move a loan forward one status, set key dates, set agents and co-borrowers, and update some fields. ARIVE's own rules can refuse a change. [mcp:pipeline_loan_status_move, loan_*_set]

### API
- **Exists:** yes, per user. ARIVE's support site and a third-party CRM's guide (Bonzo) confirm the Client ID / API Key / Secret Key / ARIVE email setup under Integrations in User, Branch or Company settings.
- **Docs:** no public developer docs were found. **Open question: ask ARIVE support for the Direct API docs and terms of use.**

### Cost
None beyond ARIVE (INFERRED: no API fee was found). Zapier costs extra if used.

### Compliance
- **GLBA.** ARIVE data is consumer financial information. Sales OS already holds the CSV import, so the risk is not new, but two rules apply:
  - **Strip sensitive columns before storing `raw`.** The import keeps the whole CSV row in `loans.raw`. Add a denylist (SSN, DOB, credit score, income, assets, account numbers) so those never land in Supabase even if the saved report gains such columns.
  - Owner-only RLS, which the proposed tables already use.
- **Bayway policy.** Pulling LOS data into a personal tool may need Bayway's OK. **⚖ ask compliance** before turning on any automatic sync. The CSV the LO exports by hand is the status quo.
- **Write-back.** Not proposed. Moving loans in ARIVE from Sales OS would change the system of record, which ARIVE's rules and Bayway's processes govern.

### Sales OS plan
| Stage | What | Work |
|---|---|---|
| v1 (exists) | CSV upload on the Loans page | Add the optional milestone date headers and `loan_milestones` (`03-workflows.md` §4), plus the `raw` denylist |
| v1.5 | **Zapier bridge.** A Zap on ARIVE's Zapier app ("loan status changed", INFERRED trigger; check in Zapier) posts to a new edge function `arive-hook`. The function writes `loan_milestones` (`source='zapier'`) and updates `loans.status_key` | 1 edge function with a shared-secret header, no new tables. Zapier ~$20–30/mo |
| v2 | **Direct API, read-only.** Personal keys in Supabase secrets. An `arive-sync` edge function runs every 15 minutes on weekdays and reuses the same mapper as the CSV (`ariveImport.js` logic moved to `_shared`) | Needs the ARIVE docs. Keys never go to the browser |

**Key handling.** Generate a **new** key set for Sales OS, and never reuse or re-generate the one Updog uses, if Updog stays connected. Keep keys only in Supabase secrets.

---

## 2. Zapier

- **Updog** (OBSERVED [help "integrations-zapier"]):
  - Updog is an invite-only Zapier app. Through it Zapier can add and change contacts, leads, tags, tasks, notes and activities, start journeys, and move a loan forward in ARIVE.
  - It **can't send email, texts or cards**.
- **API:** yes (Zapier platform). **Cost:** Professional ~$19.99/mo yearly or $29.99 monthly, 750 tasks/month. Going over switches to pay-per-task.
- **Compliance:** Zapier becomes a processor of borrower data, a GLBA vendor-oversight point. **⚖ ask compliance** whether Bayway allows it.
- **Cheaper alternative:** Make is available as a connector in this workspace and is usually cheaper per operation (pricing not verified). Or skip both and wait for the direct ARIVE API. **Recommendation:** use Zapier only if ARIVE's Zapier app has the status trigger and the direct API docs don't come through.

---

## 3. Google and Outlook calendar

- **Updog** (OBSERVED [help "integrations-google-calendar"]):
  - Connects Google *or* Outlook with OAuth.
  - Its events go to the main calendar, and the calendar's events show on My Day.
  - Switching providers re-sends invites.
- **Sales OS already has:**
  - `outlook-sync`: reads two Outlook calendars through published ICS feeds (`phase8-outlook-setup.md`).
  - `gcal-push`: writes Sales OS events one way to a Google calendar every 5 minutes. Outlook subscribes to that calendar (`phase-gcal-push-setup.md`).
  - So there is no Graph OAuth and no Azure app.
- **API / cost:** Google Calendar API and ICS are free.
- **Compliance:** none special. Event titles hold names, so keep titles to "Call · first name + last initial" in pushed events. **Decided 2026-12-19:** the LO chose first name + last initial for all pushed titles, a change to `gcal-push` in M3.
- **Sales OS plan:** ADD `call_blocks` to `gcal-push` as one event per block ("Call block · Past clients · 15"). Nothing else.

---

## 4. PhoneBurner

- **Updog** (OBSERVED [help "integrations-phoneburner", "phoneburner-dial"; mcp:phoneburner_status]):
  - OAuth connect, on PhoneBurner's Professional or Premium plan only.
  - **Dial in PhoneBurner** sends a call block, a Power Hour or up to 100 contacts.
  - Calls are logged when they end. Chosen results count as "meeting scheduled".
  - Recordings can be copied into Updog.
- **API:** yes, the "Open API" on Professional and up. Webhooks weren't confirmed.
- **Cost:** about $140 (yearly) to $165 (monthly) per user per month for Standard. Professional is ~$195 monthly. Premium is ~$183 yearly / $215 monthly.
- **Compliance:**
  - Under *Facebook v. Duguid* (2021), a power dialer that dials numbers from a list one at a time is generally not an autodialer (ATDS).
  - **Voicemail drop and ringless voicemail are prerecorded messages.** They need prior express consent (written, for marketing).
  - Call recording needs notice. Texas is a one-party-consent state, but callers in all-party states (for example California) need everyone's consent.
- **Sales OS plan:** **Skip.** Sales OS has its own Power Dialer (`power-dialer-setup.md`) with `tel:` calls and outcome logging through `crm-action`. If one-click dialing is ever wanted, add a softphone later. PhoneBurner adds ~$2,000 a year for little gain.

---

## 5. RETR

- **Updog:** an RETR inbox on Contacts and Recruits; pending RETR contacts can be dismissed [ui:/contacts "RETR Inbox"; mcp:retr_pending_*]. `updog_retr_contact_sync_stats` is classed as a write, so it wasn't called.
- **API:** described as API-first. API pricing isn't published. Total Expert and others integrate with it.
- **Cost:** about $199/mo (from a competitor's page), or $174/mo for brokers with an NMLS number (RETR's help center).
- **Compliance:** recruiting outreach to other LOs is B2B. It isn't consumer TCPA, but cold texting their cell numbers still is.
- **Sales OS plan:** **Skip** (recruiting was dropped in Phase 1). If agent prospecting data is ever wanted, RETR's agent production data could feed `partner_profiles` prospects, as a v3 idea.

---

## 6. Handwrytten (cards)

- **Updog** (OBSERVED [ui:/cards; help "journeys-card-step"; mcp:cards_*]):
  - 13 designs at **$4.95 a card**, with the first 3 free.
  - Handwriting style and card colors are set in Settings.
  - A journey card step either orders on its own (charged to the card on file) or waits for review. A contact with no address waits until one is added.
- **API:** Handwrytten has a public API. Third-party listings tie API access to paid plans (one lists **Core ~$249/mo, $2.49/card, API included**; Gold ~$200/mo at $1.19/card).
- **Cost without a plan:** about $3.75/card retail plus postage.
- **Compliance:**
  - Physical mail, so CAN-SPAM and TCPA don't apply.
  - **RESPA §8.** Cards are fine, but **gifts to real estate agents** tied to referrals can be a "thing of value" for referrals. Updog's *Just funded* journey sends gifts and hoodies, including to agents. **Sales OS leaves gift steps out** (`03-workflows.md` §7). **⚖ ask compliance** before any agent gift.
- **Sales OS plan:**
  - **v1:** a card draft in Sales OS, then **Order** opens Handwrytten's site with the message copied. The LO marks it ordered, and Sales OS logs a 4-point activity.
  - Break-even is at about **40 cards/month**. A plan (~$200+) only pays off past that, because a plan's per-card saving is about $2.50 against $3.75.
  - **v2**, if past break-even: the API on a plan, through an edge function `cards-order`, with webhook or poll for status.
  - Cheaper still: a pack of real cards and a stamp, as a "Write a card" to-do ($0 software).

---

## 7. Texting from the LO's own number (DogBot and the iPhone app)

This is the main hard part, because **the LO texts from a personal iPhone through iMessage and SMS today.**

### 7.1 How Updog does it
OBSERVED from [help "texts-set-up-mac", "texts-sending-number", "texts-hands-free", "texts-group-texts", "texts-page", "contacts-bulk-text"; mcp:mac_status]. The mechanism itself is INFERRED where marked.

**Three senders**, used in this order:

| Sender | How it works | Limits |
|---|---|---|
| **iPhone app + Shortcut** ("hands-free") | The Updog iPhone app installs a Shortcuts shortcut ("Updog Texts") with an automation. Updog pushes a notification, the automation wakes, and it sends waiting texts through Messages from the phone's own number. Works while locked. Needs **iOS 27**. Setup takes about 3 minutes and ends with a test text. If the phone stops answering, the Texts page turns amber and a daily email and notification go out. | Group texts only send from the iPhone. Texts with a picture wait to be sent by hand. |
| **DogBot (Mac)** | A Mac app, a `.dmg` **downloaded from Updog's own file storage, not the App Store**. It signs in to Updog and sends through **Messages on the Mac**, from whatever number Messages uses for new conversations. | `dailyLimit` 60, `pacingSeconds` 5 [mcp:mac_status]. One-person texts only. The Mac must stay awake ("Keep this Mac awake"; a MacBook needs its lid open and power). |
| **Manual** (Android, or no setup) | Texts wait under Needs attention. The LO taps **Open in Messages** and presses Send, then confirms in Updog that it went. | none |

**Details:**
- **Which number.** Messages picks it. With two lines, the LO sets "Start new conversations from" on the Mac and the Default Voice Line on the iPhone. A person keeps getting texts from the number last used with them.
- **SMS to Android phones** goes *through the iPhone* (Text Message Forwarding). INFERRED from "texts to Android phones go through the iPhone".
- **Reading replies.** DogBot's "Copy my texts" copies Messages history into Updog. It needs macOS **Full Disk Access**, which INFERRED means it reads the local Messages database. That is how Updog sees replies and pauses journeys on a reply.
- **Sending mechanism** (INFERRED, not shown by Updog): AppleScript or Apple Events driving Messages.app on the Mac, and the Shortcuts "Send Message" action on the iPhone. Both are the usual ways to automate Messages. Neither is an Apple business messaging API.
- **Guards:** quiet hours by the client's state ("a client in a state that doesn't allow texts in the evening"), STOP and do-not-contact refusal, at most 50 waiting, and drop after 3 days.

### 7.2 Compliance (⚖ ask compliance on all of this)
- **A2P 10DLC does not apply to iMessage.** 10DLC is carrier registration for business SMS sent *through a messaging provider* on a 10-digit number.
  - Texts sent from a personal iPhone are, technically, person-to-person traffic.
  - **But** automated bulk sending from a consumer line is what carriers' P2P rules don't allow. Carriers can filter or block a consumer number that sends high-volume, templated SMS (the Android-bound texts).
  - Apple can also flag an Apple ID for spam-like iMessage volume.
  - **Keep volume low** (Updog caps at 60 a day) and keep messages one-to-one and personal.
- **TCPA autodialer rule:** after *Duguid*, sending from a list stored in an app is generally not an ATDS, because no random or sequential number generator is used. Low risk.
- **TCPA / National Do Not Call:**
  - Marketing texts to numbers on the National DNC list need **prior express invitation or permission**, or an **established business relationship**: 18 months after a transaction, 3 months after an inquiry. The FCC confirmed DNC protection covers texts.
  - Calling hours are **8 AM–9 PM** recipient local time for solicitations.
  - Loan status texts to a current borrower are informational and relationship-based. Low risk.
  - Refi, holiday and "checking in" marketing to past clients older than 18 months is the risky case.
- **FCC one-to-one consent rule:** vacated by the 11th Circuit in January 2025 (*Insurance Marketing Coalition v. FCC*), so it does not apply. ⚖ confirm current status.
- **Texas SB 140** (in effect 2025-09-01):
  - Brings **marketing texts** under the Texas telephone solicitation law.
  - A seller must register with the Secretary of State: **$10,000 security** + $200 per location, unless exempt.
  - Exemptions include businesses regulated under other laws. Whether a **licensed mortgage company or its LO** is exempt was **not confirmed** by any source found.
  - **⚖ ask compliance (top priority)** before any automated *marketing* text to Texas numbers.
- **Other state laws** (Florida FTSA, Oklahoma and others) add consent, quiet-hour and frequency limits for marketing texts. Apply a strict default: 8 AM–8 PM local, no more than 3 marketing texts in 24 hours.
- **STOP handling:** honor STOP, UNSUBSCRIBE, QUIT, END and CANCEL. Updog refuses texts to anyone who replied STOP. Sales OS needs the same (`contact_extras.no_text`).
- **Recordkeeping:** keep what was sent, when, and on what consent basis (`text_outbox` + `activities`).

**Practical rule for Sales OS:**
- Automatic texts are **only transactional or relationship texts**: loan status updates, application received, "I just emailed your update", closing-day logistics.
- Marketing-type texts (refi pitch, holidays, past-client check-ins after 18 months) stay **drafts the LO sends by hand**, at least until compliance answers the Texas question.

### 7.3 Options for Sales OS

| Option | How | Cost | Sees replies? | Needs a Mac? | Risk |
|---|---|---|---|---|---|
| **A. `sms:` links (v1)** | Today's Text button opens Messages with the body filled in. The LO presses Send, then Log text. | $0 | No | No | Lowest. A human sends each one. |
| **B. iPhone Shortcuts relay (v2, recommended)** | A shared Shortcut plus a personal automation (time of day, hourly 9–5 weekdays, "Run immediately"). It fetches waiting texts from a Sales OS endpoint (`text-outbox-pull`, device token), loops **Send Message**, then posts back sent IDs. A second automation, "When I get a message containing STOP", posts the sender to `text-inbound` to set `no_text`. | $0 | STOP only (INFERRED: the Message trigger needs a sender or content filter, so general replies aren't captured) | **No** (fits a Windows PC + iPhone) | Low–medium. iOS may ask to confirm sends on some versions (needs testing). Stops working if Apple changes Shortcuts permissions. |
| **C. Mac relay (DogBot-like)** | A small script on an always-on Mac (launchd). It polls `text_outbox`, sends with AppleScript through Messages, and reads `~/Library/Messages/chat.db` (Full Disk Access) for replies. | $0 + a Mac (~$600 Mac mini if none) | **Yes, all replies** | Yes | Medium. macOS updates can break the AppleScript. Account flagging if pacing is ignored. |
| **D. iMessage business API** (e.g. Sendblue, Linq) | A provider-hosted number sends blue bubbles through an API | Not verified (typically $100+/mo) | Yes | No | **A new number**, not the LO's own, which defeats the point |
| **E. 10DLC SMS line** (Twilio sole proprietor; or FUB texting) | A registered business number | Twilio: ~$4 brand + $15 vetting once, $2/mo + carrier fees per message. FUB texting: check the plan. | Yes | No | Fully compliant path, but a **new number**. FUB texting would also log into FUB automatically. |

**Recommendation:**
- **v1 = A.**
- **v2 = B**, if a one-week test on the LO's iPhone shows sends run without a tap.
- **C is dropped:** the LO has an iPhone and no Mac (2026-12-19).
- Revisit **E** (especially FUB texting, already paid for) if volume grows or compliance prefers a registered line.

**Security for B/C:**
- The device token is a long random secret stored in Supabase as a hash.
- The `text-outbox-pull` endpoint returns only `waiting` texts for the owner, with no other data. Texts are marked `sending` on pull and `sent` on post-back. Rate limit: at most 60 a day, 5–10 seconds apart (enforced on the server by handing out one batch an hour).
- No Updog download is used. Updog's DogBot runs only with Updog.

---

## 8. Email sending (the open question from Phases 3–4)

### How Updog does it (OBSERVED [mcp:email_status, email_send_projection, email_weekly_report; ui:/email/loan-updates])
- Its own sending service. Readiness needs a sender, a licensed company name and a mailing address in the footer.
- **Allowances:** 2,500 custom sends/month, 2,500 enrolled people, 10,000 managed sends per period, 20 test sends a day.
- **Warm-up:** the daily limit rises after each clean day, up to 850 a day. Loan status updates don't count against it.
- **Reports:** a weekly report on Sunday at 6 PM with opens, clicks, unsubscribes, spam reports and bounces.
- **Consent:** evidence logged per address (existing relationship, verbal, written, web form, documented import).

### Rules that apply
- **CAN-SPAM** (commercial email: programs, broadcasts, refi offers):
  - accurate From and subject lines;
  - identified as an ad where it is one;
  - a **valid postal address**;
  - a **working opt-out** honored within 10 business days;
  - responsibility stays with Bayway even when a vendor sends.
- **Transactional or relationship messages** (loan status updates, weekly client updates about their own loan) are largely exempt, but must not be misleading.
- **Mailbox providers:**
  - Google and Yahoo require SPF + DKIM + DMARC for bulk senders (~5,000+ a day to Gmail), **one-click unsubscribe on marketing mail**, and a spam rate under 0.3%.
  - Microsoft now expects SPF, DKIM and DMARC alignment from bulk senders too.
  - Sales OS volume is far below 5,000 a day, but authentication is still needed to land in inboxes.
- **Mortgage advertising:** marketing emails are advertising, so the **company name and NMLS IDs** (company and LO) must appear (SAFE Act / Texas SML practice), along with any Bayway-required disclosures. **⚖ ask compliance** whether Bayway must pre-approve templates and the sending platform.
- **GLBA vendor oversight:** the email vendor sees names, emails and loan milestones. **⚖ ask compliance** for vendor approval.

### Options

| Option | From address | Cost | Fit |
|---|---|---|---|
| **1. Outlook drafts** (Drafts flow today) | The LO's real Bayway mailbox | $0 | **v1 for everything.** Each email is a click, which is fine at about 20 a day |
| 2. Gmail app password (briefing path) | A personal Gmail | $0 | **No** for client mail: wrong domain, looks unrelated to Bayway |
| 3. Microsoft Graph `sendMail` from the Bayway mailbox | Real mailbox | $0 | Best result, but needs Bayway IT to register an app and give admin consent. **Ask Bayway IT** |
| 4. **Postmark** (~$15/mo for 10k, broadcast stream included) or **Resend** (~$20/mo for 50k) | A subdomain Bayway approves, e.g. `mail.<bayway-domain>`, with SPF/DKIM/DMARC records added by whoever controls DNS | $15–20/mo | **v2** for status updates, weekly updates and programs, once DNS and compliance approve |
| 5. Brevo (connector already in this workspace) | Same domain needs | Free tier ~300/day (not verified) | Fine for broadcasts and programs. Its marketing UI duplicates Outreach |

**Recommendation:**
- v1 = **Outlook drafts**.
- Ask Bayway IT about **Graph** first: real mailbox, best deliverability, $0.
- If IT says no, use **Postmark** on a Bayway-approved subdomain.
- Keep marketing (programs, broadcasts) **off** until compliance approves the templates and the sender.

---

## 9. Ask-your-book (AI)

- **Updog:** Ask Updog with a daily budget; actions need confirmation.
- **Sales OS:** use the Claude API, latest model per `claude-api` guidance at build time. Tools are read-only views; writes become `crm_actions` for the LO to confirm.
- **Cost:** usage-based. At about 30 questions a day, a few dollars a month (INFERRED).
- **Compliance:**
  - Bayway's 2026-11-16 answer allows names, amounts and dates.
  - **Never send SSN, DOB or credit data** (the same denylist as §1).
  - ⚖ confirm.

---

## 10. Keeping MPG and the syncs safe

| Risk | Guard |
|---|---|
| New tables break MPG pages | Every new table has `business_id` with the existing `check (business_id in ('bay','mpg'))`, defaulting to `'bay'`. MPG views never read them. The All / MPG / Bayway filter reads `business_id` as it does today. |
| FUB sync overwrites, or is overwritten | Sales OS writes to FUB **only through `crm-action`**, with CA-prefixed notes and tags (existing rule). Journeys and updates add **notes and CA tags only**, never stages, except the existing 5-try stop. No new FUB custom fields (they aren't available, per the Duet spec). |
| Zoho sync affected | Nothing in Phases 3–5 writes to Zoho. MPG keeps its flows. The points ring hides for MPG. |
| Two systems texting or emailing the same person | If Updog stays on during the move, turn off its status updates, journeys and programs before turning on Sales OS's. Never run both. The same goes for ARIVE's own milestone emails (Updog asks for this too). |
| ARIVE keys broken | Sales OS uses its **own** key set. Never Re-Generate shared keys. |
| Queue overload | Crowded-day guard (more than 25 journey steps a day) and batching in Today. |
| Cron cost and timeouts | New jobs follow the `private.invoke_edge()` pattern with `CRON_SECRET`, log to `sync_log`, and show on Sync Status. |

---

## 11. Open questions

The LO answered several of these on 2026-12-19; see `07-final-checks.md` §3. Still open: 1, 2, 3, 5 (compliance and IT, which the LO is asking), 4 (the LO is contacting ARIVE), 6 (the iOS version, settled by the one-week test before v2) and 8.

1. **⚖ Texas SB 140:** is Bayway or the LO exempt from telephone-solicitation registration for marketing texts? This blocks automated marketing texts.
2. **⚖ Email:** does Bayway require pre-approval of marketing templates and of the sending platform? Required disclosures in the footer?
3. **Bayway IT:** can Sales OS send through Microsoft Graph from the Bayway mailbox, or can a sending subdomain get SPF/DKIM/DMARC records?
4. **ARIVE:** will ARIVE share Direct API docs for personal keys? Does ARIVE's Zapier app have a "loan status changed" trigger?
5. **⚖ GLBA:** may borrower data flow through Zapier, Postmark or Handwrytten? Is a vendor review needed?
6. **iPhone:** which iOS version? Does a personal automation's Send Message run without a tap? This needs a one-week test.
7. ~~**Mac**~~ **Answered:** no Mac, so option C is dropped.
8. **FUB texting:** is it included in Bayway's FUB plan, and would the LO accept a second number?
9. ~~**RESPA**~~ **Answered:** cards to agents are fine; no gifts.
10. ~~**Card volume**~~ **Answered:** under 10 a month, so cards stay manual and the API is skipped.

## Sources (web, 2026-12-19)
- ARIVE user settings and integrations: https://support.arive.com/support/solutions/articles/61000285361-user-settings · https://support.getbonzo.com/hc/en-us/articles/21542576428946-Integrations-LOS
- Handwrytten pricing (third party): https://toolradar.com/tools/handwrytten/pricing · https://simplynoted.com/blogs/news/handwritten-note-service-cost-pricing-guide-2026 · https://pricingsaas.com/companies/handwrytten
- PhoneBurner pricing: https://www.phoneburner.com/pricing · https://aloware.com/blog/phoneburner-pricing
- RETR pricing: https://kb.retr.app/how-much-does-retr-cost · https://homebot.ai/vs/homebot-vs-retr
- iMessage automation: https://www.sendblue.com/blog/send-imessage-programmatically · https://linqapp.com/blog/send-imessage-programmatically
- Twilio 10DLC fees: https://support.twilio.com/hc/en-us/articles/1260803965530 · https://www.twilio.com/docs/messaging/compliance/a2p-10dlc/direct-sole-proprietor-registration-overview-new%20experience
- Texas SB 140: https://www.morganlewis.com/pubs/2025/09/texas-telephone-solicitation-law-now-covers-text-messages · https://www.jw.com/news/insights-texas-tcpa-sb-140/ · https://www.kelleydrye.com/viewpoints/blogs/ad-law-access/texas-mini-tcpa-law-faqs-for-marketing-texts
- Email services: https://postmarkapp.com/compare/resend-alternative · https://automationatlas.io/answers/postmark-pricing-explained-2026/
- Zapier pricing: https://zapier.com/pricing
- Bulk sender rules: https://support.google.com/a/answer/14229414 · https://learn.microsoft.com/dynamics365/customer-insights/journeys/requirements-for-bulk-senders
