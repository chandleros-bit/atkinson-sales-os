-- Updog specs M5 (refi math): the Opportunities page saves today's par rate
-- and the comp choice in settings.refi ({ rules, par }). The owner-only write
-- policies (0056, widened in 0086 and since) allow only a fixed list of keys,
-- so without this the save is refused by RLS. Same policies, one more key.
-- Owner only; the assistant still cannot write settings. Re-runnable.
drop policy if exists "owner insert settings" on public.settings;
drop policy if exists "owner update settings" on public.settings;
create policy "owner insert settings" on public.settings
  for insert to authenticated with check (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules', 'automated_senders', 'refi'));
create policy "owner update settings" on public.settings
  for update to authenticated
  using (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules', 'automated_senders', 'refi'))
  with check (public.is_owner() and key in ('arive', 'forecast', 'metric_targets', 'priority_rules', 'automated_senders', 'refi'));
