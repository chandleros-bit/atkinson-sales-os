-- 0086: let the owner save the priority_rules settings row.
-- The Settings "Quiet limits" card writes priority_rules, but the owner-only
-- write policies from 0056 only allowed arive, forecast and metric_targets, so
-- that save was refused by RLS. Same policies, one more key. Owner only; the
-- assistant still cannot write settings. Re-runnable.
drop policy if exists "owner insert settings" on public.settings;
drop policy if exists "owner update settings" on public.settings;
create policy "owner insert settings" on public.settings
  for insert to authenticated with check (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules'));
create policy "owner update settings" on public.settings
  for update to authenticated
  using (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules'))
  with check (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules'));
