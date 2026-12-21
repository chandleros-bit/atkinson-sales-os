-- Updog specs Release 1 #5: weekly client updates. client-updates runs
-- Fridays at 13:00 UTC: 7 AM CST (winter), 8 AM CDT (summer); pg_cron runs in
-- UTC. It writes drafts only (bot_drafts, bot 'weekly_client'); nothing is
-- sent until the LO approves one in Drafts. Same private.invoke_edge pattern
-- as 0083/0092: no address or key in the job. Re-runnable: cron.schedule
-- upserts by job name. No table changes.

create extension if not exists pg_cron;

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
  'client-updates-fridays',
  '0 13 * * 5',
  format('select private.invoke_edge(%L, %s);', 'client-updates', 60000)
);
