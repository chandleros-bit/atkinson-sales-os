# Error monitoring (Sentry)

The app and every edge function report crashes to Sentry once these are set.
Until then they only log, exactly as before, so nothing breaks while they're
missing.

## What gets reported

- **App (browser):** a page or app crash caught by an error boundary, uncaught
  errors, and rejected promises. Code: `src/lib/reportError.js`.
- **Edge functions:** a handler that throws, or answers with a 5xx (first 300
  characters of the body). A 4xx (a refused caller) is not a failure. Code:
  `supabase/functions/_shared/monitor.ts`; every `index.ts` starts with
  `serveMonitored('<name>', …)`.

Kept out: IP addresses and cookies (no default PII), console messages (they can
hold row data), and query strings on page and request URLs (Supabase filters
carry names and ids). No session replay, no performance tracing.

## Setup (once)

1. Create a free account at sentry.io, then a **React** project (for example
   `sales-os-web`). Copy its **DSN**.
2. **Vercel** → the project → Settings → Environment Variables, for Production
   (and Preview if you want preview errors too):
   - `VITE_SENTRY_DSN` = the DSN. This is what turns reporting on.
   - Optional, for readable stack traces: `SENTRY_AUTH_TOKEN` (Sentry →
     Settings → Auth Tokens, scope `project:releases`), `SENTRY_ORG` and
     `SENTRY_PROJECT` (the slugs). With all three, each build uploads its source
     maps to Sentry and deletes them, so they are never served.
   - Redeploy.
3. **Supabase** → Edge Functions → Secrets: add `SENTRY_DSN`. The same DSN
   works; a second Sentry project (for example `sales-os-functions`) keeps
   function errors apart. No redeploy needed; functions read it per request.
4. In Sentry, add an alert rule (Alerts → Create → Issues → "A new issue is
   created") that emails you or posts to Slack.

## Checking it works

- App: in the browser console on the live site, run
  `setTimeout(() => { throw new Error('sentry check') })`. It shows up in
  Sentry within a minute, tagged with the deploy's environment and commit.
- Functions: the next sync failure shows up tagged `function: <name>`. To
  force one, call a cron function with a wrong `x-cron-secret`. That's a 401,
  so it is *not* reported, which is also worth confirming.

The Content-Security-Policy in `vercel.json` already allows the Sentry ingest
hosts (`*.ingest.sentry.io`, `*.ingest.us.sentry.io`, `*.ingest.de.sentry.io`).
