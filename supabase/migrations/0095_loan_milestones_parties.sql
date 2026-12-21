-- Updog specs Release 1 #3 and #4 (specs/updog/03-workflows.md §4,
-- proposed-migrations.sql B). Only what Release 1 needs:
--   loans.status_key / status_entered_at  (stage-change detection)
--   loan_milestones                        (one row per milestone reached)
--   loan_parties                           (co-borrower and agents per loan)
-- The other proposed loans columns wait for their own steps.
-- Owner-only, like loans (0056) and bot_drafts.

alter table public.loans
  add column if not exists status_key        text check (status_key in (
       'app_intake','qualification','pre_approved','loan_setup','disclosed','submitted_to_uw',
       'approved_with_conditions','re_submittal','clear_to_close','docs_out','docs_signed',
       'loan_funded','loan_finalized','broker_check_received','adverse','suspended','archived')),
  add column if not exists status_entered_at timestamptz;

create table if not exists public.loan_milestones (
  id            bigint generated always as identity primary key,
  loan_id       uuid not null references public.loans(id) on delete cascade,
  milestone_key text not null check (milestone_key in (
                  'application_started','application_complete','qualified','credit_pulled',
                  'preapproved','disclosed','intent_to_proceed','locked','loan_setup',
                  'submitted_to_uw','appraisal_ordered','title_ordered','title_received',
                  'hoi_ordered','hoi_received','approved_with_conditions','appraisal_scheduled',
                  'appraisal_inspected','appraisal_received','appraisal_waived','cd_signed',
                  're_submittal','clear_to_close','docs_out','docs_signed','funded',
                  'post_closed','broker_check_received','suspended','adverse')),
  reached_at    timestamptz not null,
  -- true when no dated column covered it: reached_at is the import time.
  approximate   boolean not null default false,
  source        text not null default 'csv' check (source in ('csv','arive_api','manual')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (loan_id, milestone_key)
);
create index if not exists loan_milestones_reached on public.loan_milestones (reached_at desc);

-- One person per loan and role. (The proposal keyed on email too, but agents
-- often have no email in Arive, and NULLs would duplicate on every import.)
-- The flat buyer/seller agent columns on loans stay as they are.
create table if not exists public.loan_parties (
  id          uuid primary key default gen_random_uuid(),
  loan_id     uuid not null references public.loans(id) on delete cascade,
  role        text not null check (role in ('borrower','co_borrower','buyer_agent','listing_agent',
                'referral_partner','title_agent','transaction_coordinator','other')),
  contact_id  uuid references public.contacts(id) on delete set null,
  partner_id  uuid references public.partner_profiles(id) on delete set null,
  name        text,
  email       text,
  phone       text,
  company     text,
  source      text not null default 'csv' check (source in ('csv','fub','manual')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (loan_id, role)
);
create index if not exists loan_parties_partner_idx on public.loan_parties (partner_id) where partner_id is not null;

do $$
declare t text;
begin
  foreach t in array array['loan_milestones', 'loan_parties']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner all %1$s" on public.%1$I', t);
    execute format('create policy "owner all %1$s" on public.%1$I for all to authenticated
                    using (public.is_owner()) with check (public.is_owner())', t);
  end loop;
end $$;
