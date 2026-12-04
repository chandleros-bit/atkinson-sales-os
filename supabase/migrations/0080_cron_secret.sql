-- Gate the cron-driven edge functions behind a shared secret (security review
-- 2026-11-07, production audit 2026-12-03). The syncs, daily-briefing and the
-- newer cron functions are deployed --no-verify-jwt and had no caller check, so
-- anyone with the project URL (it ships in the browser bundle) could run them
-- over and over: burning FUB rate limit and Zoho credits that crm-action's
-- Quick Actions also need, paid Anthropic calls (opportunity-nightly), Google
-- Calendar writes (gcal-push) and Slack posts (slack-alerts). JWT verification
-- would not help: the anon key is itself a valid JWT and is public.
--
-- The functions now require header x-cron-secret equal to the CRON_SECRET
-- function secret (_shared/cron-auth.ts); fub-sync also accepts the owner's
-- login. This migration re-points every cron job that calls a function to send
-- that header, read from Vault when the job runs, so the value is never
-- committed.
--
-- Order (docs/cron-secret-setup.md):
--   1. Make one value:     openssl rand -hex 32
--   2. Function secret:    supabase secrets set CRON_SECRET=<value> --project-ref cnmipfxwqnbtkohfixkf
--   3. Vault, SQL editor:  select vault.create_secret('<value>', 'cron_secret');
--   4. Run this migration. Safe before the deploy: the old functions ignore
--      the extra header.
--   5. Deploy the fourteen functions (still --no-verify-jwt).
--
-- Same job names, schedules and timeouts as live on 2026-12-03 (cron.job);
-- cron.schedule upserts by name. slack-alerts-prune is plain SQL and stays as
-- it is. The anon bearer stays as before (public, harmless) so nothing depends
-- on the gateway's JWT setting.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'cron_secret' and coalesce(decrypted_secret, '') <> '') then
    raise exception 'Vault secret cron_secret is missing. Run: select vault.create_secret(''<value>'', ''cron_secret''); with the same value as the CRON_SECRET function secret (docs/cron-secret-setup.md).';
  end if;
end $$;

do $$
declare
  base   text := 'https://cnmipfxwqnbtkohfixkf.supabase.co/functions/v1/';
  bearer text := 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNubWlwZnh3cW5idGtvaGZpeGtmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM2Mzc5NjYsImV4cCI6MjA5OTIxMzk2Nn0.tcOKs7O5gGAT2HsfiKKwI90TQ-CYVXSMB4yL9RvuxJU';
  j      record;
begin
  for j in
    select * from (values
      ('fub-sync-2min',               '*/2 * * * *',    'fub-sync',            5000),
      ('fub-activity-sync-2min',      '1-59/2 * * * *', 'fub-activity-sync',   5000),
      ('fub-task-sync-15min',         '*/15 * * * *',   'fub-task-sync',       5000),
      ('zoho-sync-15min',             '*/15 * * * *',   'zoho-sync',           5000),
      ('zoho-activity-sync-15min',    '*/15 * * * *',   'zoho-activity-sync',  5000),
      ('zoho-task-sync-15min',        '*/15 * * * *',   'zoho-task-sync',      5000),
      ('outlook-sync-15min',          '*/15 * * * *',   'outlook-sync',        5000),
      ('sheets-docs-sync-15min',      '*/15 * * * *',   'sheets-docs-sync',    5000),
      ('score-fub-leads-nightly',     '0 9 * * *',      'score-fub-leads',     5000),
      ('daily-briefing-1230utc',      '30 12 * * 1-5',  'daily-briefing',      5000),
      ('daily-briefing-1330utc',      '30 13 * * 1-5',  'daily-briefing',      5000),
      ('daily-briefing-1430utc',      '30 14 * * 1-5',  'daily-briefing',      5000),
      ('gcal-push-5min',              '*/5 * * * *',    'gcal-push',           5000),
      ('opportunity-nightly-1100utc', '0 11 * * 1-5',   'opportunity-nightly', 120000),
      ('opportunity-nightly-1200utc', '0 12 * * 1-5',   'opportunity-nightly', 120000),
      ('pmms-refresh-weekly',         '0 1,2 * * 5',    'pmms-refresh',        5000),
      ('slack-alerts-5min',           '*/5 * * * *',    'slack-alerts',        60000)
    ) as t(jobname, sched, fn, timeout_ms)
  loop
    -- 5000 ms is pg_net's default, the value the jobs without a timeout had.
    perform cron.schedule(j.jobname, j.sched, format($job$
  select net.http_post(
    url := %L,
    headers := jsonb_build_object(
      'Authorization', %L,
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := %s
  );
$job$, base || j.fn, bearer, j.timeout_ms));
  end loop;
end $$;

-- Every job that calls an edge function must now send the secret; a job added
-- by some other path without it would start failing with 401 after the deploy.
do $$
declare missing text;
begin
  select string_agg(jobname, ', ') into missing
  from cron.job
  where command like '%/functions/v1/%' and command not like '%x-cron-secret%';
  if missing is not null then
    raise exception 'cron jobs still call edge functions without x-cron-secret: %', missing;
  end if;
end $$;
