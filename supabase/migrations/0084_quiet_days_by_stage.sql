-- Quiet limits (spec 2026-12-10 pipeline quiet limits): days without a human
-- touch before a deal is quiet. Mirrors DEFAULT_RULES.quiet_days_by_stage in
-- src/lib/priorityQueue.js. Only adds the key; never overwrites a value
-- Chandler has edited in Settings.
update settings
set value = value || jsonb_build_object('quiet_days_by_stage', jsonb_build_object(
  'New Lead', 1,
  'Attempted', 2,
  'Contacted/Working', 5,
  'Application/Estimate Sent', 3,
  'Application Received', 5,
  'Pre-Approved', 8,
  'Disclosed', 3,
  'Processing', 5,
  'Clear to Close', 2,
  'Nurture / Credit Repair', 30,
  'Not Contacted', 2,
  'Initial Lead Follow Up', 2,
  'Open', 3,
  'Submitted', 5,
  'Approved', 7
))
where key = 'priority_rules'
  and not (value ? 'quiet_days_by_stage');
