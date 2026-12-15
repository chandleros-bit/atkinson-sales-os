-- "Where it stands" nightly at 09:30 UTC. That is 3:30 AM CST (winter) and
-- 4:30 AM CDT (summer): pg_cron runs in UTC and does not follow daylight time.
-- After score-fub-leads (09:00). Same private.invoke_edge pattern as 0083: no
-- address or key in the job. Re-runnable: cron.schedule upserts by job name.

create extension if not exists pg_cron;

-- Fail loudly, like 0083, when what the job needs is missing.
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
  if to_regprocedure('private.invoke_edge(text,integer)') is null then
    raise exception 'private.invoke_edge is missing: apply migration 0083 first.';
  end if;
end $$;

select cron.schedule(
  'where-it-stands-nightly',
  '30 9 * * *',
  format('select private.invoke_edge(%L, %s);', 'where-it-stands', 150000)
);
