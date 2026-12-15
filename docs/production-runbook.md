# Production runbook

How Sales OS runs, what it needs, and what to do when something has to be
rotated, rolled back, restored or rebuilt. Written 2026-12-03 (production
audit, batch 8).

It is a single-tenant app: one owner (and their assistant), one Supabase
project, one Vercel project. "Rebuild" below means standing the same app up
again on a new project, not serving a second customer.

## What runs where

| Piece | Where | How it gets there |
| --- | --- | --- |
| The app (React) | Vercel | Every push to `main` builds and deploys; branches get preview URLs. |
| Database, auth, Vault, cron | Supabase project `cnmipfxwqnbtkohfixkf` | Migrations in `supabase/migrations`, applied by hand (below). |
| Edge functions (20) | Same Supabase project | `.github/workflows/deploy-functions.yml` on push to `main`; `supabase/functions/deploy.json` says which check JWTs. |
| Scheduled jobs (18) | `pg_cron` in the database | Migration `0083_rebuildable.sql`; each job calls `private.invoke_edge('<function>', <timeout>)`. |
| Error reports | Sentry | `docs/error-monitoring.md`. |

## Secrets and settings

Values never go in the repo. Compare a secret by its fingerprint (for example
the first and last four characters), never by pasting it.

### Vercel (Settings → Environment Variables, Production)

| Name | What |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | The project's anon (public) key. |
| `VITE_FUB_SUBDOMAIN` | The FollowUpBoss account subdomain (the part before `.followupboss.com`). Without it, Partners shows names without FUB links. |
| `VITE_SENTRY_DSN` | Optional: turns on error reports. |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Optional: readable stack traces. |

`VITE_` values are baked in at build time: redeploy after changing one.

### Supabase function secrets (Edge Functions → Secrets, or `supabase secrets set`)

| Name | Used by |
| --- | --- |
| `CRON_SECRET` | Every cron function (`_shared/cron-auth.ts`). Same value as Vault `cron_secret`. |
| `CRON_SECRET_PREVIOUS` | Only during a rotation (below). Normally unset. |
| `FUB_API_KEY`, `FUB_SYSTEM_KEY` | FollowUpBoss calls (`_shared/fub.ts`). |
| `FUB_USER_ID` | The owner's FUB user id: syncs keep their leads, the dialer pushes as them. |
| `FUB_WEBHOOK_SECRET` | `fub-webhook`. |
| `FUB_PUSH_MODE` | Optional, `dialer-crm-push`. |
| `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN` | Zoho (`_shared/zoho.ts`). |
| `ZOHO_ACCOUNTS_HOST`, `ZOHO_API_HOST`, `ZOHO_CALL_RESULT` | Optional Zoho overrides. |
| `OUTLOOK_BAYWAY_ICS_URL`, `OUTLOOK_MPG_ICS_URL` | `outlook-sync`. |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | `gcal-push`, `sheets-docs-sync`. |
| `GOOGLE_CALENDAR_ID` | `gcal-push`. |
| `DOCS_SHEET_ID` | `sheets-docs-sync`. |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | The daily briefing's sender (`_shared/gmail-smtp.ts`). |
| `BRIEFING_TEST_KEY` | Sending a test briefing by hand. |
| `SLACK_WEBHOOK_BAY`, `SLACK_WEBHOOK_MPG` | `slack-alerts`, `dialer-crm-push`. |
| `ANTHROPIC_API_KEY`, `OPPORTUNITY_MODEL` (optional) | `opportunity-nightly`; the key also `where-it-stands`. |
| `WHERE_MODEL` (optional, default `claude-haiku-5-5`) | `where-it-stands` (nightly "Where it stands" summaries). |
| `ALLOWED_USER_ID` | The owner's auth user id: `bot-repo`, `dialer-crm-*`, `enrichment-import`. |
| `GITHUB_BOTS_TOKEN`, `BOTS_REPO` | `bot-repo`. |
| `SENTRY_DSN` | Optional: function error reports. |

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase.

### Vault (SQL editor)

| Name | What |
| --- | --- |
| `cron_secret` | Same value as the `CRON_SECRET` function secret. |
| `project_url` | `https://<ref>.supabase.co`, no trailing slash. |
| `anon_key` | The anon key. Public; it is here so the jobs follow the project. |

```sql
select vault.create_secret('<value>', 'cron_secret');
select vault.create_secret('https://<ref>.supabase.co', 'project_url');
select vault.create_secret('<anon key>', 'anon_key');
-- Change one later:
select vault.update_secret((select id from vault.secrets where name = 'anon_key'), '<new value>');
```

### GitHub (repo Settings → Secrets and variables → Actions)

| Name | Kind | What |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Secret | Personal access token (supabase.com/dashboard/account/tokens); deploys the functions. |
| `SUPABASE_PROJECT_REF` | Variable | Optional. Points the deploy at another project; defaults to the live one. |

### In-app settings (the `settings` table, mostly edited in the app)

`briefings.owner_email` / `assistant_email` / `app_url`, `arive.lo_name`
(Loans → Rates), dialer scripts (Power Dialer → Settings). The owner's display
name is `user_roles.name`; the greeting, sign-offs, texts and the AI notes all
use its first word.

## Deploying

- **App:** merge to `main`. Vercel builds and promotes it.
- **Functions:** merge to `main`. The workflow deploys the functions whose
  folders changed, or all of them when `_shared/`, `deploy.json` or the
  workflow changed. By hand: Actions → Deploy Supabase functions → Run
  workflow → `all` or names. A new function needs an entry in `deploy.json`
  (the tests fail without one).
