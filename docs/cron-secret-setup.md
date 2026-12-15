# Cron secret for the scheduled Edge Functions

The fourteen pg_cron functions (`fub-sync`, `fub-activity-sync`, `fub-task-sync`,
`zoho-sync`, `zoho-activity-sync`, `zoho-task-sync`, `outlook-sync`,
`sheets-docs-sync`, `score-fub-leads`, `daily-briefing`, `gcal-push`,
`opportunity-nightly`, `pmms-refresh`, `slack-alerts`) are deployed
`--no-verify-jwt`. Until this rollout they accepted any caller, so anyone with the
project URL could run them over and over and use up the FUB rate limit and Zoho
API credits that Quick Actions also need. Turning JWT verification on would not
close this: the anon key is a valid JWT and it ships in the browser bundle.

Now each function checks `_shared/cron-auth.ts`:

- **pg_cron** sends header `x-cron-secret`. It must equal the `CRON_SECRET`
  function secret. The cron jobs read the value from Vault (`cron_secret`) when
  they run (migration `0080_cron_secret.sql`), so it is never committed.
- **fub-sync** also lets the owner's login through, for the Sync Status
  "Run FollowUpBoss sync now" button. The assistant and anyone else get 403.
- **daily-briefing** also accepts its own `x-briefing-test` key, as before.

Everything else gets `401 {"ok":false,"error":"unauthorized"}`. If
`CRON_SECRET` is not set, the functions reject every cron call.

`crm-action` (verifies the user's login) and `fub-webhook` (its own `?secret=`)
are unchanged.

## One-time setup

Do these steps in this order. Steps 1 to 4 change nothing for the running
functions, because the old code ignores the extra header. The cutover happens at
step 5.

1. Make one random value and keep it handy:

   ```bash
   openssl rand -hex 32
   ```

2. Set it as a function secret:

   ```bash
   supabase secrets set CRON_SECRET=<value> --project-ref cnmipfxwqnbtkohfixkf
   ```

3. Store the same value in Vault. Run this in the Supabase SQL editor:

   ```sql
   select vault.create_secret('<value>', 'cron_secret');
   ```

4. Apply `supabase/migrations/0080_cron_secret.sql` the usual way
   (`supabase db push`, or paste it into the SQL editor). It stops with an error
   if step 3 is missing. It also stops with an error if any cron job that calls
   an Edge Function is still not sending the header.

5. Deploy the fourteen functions. Keep `--no-verify-jwt` on all of them:

   ```bash
   for f in fub-sync fub-activity-sync fub-task-sync zoho-sync zoho-activity-sync zoho-task-sync outlook-sync sheets-docs-sync score-fub-leads daily-briefing gcal-push opportunity-nightly pmms-refresh slack-alerts; do
     supabase functions deploy "$f" --no-verify-jwt --project-ref cnmipfxwqnbtkohfixkf
   done
   ```

6. Check:
   - Sync Status shows new `ok` rows within about 2 minutes.
   - "Run FollowUpBoss sync now" still works while you are signed in as the owner.
   - An outside call is refused. This should print `401`:

     ```bash
     curl -s -o /dev/null -w '%{http_code}\n' -X POST https://cnmipfxwqnbtkohfixkf.supabase.co/functions/v1/zoho-sync
     ```

## Changing the secret

Set the new value in both places, then check Sync Status. Cron calls fail
between the two steps, so do them back to back:

```bash
supabase secrets set CRON_SECRET=<new> --project-ref cnmipfxwqnbtkohfixkf
```

```sql
select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), '<new>');
```

## Adding a new cron function

1. Call `denyUnlessCron(req)` as the first thing in its handler.
2. Have its cron job send the header, the same way as the jobs in `0080`:
   `'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')`.

## Added later

- `where-it-stands` (record page, migration 0088) is gated the same way:
  pg_cron sends `x-cron-secret` for the nightly batch at 09:30 UTC, and the
  owner's signed-in app may ask for one contact right after a call. Deploy it
  `--no-verify-jwt` like the others (the CI workflow does this from
  `supabase/functions/deploy.json`).
