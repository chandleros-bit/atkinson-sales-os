-- "Where it stands" nightly at 09:30 UTC (3:30 AM Central), after
-- score-fub-leads. Same private.invoke_edge pattern as 0083: no address or
-- key in the job. Re-runnable: cron.schedule upserts by job name.
select cron.schedule(
  'where-it-stands-nightly',
  '30 9 * * *',
  format('select private.invoke_edge(%L, %s);', 'where-it-stands', 150000)
);
