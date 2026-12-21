# Screen 5: People (Updog Contacts)

**Sales OS home:** **People** (`/people`), tabs Borrowers / Merchants / Partners / Activity. These are changes to the navigation spec's People page.
**Screenshot:** `img/updog-contacts-blurred.jpg`

## What Updog shows (OBSERVED [ui:/contacts 2026-12-19])
- **Header:** Filters, search, RETR Inbox, Database Upload, **Add Contact**.
- "Displaying 0 Contacts".
- **Segment chips:** All, Past Clients, Active Loans, Referral Partners & Agents, Leads.
- An **"Email actions for all matches"** link.
- **Table:** Name, Phone, Email, Last Activity, Tasks, Created Date, Trackers, Notes, Action.
- Rows per page (25), Prev / Next.
- **Empty state:** "No contacts found".
- **Saved filters:** trees of AND/OR groups up to 5 levels deep, with loan boxes [mcp:contact_filter_create]. **Presets** [mcp:email_permission_group]: tasks due, last call no answer, all listing agents, past clients with rate > 7.5%, closed last month, closed 3–6 months ago, more than 3 referrals.

## Sales OS layout (Borrowers tab, Bayway)

### Header
Search (name, phone, email), **Filter**, **+ Add**. KEEP the existing add flow, which writes to FUB.

### Segment chips (ADD)
All · Leads · Active loans · Past clients · VIPs. Each chip is a fixed filter.

### Filter builder (ADD)
- A popover from **Filter**. Each row reads `[field] [operator] [value]`.
- **+ Condition** and **+ Group** buttons. A group's AND/OR toggle sits at its top-left.
- **Loan fields** show under a "Has a loan where…" box with an Any / Latest toggle.
- Fields:
  - person: stage, tag, source, temperature, birthday month, last touch, city, consent
  - loan: status, purpose, type, rate, amount, funded date, lender, LTV
- Depth is capped at 3 (Updog allows 5). INFERRED to be enough for one LO.
- **Save as list** pins the filter to Saved lists (navigation spec).
- **Presets** in the popover's first row: Tasks due · Last call no answer · Listing agents · Past clients rate ≥ 7% · Closed last month · Closed 3–6 months ago.

### Table
- KEEP the current columns.
- ADD **Last touch** (relative), **Open tasks** (count), **Consent** (✓ / – / withdrawn icon), and **Journeys** (count of active runs).

### Bulk actions (selected rows, or "all N matching")
| Action | Notes |
|---|---|
| Add to call block | Picks a block, or creates one (`02-call-blocks.md`). |
| Start journey | Manual journeys only. Shows "12 will start · 3 skipped (already on it)". |
| Add tag | CA-prefixed tags only, through `crm-action`. |
| Log consent | Opens a sheet with: method (existing relationship / verbal / written / web form / import) and a note. **The user confirms what each person agreed to.** The app never assumes it. Writes `email_consent`. |
| Email | Opens Outreach › new broadcast with this selection (`09-email.md`). |

### Empty states
- No match: "No one matches. Clear filters."
- No contacts at all: not possible, since FUB already syncs them.

### MPG (Merchants tab)
- KEEP as is.
- The filter builder can be added later with MPG fields.
- The consent column and bulk email are **Bayway only** in v1.

### Phone
- Segment chips scroll sideways.
- The filter builder opens as a full-screen sheet.
- Bulk select uses long-press.
