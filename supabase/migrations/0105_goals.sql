-- Updog specs M2: goals (specs/updog/03-workflows.md section 2). A goal is a
-- target for one Bayway number over a day, a week or a month. It never stores
-- its own count: src/lib/goals.js works that out from activities, activity_logs,
-- loans and loan_milestones, so a corrected or deleted row corrects the goal.
--
-- Removing a goal archives it. Personal yes/no goals and check-ins (the spec's
-- goal_checkins) are left for later. Bayway only, owner only. Safe to run again.

create table if not exists public.goals (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  business_id  text not null default 'bay' check (business_id = 'bay'),
  metric       text not null check (metric in ('points', 'calls', 'conversations', 'meetings_set', 'in_person',
                 'applications', 'credit_pulls', 'preapprovals', 'locks', 'fundings', 'funded_volume')),
  cadence      text not null check (cadence in ('daily', 'weekly', 'monthly')),
  target       numeric not null check (target >= 1 and target <= 1000000000),
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);
-- One live goal per number and period: "60 calls a week" is edited, not doubled.
create unique index if not exists goals_one_live on public.goals (user_id, metric, cadence) where archived_at is null;

alter table public.goals enable row level security;
drop policy if exists "owner own goals" on public.goals;
create policy "owner own goals" on public.goals for all to authenticated
  using ((select public.is_owner()) and user_id = (select auth.uid()))
  with check ((select public.is_owner()) and user_id = (select auth.uid()));
