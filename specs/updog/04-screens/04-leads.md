# Screen 4: Leads (Updog Lead Tracker)

**Sales OS home:** **Pipeline**, the Lead and In process groups, plus saved lists. The workflow is in `03-workflows.md` §16.
**Screenshot:** `img/updog-lead-tracker-blurred.jpg`

## What Updog shows (OBSERVED [ui:/lead-tracker 2026-12-19])
- A "0/0" counter and **Add Lead**.
- **Tabs:** Active Leads, Expired Leads, Snoozed, Credit Repair, All Leads, Cancelled.
- A Kanban / List toggle and "Sort By: New".
- **Columns:** New Leads → Credit Pulled → Pre-Approved, each with a count and an empty line ("No new leads").

## Sales OS layout

KEEP the board. Its Lead and In process groups already hold Sales OS's own stages. Changes:

| # | Change |
|---|---|
| ADD | A **Board / List** toggle in the Pipeline header. List view is a table with name, stage, days in stage, last touch, source, next task, temperature. Sortable columns, 25 per page (existing `Pager`). |
| ADD | Saved lists for parked leads: **Nurture** (already exists), **Credit repair**, **Waiting**. Credit repair rows show "Check on Jan 15". Waiting rows show "Back Feb 2 · reason". |
| ADD | **Move to…** on a lead card menu: Credit repair, with a check-on date and note; or Waiting, with a date and reason (`lead_snoozes`). Both write through `crm-action set_stage` as the 5-try stop already does. |
| KEEP | No Expired or Cancelled tabs. FUB's Lost stage covers Cancelled, and Sales OS doesn't expire leads. |

### Search
The board header search box filters cards by name, phone or email. This already exists through the search palette. ADD it inline on the board.

### Bulk actions (list view only)
Select rows, then: **Add to call block**, **Start journey** (manual journeys only), **Move to nurture**. Each one runs through `crm-action` row by row.

### Empty states
- Credit repair list: "No one in credit repair. Leads land here from the 5-try stop or Move to…"
- Waiting list: "No one waiting."

### Phone
List view is the default on phone. The toggle is in the header menu.
