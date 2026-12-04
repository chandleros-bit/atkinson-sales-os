-- Rebuildable from the repo (production audit 2026-12-03, batch 8).
--
-- 1. Cron jobs stop carrying this project's address and anon key. Every job
--    now calls private.invoke_edge(fn, timeout), which reads the address, the
--    anon key and the cron secret from Vault when it runs. The same migrations
--    then work on a new project (a rebuild, a staging copy) once its Vault
--    holds that project's three values. Older migrations (0062, 0080, ...)
--    still schedule against this project's address; replayed on a new
--    project they are overwritten here, before anything runs for long.
-- 2. Objects that were made by hand in the dashboard are written down here:
--    the "auto-enable RLS" event trigger (ensure_rls / rls_auto_enable), exactly
--    as live on 2026-12-03.
-- 3. public.owner_name(): the owner's name for text an assistant reads ("Ask
--    Dana"). user_roles RLS only shows a user their own row.
--
-- Before running (README, "Production runbook"), Vault needs, besides
-- cron_secret (0080):
--   select vault.create_secret('https://<ref>.supabase.co', 'project_url');
--   select vault.create_secret('<anon key>', 'anon_key');
-- The anon key is public (it ships in the browser bundle); it lives in Vault
-- so the jobs follow the project, not because it is secret.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  missing text;
begin
  select string_agg(n, ', ') into missing
  from unnest(array['project_url', 'anon_key', 'cron_secret']) as n
  where not exists (
    select 1 from vault.decrypted_secrets s where s.name = n and coalesce(s.decrypted_secret, '') <> ''
  );
  if missing is not null then
    raise exception 'Vault is missing: %. See README, Production runbook > Vault.', missing;
  end if;
  if (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') !~ '^https://[^/]+$' then
    raise exception 'Vault project_url must look like https://<ref>.supabase.co (no path, no trailing slash).';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. One way for cron to call an edge function.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Runs as the cron job's owner (postgres), who can read Vault. Not callable
-- from the API: private isn't exposed and execute is revoked.
create or replace function private.invoke_edge(fn text, timeout_ms integer default 5000)
returns bigint
language plpgsql
set search_path = ''
as $$
declare
  base   text := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url');
  anon   text := (select decrypted_secret from vault.decrypted_secrets where name = 'anon_key');
  secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret');
begin
  if fn !~ '^[a-z0-9-]+$' then
    raise exception 'invoke_edge: bad function name %', fn;
  end if;
  if base is null or anon is null or secret is null then
    raise exception 'invoke_edge: Vault needs project_url, anon_key and cron_secret';
  end if;
  return net.http_post(
    url := rtrim(base, '/') || '/functions/v1/' || fn,
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || anon,
      'Content-Type', 'application/json',
      'x-cron-secret', secret
    ),
    timeout_milliseconds := timeout_ms
  );
end;
$$;

revoke all on function private.invoke_edge(text, integer) from public, anon, authenticated;

-- Same names, schedules and timeouts as 0080 (and live on 2026-12-03);
-- cron.schedule upserts by name. slack-alerts-prune is plain SQL, untouched.
do $$
declare
  j record;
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
    perform cron.schedule(j.jobname, j.sched, format('select private.invoke_edge(%L, %s);', j.fn, j.timeout_ms));
  end loop;
end $$;

-- No job may carry an address, a key or a direct function call any more.
do $$
declare
  bad text;
begin
  select string_agg(jobname, ', ') into bad
  from cron.job
  where command ~ '(supabase\.co|/functions/v1/|eyJ[A-Za-z0-9_-]{10,})';
  if bad is not null then
    raise exception 'cron jobs still hard-code an address or key: %', bad;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Auto-enable RLS on every new table in public (Supabase's dashboard
-- setting), as live. A table created without policies is then closed, not open.

create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path to 'pg_catalog'
as $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

-- As 0081: only the event trigger runs it.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_event_trigger where evtname = 'ensure_rls') then
    create event trigger ensure_rls on ddl_command_end
      when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      execute function public.rls_auto_enable();
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. The owner's name, for anyone who has a role (owner or assistant).

create or replace function public.owner_name()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select r.name
  from public.user_roles r
  where r.role = 'owner'
    and exists (select 1 from public.user_roles me where me.user_id = (select auth.uid()))
  limit 1
$$;

revoke all on function public.owner_name() from public, anon;
grant execute on function public.owner_name() to authenticated;
