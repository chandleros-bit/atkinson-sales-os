# Atkinson Sales OS: production-readiness audit

**Date:** 2026-12-03
**Audited:** `origin/main` at `a9656aa` (PR #145), the live Supabase project `cnmipfxwqnbtkohfixkf`, and the production site `atkinson-sales-os.vercel.app`.
**Method:** I read the code, ran a build and the full test suite, ran the Supabase security and performance advisors, checked which edge functions are deployed with a login check, and checked the live response headers. I could not see the signed-in screens because I can't sign in for you. The UI and motion findings come from the code, not from screenshots.

## Status (2026-12-04): all batches shipped

Every P0, P1 and P2 finding below was fixed in PRs #146 to #155. Follow-ups:
- **Leaked-password protection:** Supabase's check is Pro-only, so the invite and reset screen checks Have I Been Pwned itself (PR #156).
- **CI as a required check:** done. The `Protect main` ruleset requires `build and test`.
- **Old worktrees:** cleaned up.
- **Still open:**
  - Switch the CSP from report-only to enforcing, about a week after it went live.
  - P3-5: the single-tenant or multi-tenant decision.

The rest of this document is the audit as written on 2026-12-03.

## Verdict

**Not ready for go-to-market yet.** The product itself is strong: 2,052 tests pass, the design tokens are well thought out, error copy is friendly, and the phone layout is deliberate. What's missing is the production hardening: six P0 items below. Most are small. The largest is the cron-secret rollout. Its code is already written, but it sits uncommitted on a stale branch.

| Severity | Count | Meaning |
|---|---|---|
| **P0** | 6 | Fix before launch: security exposure, or the app goes blank or breaks silently |
| **P1** | 14 | Fix during launch week: reliability, performance, broken flows |
| **P2** | 16 | Polish: uniformity, motion, accessibility |
| **P3** | 6 | Housekeeping and strategy |

---

## P0: launch blockers

### P0-1. Thirteen backend functions can be run by anyone on the internet
The live project has 15 functions deployed with `verify_jwt: false`. Thirteen of them have no caller check in their code, and they run with the service-role key: `fub-sync`, `fub-activity-sync`, `fub-task-sync`, `zoho-sync`, `zoho-activity-sync`, `zoho-task-sync`, `outlook-sync`, `sheets-docs-sync`, `score-fub-leads`, `opportunity-nightly`, `gcal-push`, `pmms-refresh`, `daily-briefing`, plus `slack-alerts` (corrected: it has no check either). Only `fub-webhook` checks a secret. `fub-sync` also sends `Access-Control-Allow-Origin: *`, so any web page can trigger it. A live preflight from `https://evil.example` returned 200.
- **Impact:** anyone can burn your FUB and Zoho rate limits (which `crm-action` also needs), write to Google Calendar, and trigger syncs over and over.
- **Status (update):** fixed in PR #146 (`fix/security-hardening`), migration renamed `0080`. Originally the fix (`_shared/cron-auth.ts`, `denyUnlessCron`, and a migration) exists only as **uncommitted changes on `fix/cron-function-auth`**, which is **104 commits behind main**.
- **Watch out:** that migration is named `0062_cron_secret.sql`, but **0062 is already taken** in the live history (`0062_schedule_gcal_push`). Main has also moved to timestamped migration names. Rename it before you apply it.
- **Fix:** rebase the work onto main and add `denyUnlessCron` to the five functions created since (`opportunity-nightly`, `gcal-push`, `pmms-refresh`, plus checks on `slack-alerts` and `fub-webhook`). Then roll it out in the order in `docs/cron-secret-setup.md`: function secret, then Vault, then migration, then deploy.

### P0-2. No error boundary, so any render error leaves a blank white page
`src/main.jsx` and `src/App.jsx` have no `ErrorBoundary`. One bad row from a CRM sync (for example a null where a string is expected) blanks the whole app, with no way back except a reload.
- **Fix:** add a top-level boundary with a "Something went wrong · Reload" card, plus one per route inside `Layout` so the sidebar survives. Log what it catches to the error monitor (P1-12).

### P0-3. The test suite fails on main, and nothing runs tests on pull requests
`npx vitest run` gives **174 files and 2,052 tests passing, plus 1 unhandled error**, so the command exits with code 1. The error is `TypeError: supabase.from is not a function` at `src/lib/useSyncHealth.js:23`, raised during `src/pages/Drafts.render.test.jsx`. Its supabase mock has no `from`, and `PageHeader → SyncDot → useSyncHealth` calls it.
`.github/workflows/` has only `deploy-functions.yml`. No workflow builds or tests a pull request, so this slipped through.
- **Fix:** mock `useSyncHealth` (or add `from`) in the Drafts test. Add a `ci.yml` that runs `npm ci && npm run build && npm test` on every pull request, and make it a required check.

### P0-4. Two database functions anyone can call without signing in (*downgraded: both are trigger functions, which Postgres won't run when called directly, so this was never exploitable; fixed anyway in PR #146*)
From the Supabase security advisor:
- `public.rls_auto_enable()` is SECURITY DEFINER and **the `anon` role can execute it**. It is not in any migration, so it was created out of band.
- `public.lead_ratings_snapshot()` is SECURITY DEFINER and `anon` can execute it.
- **Fix:** `revoke execute on function public.rls_auto_enable(), public.lead_ratings_snapshot() from anon, public;` Then decide whether `authenticated` should keep access. Capture `rls_auto_enable` in a migration, or drop it.
- **Also:** **leaked-password protection is off** in Auth. Turn it on (Auth → Passwords).

### P0-5. No security headers, so the app can be framed (clickjacking)
Production sends only HSTS. There is no `Content-Security-Policy`, `X-Frame-Options` or `frame-ancestors`, `X-Content-Type-Options`, or `Referrer-Policy`. Another site could load the signed-in app in a hidden frame.
- **Fix:** add a `headers` block to `vercel.json`: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, a `Permissions-Policy`, and a CSP. Start the CSP in report-only mode, allowing self, fonts.googleapis/gstatic and `*.supabase.co`. Also give `/assets/*` a long immutable cache.

### P0-6. A stored link can run script in your session (open since the Nov 7 review)
`reference_lenders.portal_url` is rendered as `<a href={r.portal_url}>` at `src/components/reference/LendersTab.jsx:150`. Neither the form nor the database checks the URL scheme, and the assistant role can write it. A `javascript:` URL would run in the owner's session when clicked. `LinksTab` has the same pattern.
- **Fix:** add a check constraint `portal_url ~* '^https?://'` (and the same on the links table), plus a `safeHref()` guard in the UI.

---

## P1: reliability, performance, flow

1. **One 730 kB JavaScript file (221 kB gzipped).** All 28 pages load eagerly in `App.jsx`, and Vite warns about it. **Fix:** load each route with `React.lazy` inside one `<Suspense>`, and split out the dialer and reports.
2. **`Layout` runs `usePriorityQueue('all')` on every page**, assistant included, just to put a late-lead count in the tab title. Every page pays for a full queue fetch plus a re-render every 30 seconds. Move it to a small count query, or skip it for roles that don't use it.
3. **Sign-in can hang on "Loading…" forever.** `AuthContext` calls `supabase.auth.getSession()` with no `.catch`. If it rejects (network down, storage blocked), `loading` never clears.
4. **Login flow problems** (`src/pages/Login.jsx`):
   - It isn't a `<form>`. Enter is handled field by field, and password managers and mobile "Go" keys work less reliably.
   - After sign-in it always goes to `/`. `Protected` doesn't save where you were headed, so a link to `/bayway/loans` lands on Overview.
   - `/login` still shows the form when you are already signed in.
   - The error box has no `role="alert"`, so screen readers don't announce it.
5. **Demo mode can ship by accident.** If `VITE_SUPABASE_*` is missing at build time, the app runs as an **owner** with sample data and no sign-in. The only sign is a small "Demo data" pill. **Fix:** fail the production build when the variables are missing (`import.meta.env.PROD && isDemoMode → throw`).
6. **Deployed functions drift from main.** The workflow deploys only `daily-briefing` and `slack-alerts`. The others were deployed by hand from a laptop (their entrypoints are `/tmp/...`), so nothing proves that what runs matches main. **Fix:** deploy every changed function from CI, with an explicit list of which functions skip JWT checks.
7. **`crm-action` is live with `verify_jwt: false`**, but its header comment says it is deployed with verification. Its in-code `getUser` check still protects it, so it is safe. Make the comment and the deploy agree.
8. **`withCors` sends raw error text to any caller** (`_shared/cors.ts`): `{ error: err.message }` with origin `*`. Log the detail on the server and return a generic message.
9. **Mobile header title is missing on 6 routes.** `TITLES` in `Layout.jsx` has no entry for `/dialer*`, `/bayway/opportunities`, `/bayway/partners`, `/bayway/drafts` or `/bayway/tune-up`, so the phone top bar shows "Atkinson Sales OS" on those pages.
10. **Unknown URLs quietly redirect to Overview** (`path="*" → /`). Add a small "Page not found" page with a link home, so broken bookmarks are visible.
11. **Database performance** (advisor):
    - 59 RLS policies call `auth.uid()` once per row. Use `(select auth.uid())`.
    - 30 foreign keys have no covering index: `work_items`, `dialer_*`, `loans`, `crm_actions` and others.
    - 13 functions have a mutable `search_path`.
    - `pg_net` is installed in `public`.
    - These are cheap to fix in one migration, and the gain grows with the books.
12. **No error monitoring or product analytics.** Neither Sentry nor PostHog nor anything similar is installed. For production you need to know when the white page from P0-2 happens. Add Sentry (or an equivalent) on the front end and in the edge functions.
13. **The briefing bundle is committed as a build file** (`daily-briefing/briefing.bundle.js`, 1,727 lines), and `scripts/build-briefing.mjs` uses `esbuild`, which `package.json` doesn't declare. It only works because Vite happens to pull it in. Add `esbuild` to devDependencies and have CI rebuild the bundle and check it is unchanged.
14. **Dead code that can mislead later work.** `src/pages/Priority.jsx` isn't routed (`/priority` goes to Workbench); only its test imports it. `components/CalendarCard.jsx` and `components/MyTasks.jsx` are imported nowhere, and `lib/crm.js` is imported only by its own test. Delete them along with their tests.

---

## P2: UI/UX, uniformity, motion, accessibility

### Uniformity (the design system exists but isn't enforced)
The tokens in `tailwind.config.js` and `index.css` are good: a 7-step type scale, 3 radii, and semantic colours. Adoption is about 85%:

| Rule (from your own config) | Breaks it | Worst files |
|---|---|---|
| "Use the type scale, not stock sizes" | **123** `text-xs` / `text-sm` | Reports (12), Opportunities (12), Login (10), AcceptInvite (10) |
| "Three radii: md, lg, card" | **26** `rounded`, `rounded-sm`, `rounded-xl`, `rounded-2xl` on surfaces | NextUpCard, Workbench banners, OverviewTop, Loans inline inputs |
| Colours from tokens | **53** raw hex values in JSX | NextUpCard (20), PageHeader `SYNC_DOT`, QuickActions, LoanCalc |
| One primary button | ~10 different `btn-primary` class mixes plus **13 files** with hand-rolled `bg-chrome` buttons; heights range from 32 to 48 px | everywhere |

**Recommendations:**
1. Add small primitives: `<Button variant="primary|secondary|ghost|danger" size="sm|md|lg">`, `<Card>`, `<Pill tone>`, `<Dialog>`, `<Sheet>`. Move the 13 hand-rolled buttons onto `Button` first.
2. Remove `xs`, `sm`, `xl` and `2xl` from Tailwind's `fontSize` and `borderRadius` (override instead of extend) so off-system classes stop compiling. Then fix what breaks.
3. Move `SYNC_DOT` and the NextUpCard palette into CSS variables.
4. **Workbench** is the only page with its own `<h1>` instead of `PageHeader`, so its header spacing and sync dot differ from every other page.

### Loading, empty and error states
- About 30 places show a bare "Loading…" line. Only Sync Status has skeleton rows. Content jumps when data arrives. **Fix:** a `<Skeleton rows={n}/>` that matches each list's row height, at least on Overview, Workbench, Pipeline, Tasks and Loans.
- Error copy is consistent and friendly ("Couldn't …" plus `friendlyError`). Keep it.
- **5 native `window.confirm()` calls** (delete visit, delete lender, delete link, discard spend twice) look different from the app's own dialogs. Replace them with a shared `<ConfirmDialog>`.

### Motion (the biggest gap in feel)
The whole app has **10 transition utilities and one spinner**. Dialogs, the person sheet, the mobile menu, the search palette, toasts and menus all appear and vanish instantly, and there is no `prefers-reduced-motion` policy. For a tool used all day, a small motion system makes it feel finished:

| Element | Enter | Exit |
|---|---|---|
| Hover/press on buttons, rows, chips | `transition-colors 120ms` + `active:scale-[.98]` | — |
| Dialog (centred) | fade + scale .98→1, 180 ms ease-out | 120 ms ease-in |
| Person sheet / phone menu | slide from edge, 220 ms `cubic-bezier(.2,.8,.2,1)` | 160 ms |
| Backdrop | opacity 0→1, 180 ms | 120 ms |
| Toast | slide-up 8 px + fade, 180 ms | fade 120 ms |
| Skeleton | gentle 1.2 s shimmer | — |
| Number changes on Overview cards | optional 300 ms count-up | — |

Define these once as CSS variables (`--dur-fast/base/slow`, `--ease-out`) and wrap them in `@media (prefers-reduced-motion: reduce)` so they drop to 0 ms.

### Accessibility and overlay behaviour
- **Phone menu drawer** (`Layout.jsx`): no Escape to close, no focus trap, focus isn't returned to the menu button, and the backdrop is a clickable `<div>`.
- **Dialogs missing Escape and focus handling:** HarImport, DialScreen's dialog, RateLeads, Workbench and Pipeline. Most others have Escape but not all move focus in.
- **No body scroll lock anywhere**, so on iOS the page scrolls under open sheets and dialogs.
- **Overlay layering is improvised:** 12 layers use `z-50`, the toast uses `z-[60]`, and backdrops mix `bg-black/30` and `/40`. Define a z-scale (nav 30, drawer 40, sheet 50, dialog 60, toast 70) and one backdrop token.
- **Toaster:** error toasts use `role="status"` and should be `role="alert"`. There is only one toast slot, so a second toast silently replaces the first, which can hide an error behind a success.
- **No real favicon.** `public/` has only `apple-touch-icon.png`, and `/favicon.ico` returns the HTML page through the SPA rewrite. Add `favicon.svg`, a `theme-color` meta and a `manifest.webmanifest`. The bottom tab bar is already designed for an installable app.

---

## P3: housekeeping and strategy

1. **Local checkout is stale:** `fix/cron-function-auth` is 104 commits behind main. There are also **17 worktrees** under `.claude/worktrees` plus two siblings, several for merged work. Clean them up (`git worktree prune`) after you've saved the cron work.
2. **No ESLint or Prettier and no `lint` script.** Add `eslint-plugin-react-hooks` at least. Effect-dependency bugs are the most likely class of bug in a codebase this hook-heavy.
3. **No `engines` field and no `.nvmrc`**, so CI and Vercel could build on different Node versions.
4. **The `/bayway/*` and `/mpg/*` routes duplicate `/pipeline`, `/contacts` and `/activity`** for old bookmarks. That's fine, but `canVisit` and `TITLES` must be kept in step with both. Consider one redirect table.
5. **Single-tenant assumptions.** `daily-briefing` falls back to a hard-coded owner email, `crm-action` uses `ALLOWED_USER_ID`, and `user_roles` assumes one owner and one assistant per database. If go-to-market means **other loan officers** using it, that is a multi-tenant project: an org id on every row, RLS by org, per-tenant CRM credentials. Decide this before launch, because it changes the schema.
6. **Docs:** `README.md` should have a "Production runbook" section covering the secrets list, the function deploy matrix (JWT on or off, and why), the cron secret rotation, and how to roll back a Vercel deploy.

---

## Suggested order of work

| # | Batch | Items | Size |
|---|---|---|---|
| 1 | **Security PR**: cron auth rebased, renamed migration, revoke anon grants, `portal_url` check, `vercel.json` headers, generic CORS errors | P0-1, 4, 5, 6 · P1-7, 8 | M |
| 2 | **Safety-net PR**: ErrorBoundary, Sentry, fix the Drafts test, add `ci.yml`, prod build guard for demo mode, `getSession` catch | P0-2, 3 · P1-3, 5, 12 | S |
| 3 | **Performance PR**: lazy routes, Layout queue count, one database index and RLS migration | P1-1, 2, 11 | S–M |
| 4 | **Flow PR**: Login as a form with return-to, mobile titles, 404 page, delete dead code | P1-4, 9, 10, 14 | S |
| 5 | **Design-system PR**: Button/Dialog/Sheet/Confirm primitives, z-scale, motion tokens, lock the Tailwind scale | P2 | M–L |
| 6 | **Loading polish**: skeletons on the five main pages | P2 | S |
| — | **Decision**: single-tenant or multi-tenant go-to-market | P3-5 | — |

## What's already production-grade
- 2,052 tests across 174 files, with render tests for nearly every page and dialog.
- RLS on every table, and views using `security_invoker` (checked in the Nov 7 review).
- `crm-action` authorizes by role in code; the FUB webhook and Slack alerts check secrets.
- A clear token system with documented intent, friendly error copy, and phone-first navigation that respects the safe area.
- Sync health shown on every page header, Slack alerts, and a daily briefing that dedupes its sends.
