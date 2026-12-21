# Screen 9: Outreach (Updog Email Campaigns hub)

**Sales OS home:** new, **More › Outreach** (`/outreach`), Bayway only. Review rows land in **Today**. Workflows are in `03-workflows.md` §5, §6, §8 and §9.
**Screenshot:** `img/updog-loan-updates-blurred.jpg`

## What Updog shows (OBSERVED [ui:/email/loan-updates 2026-12-19] unless marked)
- **Tabs:** Overview, My campaigns, Managed Marketing, Sign-up page, Loan status updates, Partner updates, Client updates, Marketing Consent, Settings. Plus **New campaign**.
- **Loan status updates page:**
  - On/off status and a one-line purpose.
  - A **readiness list** in yellow: sender setup, licensed company name, mailing address. Each item has a button to fix it.
  - **When a loan reaches a milestone:** Send automatically, or Wait for me ("dropped after 7 days if nobody sends it").
  - **Who gets which update:** the milestone × recipient matrix [mcp:loan_updates_get].
  - Optional texts.
- **Partner updates and Client updates:** day, time, wording with defaults, and the last 8 weeks of sent and opened [mcp:partner_updates_get, client_updates_get].

## Sales OS layout

**Tabs:** Status updates · Weekly updates · Programs · Broadcasts · Consent · Sender.

**Sender gate.** Until the sender in `05-integrations-and-hard-parts.md` is set up, every tab shows a top banner: "Email sending isn't set up. Drafts open in Outlook for now."

### Status updates tab
- **Readiness list:** sender ✓/✗, company name and NMLS in the footer ✓/✗, mailing address ✓/✗.
- **Send mode:** **Review first** (default) / Send automatically. Automatic is locked until 4 weeks of reviewed sends.
- **Matrix:** milestones down the side, roles across the top (Borrower, Co-borrower, Buyer's agent, Listing agent, Title). Each cell is a checkbox. Defaults are Updog's (`03-workflows.md` §5).
- **Template per milestone:** a click opens subject and body with merge chips, plus **Preview** with a sample loan.
- **Text after email:** a toggle per milestone.

### Weekly updates tab
- Two cards: **Partners** (Thu) and **Clients** (Fri).
- Each card has:
  - on/off, day and time
  - wording fields: greeting, intro, closing, sign-off
  - **Preview with sample data**
  - a mini table of the last 8 weeks: sent, opened, stopped
- Client card only: a **Show progress tracker** toggle.

### Programs tab
- One row per occasion program: Birthday, Loan anniversary, First payment, Google review, Borrower holidays, Agent holidays.
- Each row: on/off, audience line ("Past clients with consent · 212 people"), next send ("3 this week"), and **Edit template**.
- Market updates appear as "Coming later".

### Broadcasts tab
- A list of campaigns: name, status (draft / scheduled / sent), audience size, sent, opened.
- **+ New** steps through **Audience → Write → Review → Schedule**.
- The **Review** step is required. It shows the consent split: "212 selected · 148 with consent · 64 skipped", with a link to log consent.

### Consent tab
- Counts: granted / none / withdrawn / no email.
- A list of "No consent yet" with **Log consent** (bulk, from `05-people.md`).
- An **Unsubscribes** list, read-only.

### Sender tab
- From name, reply-to, footer (company, NMLS, mailing address).
- Domain status, filled in by Phase 5.

## Empty states
- No sends yet: "Nothing sent yet."
- Programs with no birthdays known: "Add birthdays on the record page to use this."

## Phone
Outreach is a desk page: read-only on phone with on/off switches. Reviews happen in Today, which works on phone.
