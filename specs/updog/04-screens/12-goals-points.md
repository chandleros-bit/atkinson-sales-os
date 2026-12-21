# Screen 12: Goals, points and analytics (Updog Goals, Analytics, Activity Log)

**Sales OS home:** **Reports**, with new tabs **Effort** and **Funnel**, and a goals change to the existing **Month** tab. The points ring is on Home (`00-home.md`). The workflow is in `03-workflows.md` §2.
**Screenshot:** none for Goals (the tour pop-up covered it).

## What Updog shows
- **Goals** [ui:/goals 2026-12-19, OBSERVED]:
  - "Set a first goal".
  - Three kinds: activity goals (logged calls, meetings, open houses), outcome goals (from the pipeline, no logging), personal goals (any target).
  - Goals show as rings. Cadence can be daily, weekly, monthly, yearly or standing [mcp:goal_create].
- **Analytics** [ui Phase 1; mcp:insights_*]:
  - Tabs Overview, Funnel, Effort, Growth.
  - Window: yesterday to YTD.
  - Funnel: app → credit → pre-approved → locked → funded, with median days per step and loans waiting at each.
  - Rhythm: active vs quiet days.
- **Activity Log** [ui Phase 1]: a filterable, date-ranged list.

## Sales OS changes to Reports

| Tab | Change |
|---|---|
| Month (exists) | CHANGE the goals cards to rings: monthly goal, done, and on pace / behind. ADD **+ Goal**, a sheet with metric, target and cadence. Metrics: points, conversations, appointments, applications, credit pulls, pre-approvals, locks, fundings, funded volume. KEEP the existing per-business goals. |
| **Effort** (new, Bayway) | A points-per-day bar chart for 30 days, split into the four buckets, with a 100 line. Streak history as a calendar strip (green = 100+, grey = weekend, blue = freeze used). Best day. A table of points by kind. Filters: 7 / 30 / 90 days. |
| **Funnel** (new, Bayway) | Five steps as horizontal bars with counts, the % conversion between steps, and the median days per step. Click a step to list the loans waiting there. Window: 30 / 90 / YTD. Source: `loan_milestones`. |
| **Activity** (People tab, exists) | ADD logged activities (`activity_logs`) and a points column. Filter by kind. |

## Empty states
- Effort with no data: "Log calls and activities to see your effort here."
- Funnel before milestone dates exist: "Add milestone date columns to your ARIVE report to see the funnel" (`03-workflows.md` §4).

## Phone
Reports is under More on phone. Charts become full-width and stack.

## MPG
- MPG keeps its existing Reports.
- Effort and Funnel show the locked Bayway chip.
