# Screen 2: Call blocks

**Sales OS home:** **Calendar**, where a block is created and appears as an event. **Today** is where the block is worked. The workflow is in `03-workflows.md` §3.
**Screenshot:** `img/updog-my-day-blurred.jpg` (Event Queue on the right)

**As built (2026-12-21):** left for later are the VIPs chip, Repeat, dragging on a day view (Calendar has only a month view), "Turn into call block", and the bulk actions. Rows move with up and down buttons instead of dragging. **+ Call block** is also on Today. **Start now** moves the block to the current time and keeps its length.

## What Updog shows
- An **Event Queue** card with a count and a **New Call Block** item. The item is dropped onto the day calendar to schedule it. OBSERVED [ui:/my-day].
- A block has focus areas, and per-area suggestion counts that leave out people already queued. Suggestions can be dismissed or snoozed. The queue can be reordered, and each item has a status. OBSERVED [mcp:call_suggestion_counts, call_queue_*]. The block editor itself wasn't opened, because opening it creates an event.

## Sales OS: create a block (Calendar)

**Entry points:**
- **+ Call block** on the Calendar header.
- Drag on an empty slot in the day view, then pick "Call block".
- "Turn into call block" on a saved list's menu (Today).

**Sheet** (standard sheet, `shadow-float`):

| Field | Control | Default |
|---|---|---|
| Start | time picker | next half hour |
| Length | 30 / 45 / 60 / 90 pills | 60 |
| Focus | chips, more than one allowed: VIPs, Referral partners, Pre-approved, Leads, Loan status updates, Past clients | the weekday theme (Tue → Loan status updates) |
| Repeat | none / weekdays / weekly on this day | none |
| Add to Google Calendar | toggle | on, if gcal push is set up |

**Preview list** under the fields:
- A live list of who would be called: "15 people · 6 pre-approved, 5 past clients, 4 partners".
- Each row: name, reason ("Pre-approved 21 days · no touch 9 days") and an ✕ to remove.
- **+ Add person** search at the bottom.
- Rows can be dragged to reorder.

**Save** creates the event and its `call_block_items`.

**Empty preview:** "Nobody in these areas is due. Add people by name, or pick another focus."

## Sales OS: on the Calendar
- A block shows as an event with a phone icon and "12 / 15" progress.
- Clicking it opens a small popover with **Start now**, **Edit** and **Delete**.
- A past block shows "Done · 12 calls · 4 talked", or "Ended · 3 not reached".

## Sales OS: working the block (Today)
- At start time, or on **Start now**, the queue header changes. See `01-today.md`.
- **Power dial the calls** runs the Dialer over the block's items in order.
- Each row has the normal call actions plus **Skip**, which sets the item to `skipped` without snoozing it.
- When the end time passes, the leftover items go back to the normal queue. This line appears in the done area: "Call block ended · 3 not reached went back to your queue."

## Bulk actions
In the preview list: **Remove all from area X**, and **Snooze selected** (uses `queue_snoozes`).

## Phone
- The sheet opens full screen. Focus chips scroll sideways.
- Working the block is the normal Today phone layout. Swipe right on a row is Done with an outcome. Swipe left is Skip, not Tomorrow, while a block is running.
