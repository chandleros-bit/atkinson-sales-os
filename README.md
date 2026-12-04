# Atkinson Sales OS — Phase 1

Dual-business sales dashboard shell for MPG (merchant services, blue #26ABE0) and Bayway Mortgage (green #0B5E42 / #7CAD44). Read-only v1 per spec.

Phase 1 delivers: app shell, design system, grouped sidebar, global All / MPG / Bayway business filter, and Supabase auth. Later-phase screens are routed as labeled placeholders.

## Stack

- React 18 + Vite 5
- Tailwind CSS 3 with the spec's token system (CSS variables in `src/index.css`)
- React Router 6
- Supabase JS client for auth (data sync lands in Phase 2)
- Hosted on Vercel (`vercel.json`: SPA rewrites, security headers); Supabase for the database, edge functions and cron

## Run locally

Node 24 (`.nvmrc`; the same as Vercel and CI).

```bash
npm install
npm run dev
npm run lint   # ESLint, including the React hook rules; CI fails on any error
npm test
```

With no `.env` file the app runs in **demo mode**: no login required, a banner notes that Supabase is not connected. This lets you preview the shell immediately.

## Connect Supabase (enables real sign-in)

1. Create a project at supabase.com (or reuse an existing one).
2. In the dashboard: **Authentication → Users → Add user**. Create your account with email + password. Turn off public signups under Authentication → Providers → Email if you want it locked to just you.
3. Copy `.env.example` to `.env` and fill in from **Project Settings → API**:
   ```
   VITE_SUPABASE_URL=https://YOURPROJECT.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
4. Restart `npm run dev`. You'll get the login screen; sign in with the user you created.

## Production

Production runs on Vercel (the app) and Supabase (database, edge functions,
cron). Everything needed to run, rotate, roll back, restore or rebuild it is in
**[docs/production-runbook.md](docs/production-runbook.md)**: the full list of
secrets and where each lives, how functions and migrations deploy, rotating the
cron secret, Vercel rollback, backups and restore, and a rebuild from scratch.
Error reporting: [docs/error-monitoring.md](docs/error-monitoring.md).

## Project layout

```
supabase/
  migrations/0001_init.sql   Normalized schema + read-only RLS
  functions/
    _shared/db.ts            Service-role client + sync_log helper
    _shared/fub.ts            FollowUpBoss API client + field mapping
    fub-sync/                 Scheduled sync (pipelines/stages, people, deals)
    fub-webhook/               Near-real-time webhook receiver
docs/
  phase2-fub-setup.md        Secrets, deploy, cron, webhook registration
  cron-secret-setup.md       CRON_SECRET gate on the pg_cron functions
src/
  index.css              Design tokens (both brand palettes) + Tailwind
  main.jsx               Entry
  App.jsx                Routes + auth guard
  lib/supabase.js        Supabase client, demo-mode detection
  context/
    AuthContext.jsx      Session state, signIn/signOut
    BusinessContext.jsx  All/MPG/Bayway filter, accent theming, matches()
  components/
    Layout.jsx           Sidebar + main outlet + demo banner
    Sidebar.jsx          Grouped nav, New Task, profile, sign out
    BusinessFilter.jsx   Segmented All/MPG/Bayway control
    BizBadge.jsx         Colored business tag for rows
    PagePlaceholder.jsx  Stub for later-phase routes
  pages/
    Login.jsx            Email/password sign-in
    Overview.jsx         Phase 1 shell version (placeholder rows)
    SyncStatus.jsx       Live per-source sync health (Phase 2)
```

## How the color system works

- Neutral dark chrome everywhere; business identity is carried by accents only.
- `BusinessContext` sets `data-biz` on `<html>` when filtered to one business, which swaps the `--accent` CSS variable. In All mode, dual-brand elements use the blue-to-green gradient.
- Row-level color (stripes, badges, stage pills) always comes from the row's own business, never from the current filter, so nothing is ever mislabeled.
- Rule from the spec: MPG blue and Bayway green never appear on the same element.

## Phase roadmap (from the build spec)

Delivered work expanded past the original 7-phase outline as MPG (Zoho) and
Bayway (FollowUpBoss) turned out to need separate, parallel tracks. Status as
of 2026-07-13:

- **Phase 2 — done (FollowUpBoss):** Supabase schema (`supabase/migrations/0001_init.sql`),
  scheduled sync + webhook Edge Functions (`supabase/functions/fub-sync`,
  `supabase/functions/fub-webhook`), live Sync Status screen at `/sync`. Setup:
  `docs/phase2-fub-setup.md`. **Live**, syncing every 15 min (~826 Bayway contacts).
- **Phase 3 — done:** Bayway "Command Center" Overview (`v_active_pipeline` view,
  `src/lib/overview.js`) from synced data.
- **Phase 4 — done:** Bayway pipeline board (`Pipeline.jsx`, loan-flow columns
  New Lead → Attempted → App Sent → Waiting on Docs → Pre-Approved, lost rightmost).
- **Phase 5 — deployed, awaiting secrets:** Zoho (MPG) sync backend (`zoho-sync`
  function, `_shared/zoho.ts`, cron). Setup: `docs/phase5-zoho-setup.md`. Code is
  live but automated runs are off until `ZOHO_CLIENT_ID/SECRET/REFRESH_TOKEN` are
  set; MPG's 3 Zoho leads were synced manually in the meantime.
- **Phase 6 — done:** Bayway Contacts screen (`v_bayway_contacts`, `Contacts.jsx`;
  search, All/Active/Nurture filters, sort, pagination).
- **Phase 7 — done:** MPG Contacts, generalized `Contacts.jsx` into a
  config-driven `CONFIGS[biz]`/`COLUMNS` registry shared by both businesses
  (`v_mpg_contacts` view).
- **Phase 8 — done, live:** Merged calendar — Outlook ICS sync (`outlook-sync`
  function, recurrence expansion, cron) feeding a day-grouped agenda at
  `/calendar`. Setup: `docs/phase8-outlook-setup.md`.
- **Phase 9 — done, pushed, not yet visually verified live:** MPG Overview +
  Pipeline, reusing the Phase 3/4 components via a data-driven config
  (`PIPELINE[biz]`, `MPG_LEAD_FLOW`). MPG reality: 3 open Zoho leads, 0 deals.
- **Phase 10 — done, pushed, not yet visually verified live:** Combined `All`
  Overview merging both books into one dispatcher-based `Overview.jsx`
  (`DemoOverview`/`MpgOverview`/`BayOverview`/`AllOverview`) with shared KPI/
  attention-list components.
- **Phase 11 — done, deployed, live:** Bayway Activity feed — a day-grouped
  timeline with type-filter chips and "Load older" pagination. New
  `fub-activity-sync` function + `v_bayway_activity` view + `Activity.jsx`
  screen at `/bayway/activity` (`src/lib/activity.js` helpers). Setup:
  `docs/phase-activity-fub-setup.md`. The feed covers **calls, notes, and
  appointments** — FollowUpBoss's API won't list texts or emails account-wide
  (both require a per-contact query), so those are deferred; the sync skips any
  unavailable endpoint rather than failing.
- **Phase 12 — MPG activity (Zoho), live 2026-08-01:** the Zoho mirror of
  Phase 11. `Activity.jsx` is now config-driven for both books; `/mpg/activity`
  serves the `mpg` config. New `zoho-activity-sync` function +
  `_shared/zoho-activity.ts` mapping + `v_mpg_activity` view (`0024`) + 15-min
  cron (`0025`). Deployed, migrations applied, Zoho secrets set, first sync
  pulled calls. Ships **calls-only**: on the live run Zoho blocked Meetings
  (`NO_PERMISSION` — sync user's profile lacks module access) and Notes
  (`NOT_SUPPORTED` — list-all is admin-only). Both mappings stay in
  `_shared/zoho-activity.ts` (unit-tested) for a one-line re-enable once
  permissions are granted. The `call` tag takes the business accent (blue MPG /
  green Bayway) so the two palettes never mix on one page. Setup +
  re-enable steps: `docs/phase-activity-zoho-setup.md`.

### Not yet built

- **Reports** — not started. No time dimension exists yet (contacts have no
  `created_at`; `deals`/`metrics_daily` are empty), so this has to ship as a
  snapshot/state-of-the-book screen (stage distribution, active-vs-nurture,
  last-touch recency), not a trends/revenue-timeline view. No chart library
  installed yet.
- **Deals sync** (FUB + Zoho → `deals` table, currently empty) — not started.
  Biggest visible gap vs. the original mockup: unlocks the dollar KPI row
  (Active deals $, Pipeline value, Closed-this-month).
- **Targets and polish** (original Phase 7 scope) — not started.

Locked scope for v1: read-only, CRM + calendar sources only, dark theme, single Super Admin user.
