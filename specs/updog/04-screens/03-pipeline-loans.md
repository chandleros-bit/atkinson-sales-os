# Screen 3: Loans in the pipeline (Updog My Pipeline)

**Sales OS home:** **Pipeline**, the Bayway Closing group, plus a loan panel. These are changes to `2026-12-10-pipeline-quiet-limits-design.md` and `2026-10-30-arive-loans-import-design.md`.
**Screenshot:** `img/updog-pipeline-blurred.jpg`

## What Updog shows (OBSERVED [ui:/pipeline 2026-12-19])
- Title, and an "Automatic updates: Off" status link.
- **Four KPI tiles:** In process (count · $), Closing this month (count · $), Locked (count), Floating (count).
- **Tabs:** In process, Early stage, Closed.
- **Filters:** "Updated in the last 30 days", Filters, and "Sort: Closing date".
- **Empty state:** "No loans in process were updated in the last 30 days."
- The populated rows weren't seen. From the MCP shape [mcp:pipeline_list], each row has borrower, status, dates, lender, amount, rate and lock, the agents, the last status email, and any update waiting for review.

## Sales OS layout

KEEP the single board from lead to funded. Loans are not given their own page. Changes:

### Board header (Bayway)
- ADD **four KPI tiles** above the board, in one row of small `cc-card`s:
  - **In process**: count · $ from the In process and Closing groups.
  - **Closing this month**: `firm_closing_on` this month.
  - **Locked**: has `lock_date` and no funding yet.
  - **Floating**: in process with no lock.
- Tapping a tile filters the board.
- ADD a **"2 updates to review"** pill when `email_sends` are held for loans. It opens the review sheet (below).

### Cards in Closing columns
- ADD a milestone dot row under the amount. It shows up to 6 small dots: Disclosed, Submitted, Approved w/ conditions, CTC, Docs out, Funded. Filled dots are milestones reached, from `loan_milestones`.
- ADD a lock badge: "Locked · exp 12/28", in `--warn-ink` within 5 days.
- KEEP quiet limits and the card order.

### Loan panel (new)
Clicking a loan card opens the record page side panel, scrolled to a new **Loan** section. See `07-record-page.md`. No separate loan page.

### Update review sheet
- A list grouped by loan: "Clear to close · 3 recipients".
- Each recipient row: role chip, name, email, and a subject preview.
- **Preview** shows the email as it will look.
- Each recipient has a checkbox. **Send selected** and **Skip** are per loan.
- A footer line: "Held updates drop after 7 days."

### Filters
- KEEP the business switch.
- ADD **Updated in the last 7 / 30 / 90 days / any** to the board header. It applies to the Closing group only.
- ADD **Role: All / Mine / Assisted**, already on the Loans page, to the board header.

### Empty states
- No ARIVE import yet: the Closing group shows one card, "Import your ARIVE report to see loans here", with an **Import CSV** button.
- Filters leave nothing: "No loans updated in the last 30 days."

### Phone
- KPI tiles become a sideways strip.
- The board stays one column per stage with a sideways swipe, as now.
- The review sheet opens full screen.

## Not taken from Updog
**Move forward in ARIVE.** Sales OS never writes to ARIVE.
