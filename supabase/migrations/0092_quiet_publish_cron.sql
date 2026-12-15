-- quiet-publish weekdays at 12:30 UTC. That is 6:30 AM CST (winter) and
-- 7:30 AM CDT (summer): pg_cron runs in UTC and does not follow daylight time.
-- docs/duet-setup.md sets Duet's Routine 2 to 7:45 AM in summer so it always
-- reads fresh tags. Same private.invoke_edge pattern as 0083/0088: no address
-- or key in the job. Re-runnable: cron.schedule upserts by job name.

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

-- A GET and a PUT per contact, so the longer 150 s timeout.
select cron.schedule(
  'quiet-publish-weekdays',
  '30 12 * * 1-5',
  format('select private.invoke_edge(%L, %s);', 'quiet-publish', 150000)
);