- **Migrations:** not automatic. After merging, apply the new files in order
  (`supabase db push` from a linked checkout, or the SQL editor), then check
  `supabase migration list`. Never edit a migration that has been applied;
  write a new one.
- **Daily briefing bundle:** when `src/lib` code the briefing uses changes, run
  `npm run build:briefing` and commit `briefing.bundle.js` (a test fails if it
  is stale).

## Rotating the cron secret

No downtime: the functions accept `CRON_SECRET_PREVIOUS` while it is set.

1. Make a value: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. `supabase secrets set CRON_SECRET=<new> CRON_SECRET_PREVIOUS=<old> --project-ref <ref>`
3. SQL editor: `select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), '<new>');`
4. Wait for a 2-minute job, then check (below) that the newest runs got 200.
5. `supabase secrets unset CRON_SECRET_PREVIOUS --project-ref <ref>`

Other function secrets (FUB, Zoho, Gmail…): set the new value with
`supabase secrets set`; functions read secrets per request, so no redeploy.

## Is it working?

```sql
-- Jobs that failed in the last day.
select j.jobname, d.status, d.return_message, d.start_time
from cron.job_run_details d join cron.job j using (jobid)
where d.start_time > now() - interval '1 day' and d.status <> 'succeeded'
order by d.start_time desc limit 50;

-- What the functions answered in the last hour (401 = secret mismatch).
select status_code, count(*) from net._http_response
where created > now() - interval '1 hour' group by 1 order by 1;

-- Each sync's last run.
select distinct on (source) source, status, ran_at, message
from sync_log order by source, ran_at desc;
```

The app's Settings → Sync status shows the same sync health.

## Rolling back

- **App:** Vercel → Deployments → pick the last good production deployment →
  Instant Rollback (or `vercel rollback <deployment-url>`). Then revert the bad
  commit on `main`, or the next merge redeploys it.
- **A function:** revert the commit on `main`; the workflow redeploys the
  reverted code. Faster, from a checkout of the good commit:
  `supabase functions deploy <name> --project-ref <ref>` plus
  `--no-verify-jwt` when `deploy.json` says `verifyJwt: false`.
- **A migration:** there are no down migrations. Write a new migration that
  undoes it. For lost or damaged data, restore (below).

## Backups and restore

- **Check monthly:** Supabase dashboard → Database → Backups lists recent
  daily backups (and point-in-time recovery if that add-on is on). If the page
  says backups are not available on the plan, the dump below is the only copy.
- **Own copy (weekly is plenty):** from a checkout linked to the project
  (`supabase link --project-ref <ref>`):
  ```
  supabase db dump --linked -f backup-schema.sql
  supabase db dump --linked --data-only -f backup-data.sql
  ```
  Keep them outside the repo; they hold client names, phones and loan data.
- **Restore:** Database → Backups → Restore picks a day (or a minute, with
  PITR). It replaces the whole database, cron jobs and Vault included, and the
  project is down for a few minutes. Anything written after that point is lost:
  the syncs pull FUB and Zoho back in on their next runs, but notes and
  statuses typed only in the app are gone.

## Rebuild from scratch

For when the project is lost, or to stand up a copy.

1. **Supabase:** create a project. Authentication → Users → Add user: the
   owner's login. Migration `0056` makes that user the owner and stops if it is
   missing; it looks for `chandler.dashboard@gmail.com` (for anyone else, change
   that line before step 3; see the seed table below). Turn off public signups.
2. **Vault:** create `cron_secret`, `project_url` and `anon_key` for the new
   project (above). Migrations `0080` and `0083` stop without them.
3. **Schema:** `supabase link --project-ref <new ref>` then `supabase db push`.
   The older cron migrations schedule against the old address; `0083`
   re-points every job at Vault's `project_url`, so this resolves itself at
   the end of the push.
4. **Function secrets:** set every one in the table above, with `CRON_SECRET`
   equal to Vault `cron_secret`.
5. **Functions:** set the GitHub variable `SUPABASE_PROJECT_REF` to the new
   ref, then Actions → Deploy Supabase functions → Run workflow → `all`.
6. **App:** Vercel environment variables for the new project, then redeploy.
   Add the new Vercel URL to Supabase → Authentication → URL configuration.
7. **Data:** load `backup-data.sql` if there is one; otherwise the syncs refill
   FUB and Zoho data within the hour, and app-only data starts empty.
8. **Check:** the queries under "Is it working?", sign in, open Settings →
   Sync status, send a test briefing.

### Seeds that carry the owner's details

Old migrations seed these with `on conflict do nothing`, so they only matter
on a new project. Change them in the app after a rebuild if they're wrong:

| Migration | Seeds | Change in |
| --- | --- | --- |
| `0052_loans.sql` | `arive.lo_name` | Loans → Rates |
| `0055_daily_briefing.sql` | `briefings` owner and assistant emails, app URL | `settings` row `briefings` |
| `0056_assistant_role.sql` | The owner's `user_roles` row, by sign-in email, with their name | The migration itself, before the push (step 1) |
| `0058_reference.sql` | Reference links | Reference → Links |
| `0072_power_dialer.sql` | Dialer scripts and templates (name, application and booking links) | Power Dialer → Settings |

The rest (businesses, priority rules, forecast and opportunity defaults, write-back flags) are product defaults.

### What stays tied to this business

On purpose, not configuration: the two books (Bayway Mortgage, Media Payments
Group) and their names in texts; Zoho picklist values `Lead_Source = Chandler`
and `MPG_REP = Chandler` (Zoho's picklists are locked; they must match Zoho
exactly); the `CA:` prefix on FUB task titles; the demo mode's sample owner.
