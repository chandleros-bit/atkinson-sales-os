# Screen 0: Home (new first page)

**Decided 2026-12-20 by the LO.** Sales OS opens to a new **Home** page. **Today stays exactly as it is**, at its own address. Home is laid out like Updog's Home: progress, streak, goals, effort against results, and a daily digest. It is built in Sales OS's own style.

**Mockup:** the Sales OS Home mockup canvas (private to the LO, Claude artifact "Sales OS Home mockup (Updog cards)"). All names and numbers in it are fake.

**Evidence:** Updog Home `/` shows a points ring by bucket, a streak, goals, an effort and results chart, a daily digest and a set-up checklist. OBSERVED [ui:/ Phase 1], `01-updog-sitemap.md` row "Home".

## Routes and navigation

| Change | Detail |
|---|---|
| ADD `/` → `Home` | `src/App.jsx` route `path="/"` renders the new `src/pages/Home.jsx`. |
| CHANGE Today → `/today` | `Today` moves to `path="/today"`. Its saved lists move with it: `/?list=<key>` becomes `/today?list=<key>`. |
| ADD a redirect | When `/` is opened with `?list=`, it redirects to `/today?list=…` with `replace`, so old bookmarks and briefing-email links keep working. |
| CHANGE the sidebar | First link **Home** (`/`, matches `^\/$`). Second link **Today** (`/today`, matches `^\/today`), which keeps the count badge and `urgent`. Saved-list links use `/today?list=`. The assistant's Workbench still highlights as Today. |
| CHANGE the phone menu | Home first, then Today, in the same order as the sidebar. |

**Links that point at `/` today and must change to `/today`.** INFERRED from a repo grep on 2026-12-20:
- `src/components/Sidebar.jsx:26` (the Today link), `:47` (saved lists) and `:115` (the active-state check on `pathname === '/'`).
- `src/components/OverviewTop.jsx:51` and `:91` (`/?list=`).
- `src/components/today/RightColumn.jsx:54` and `:62` (`/?list=quiet`, `/?list=drafts`).
- `src/pages/RateLeads.jsx:106` ("Back to Today").
- `src/components/WeeklyFocusCard.jsx:50` and `src/pages/Overview.jsx:372`: check each. Change it to `/today` if its label talks about the queue.
- These can stay `/`, which is Home now: `src/components/ErrorBoundary.jsx:45` and the `AcceptInvite.jsx:82` landing after sign-in.
- Route and nav tests: `App.routes.render.test.jsx`, `Layout.nav.render.test.jsx`, `Sidebar.render.test.jsx` and `Layout.titles.test.js`. Add the title "Home".

Nothing in the edge functions links to `/` (grep found no matches). The 7:30 briefing email links are covered by the redirect anyway.

## Layout (desktop, top to bottom)

1. **Header**
   - The date and "Good morning", "Good afternoon" or "Good evening", picked from the time in Central time.
   - The All / MPG / Bayway switch (the same `BusinessFilter`).
   - **Log activity** (the same sheet as `01-today.md`).
   - A primary button, **Open Today · N left**, linking to `/today`. It uses the same count as the sidebar badge.
2. **Three cards in one row** (`grid`, `auto-fit, minmax(280px, 1fr)`)
   - **Daily progress.**
     - A 128px ring out of 100, in four segments: Conversation, In person, Social and Fitness.
     - A legend with each bucket's points.
     - "Personal best: N pts · date".
     - When the switch is on MPG, the ring is replaced by the line "Points track Bayway work only." With nothing logged it shows "0 / 100 · Log a call to start".
   - **Streak.**
     - The count, as "N workdays in a row at 100".
     - One dot per workday for the last 7 workdays: filled when met, a blue ring when frozen, empty when missed.
     - "Weekends and bank holidays don't break it."
     - The freeze line ("2 freezes saved") shows only once streak freezes ship, which is v2.
   - **Goals for the month.**
     - Up to 3 rings from `goals`: applications, funded loans and partner meetings by default.
     - Each ring shows "done/target" and "On pace" or "Behind pace", computed like `todayPace.js` but across the month.
3. **Effort and results, last 8 weeks.**
   - One bar per week of points. A darker bar means the week reached the weekly goal (5 × the daily goal). The current week is in the accent color.
   - Under each bar: the week's applications (accent) and funded loans (heading color), from `loan_milestones`.
   - One takeaway line under the chart: the average applications in weeks above the weekly goal compared with weeks below it. The line is hidden until there are at least 6 weeks of data.
4. **Daily digest.** A card with six sections in a grid (3 columns on desktop, 1 on the phone). Each section shows up to 3 rows plus a link:

   | Section | Source | Link |
   |---|---|---|
   | Up next | the next 3 calendar events today, call blocks included (`v_today_agenda`) | Calendar |
   | Not on the calendar yet | call blocks with a day but no time, and journey events with no time | Schedule (opens the block sheet) |
   | Birthdays | `v_occasions` kind birthday, today through 7 days | All N (People, filtered) |
   | Anniversaries | `v_occasions` home and loan anniversaries, today through 7 days | All N |
   | Open tasks | tasks and journey steps due today or overdue, oldest first | Tasks |
   | Stalled (header in `--neg-ink`) | journey runs with a step waiting over 7 days, plus starred partners past their quiet limit | All N |

   Every name opens the record page (`openPerson`). An empty section shows one line such as "None this week" and is never hidden, so the grid doesn't jump. The note "Also in your 7:30 briefing email" sits at top right.

## Business rule

Home shows both businesses, colored per row as on Today. Points, the streak and the effort chart are Bayway only (`06-build-plan.md` decisions). Goals and the digest follow the switch.

## Phone

- The cards stack in this order: header, Open Today, Daily progress, Streak, Goals, Daily digest, Effort and results.
- The chart scrolls sideways inside its card.
- Log activity is in the + button, as on Today.

## Empty state, before any milestone ships

Home must work with no new data. The header and **Open Today** show. **Goals** shows the LO's own goals (built in M2, `12-goals-points.md`), or a prompt to set one. The digest shows **Up next** and **Open tasks** from existing data. Every other card stays hidden until its milestone flag is on:

| Card | Turns on with |
|---|---|
| Header, Open Today, Up next, Open tasks | the Home shell (first) |
| Effort and results (results row), Anniversaries | M1 (milestone dates) |
| Daily progress, Streak, Goals rings, Effort bars | M2 |
| Birthdays, Not on the calendar yet | M3 |
| Stalled (partners part) | M4 |
| Stalled (journey part) | M7 |

## Not taken from Updog
- The set-up checklist and prize tiers.
- The calendar-first day view. Calendar keeps its own page.
- A streak badge in the header of every page. The streak shows on Home only.
