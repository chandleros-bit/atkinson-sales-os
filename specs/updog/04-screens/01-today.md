# Screen 1: Today (Updog Home, My Day, Tasks)

**Decided 2026-12-20:** the LO keeps Today as it is, at `/today`. Updog's Home becomes a separate first page, so read `00-home.md` for it. The points ring, streak and occasions below move to Home and are **not** added to Today's right column. The queue additions (Handed to you rows, journey steps, call block banner) and Log activity still apply to Today.

**Sales OS page:** **Today** (`/today`, was `/`). These are changes to `2026-12-10-today-queue-design.md`. Workflows are in `03-workflows.md` §1–2.
**Screenshot:** `img/updog-my-day-blurred.jpg`

## What Updog shows

Updog splits the start of the day across three screens:

| Screen | Contents | Evidence |
|---|---|---|
| Home `/` | Points ring by bucket, streak, goals, an effort and results chart, a daily digest (up next, unscheduled events, birthdays, anniversaries, open and stalled tasks), and the set-up checklist | OBSERVED [ui:/ Phase 1] |
| My Day `/my-day` | A **Today** button, **Add Event**, a day calendar ("Connect a calendar" when none is linked), and on the right an **Event Queue** with a count and a **New Call Block** item to drag onto the calendar | OBSERVED [ui:/my-day 2026-12-19] |
| Tasks `/tasks` | **Tasks** and **Journeys** tabs, the date, and the empty state "No tasks due today" with a prompt to open the Journey Builder | OBSERVED [ui:/tasks 2026-12-19] |
| Header (every page) | Streak count, points count, **Record Activity** button, search, Ask | OBSERVED [ui header] |

## Sales OS layout

Today keeps its one-queue layout. The changes below are additions only.

### Header
- KEEP: date, "Today", business switch, **+ New**.
- ADD: **Log activity** goes inside **+ New** as a menu item: "Log activity". It logs things that aren't calls or emails, such as face-to-face meetings, events, open houses, social posts, cards and workouts. The form is a sheet with these fields:
  - **kind**: a pill grid of 8 kinds.
  - **who**: a person search, hidden for workouts.
  - **when**: defaults to now.
  - **outcome**: shown only for kinds that have one.
  - **note**: one line.
  - The sheet shows "+12 pts" live as the kind is picked. It writes `activity_logs`.

### Queue
- ADD four row kinds under **Handed to you**. Each is one row per batch, not one row per message:

  | Row | Example text | Primary action |
  |---|---|---|
  | Status update | "Status update ready · Clear to close · 3 people" | Review |
  | Weekly updates | "Partner updates ready · 6" | Review all |
  | Program emails | "4 program emails ready" | Review all |
  | Texts | "Text ready · Sam R." | Send (opens Messages) |
  | Cards | "2 cards ready" | Review |

- ADD a **journey step** row kind in Overdue and Due today. It reads: name, "Just funded · step 4 of 12", the step title, and actions **Call / Done / Snooze**. **Script** opens a popover with the step's script.
- ADD a **call block** banner. While a block is running, the queue header reads "Call block · 10:00–11:00 · 6 of 15", and the batch shows only the block's items. **End block** returns to the normal queue.

### Right column (top to bottom)
1. ADD a **Points ring**, `cc-card`.
   - A 96px ring in four segments, one per bucket, each with its own color. "62 / 100" in the middle.
   - Below the ring: "🔥 Streak 7 · 2 freezes".
   - Hover or tap shows points per bucket.
   - Bayway and owner only. When the switch is set to MPG, the block is hidden.
2. KEEP Today's numbers.
3. KEEP Going quiet.
4. ADD **Occasions**: up to 3 rows ("Birthday · Jordan K. · today", "Home anniversary · 1 yr · Fri") and an **All N** link. Each name opens the record page.
5. KEEP Bot.
6. KEEP Next meeting.

### Empty states
- Queue empty and no block running: "All clear. 14 done today." This is unchanged.
- Points ring with nothing logged: "0 / 100 · Log a call to start", with no streak line.
- No occasions this week: the block is hidden.

### Phone
- The points ring shrinks to a 28px mini ring in the header next to "Today · 8 left". Tapping it opens a sheet with buckets and streak.
- Occasions stack under the queue, after Going quiet.
- **Log activity** is in the + button.

## Not taken from Updog
- The calendar-first day view. Calendar already exists as its own main link.
- The set-up checklist and prize tiers.
- The header streak badge on every page. It appears on Today only.
