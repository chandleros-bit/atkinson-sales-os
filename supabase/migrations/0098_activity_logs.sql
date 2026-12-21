-- Updog specs Release 1 #8: Log activity, points, the daily ring and streak.
-- activity_logs holds what FollowUpBoss can't: face-to-face meetings, events,
-- open houses, cards, social posts and DMs, and workouts. Calls come from
-- activities (FUB-synced, and mirrored right away when logged in Sales OS).
--
-- Points are scored in the app (src/lib/points.js) from those source rows, so
-- the ring and streak are always derivable and a deleted row drops its points.
-- The spec's activity_points ledger, streak_state and the 11:55 PM rollup are
-- left for later (the briefing email's points line, goals, streak freezes);
-- nothing here blocks adding them. Bayway only, owner only. Safe to run again.

create table if not exists public.activity_logs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid(),
  business_id   text not null default 'bay' check (business_id in ('bay', 'mpg')),
  kind          text not null check (kind in ('thank_you_card', 'face_to_face', 'event_self_hosted',
                  'event_partner_hosted', 'open_house_sponsored', 'open_house_stop_by',
                  'social_post', 'social_dm', 'workout')),
  contact_id    uuid references public.contacts(id) on delete set null,
  platform      text check (platform in ('facebook', 'instagram', 'linkedin', 'tiktok')),
  workout_type  text,
  duration_band integer check (duration_band in (30, 45, 60)),
  note          text check (char_length(note) <= 500),
  occurred_at   timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  check ((kind = 'social_post') = (platform is not null)),
  check ((kind = 'workout') = (workout_type is not null and duration_band is not null))
);

create index if not exists activity_logs_occurred on public.activity_logs (occurred_at desc);
create index if not exists activity_logs_contact on public.activity_logs (contact_id) where contact_id is not null;

alter table public.activity_logs enable row level security;
drop policy if exists "owner all activity_logs" on public.activity_logs;
create policy "owner all activity_logs" on public.activity_logs for all to authenticated
  using (public.is_owner()) with check (public.is_owner());
