# Phase 11 — FollowUpBoss activity sync setup

Fills the `activities` table so the Bayway Activity screen (`/bayway/activity`)
has data. Reuses the existing `FUB_API_KEY` / `FUB_SYSTEM_KEY` function secrets
from Phase 2 — no new secrets required.

## 1. Deploy the function

```bash
supabase functions deploy fub-activity-sync --no-verify-jwt --project-ref cnmipfxwqnbtkohfixkf
```

## 2. Apply the migrations

Apply `0009_bayway_activity_view.sql` (the view),
`0010_schedule_fub_activity_sync.sql` (the 15-min cron), and
`0011_activities_feed_index.sql` (the feed index) via your usual migration
path (`supabase db push`, or paste into the SQL editor).

## 3. Trigger a first run manually (PowerShell-safe)

PowerShell aliases `curl` to `Invoke-WebRequest`, which does not accept
`-X`/`-H` the same way. Use `curl.exe`:

```powershell
curl.exe -X POST "https://cnmipfxwqnbtkohfixkf.supabase.co/functions/v1/fub-activity-sync" -H "Authorization: Bearer <ANON_KEY>" -H "Content-Type: application/json"
```

Then open **Sync Status** in the app — a "FollowUpBoss activity (Bayway)" row
should show a recent run with a nonzero "synced" count. The feed appears on
`/bayway/activity`.

## 4. Verify field shapes on first run (important)

`_shared/fub-activity.ts` is written from FollowUpBoss's documented API shape.
On the first live run, confirm against your account and adjust if needed:

- **Endpoints / list keys:** `/calls`, `/textMessages`, `/notes`,
  `/appointments`, `/emails`. If a response's top-level array key differs,
  update the `listKeys` argument for that fetcher.
- **Dates:** `occurredAt()` per-type field priority (e.g. appointments use
  `date`/`start`). If rows land with null `occurred_at`, the date field name
  differs — add it to `OCCURRED_FIELDS`.
- **Snippets:** `snippet()` per-type body/subject fields.
- **Contact link:** activities resolve their contact via `personId`. If your
  payloads nest it differently, extend `mapActivity`'s `personId` lookup.

### Texts and emails are omitted (confirmed on the live account)

FollowUpBoss will not list `/textMessages` or `/emails` account-wide — both
return `400` demanding a per-person filter (`personId`/`threadId`/etc.). The
sync fetches each type in its own try/catch, so these two are **skipped** (with
the reason recorded in `sync_log.message` under `skipped ...`) while
`/calls`, `/notes`, and `/appointments` — which do list globally — flow into
the feed. Adding texts/emails later means either per-contact fetching or a
FollowUpBoss webhook; it's deliberately out of the current scope.

## Notes

- Read-only: the function only GETs from FUB and writes to our own tables.
- First run is bounded to the last 90 days; subsequent runs are incremental
  from the last successful run (`sync_log` source `fub-activity`).

## Emails and replies (2026-12-11, spec 2026-12-10 Replies)

- Emails now sync with a direction (inbound / outbound). FUB's email `status` gives the direction: `Received` is inbound, `Sent` outbound, `Failed` none (never sent, not a touch). FUB's email payload has no sender (`addresses.from` is always empty), so `FUB_MY_EMAILS` (function secret, comma-separated, default chandler@baywayhtx.com) is only a fallback for payloads without a status. Sent emails in FUB are automated action-plan drips (they carry `actionPlanId`); a drip doesn't count as Chandler's touch and doesn't clear a reply. The email text is `bodyExcerpt`. Migration 0090 backfills the direction of FUB emails stored before this (from `raw.status`), so past replies show without waiting for a re-fetch. Texts take their direction from FUB's `isIncoming` flag only.
- The per-contact email pass checks contacts touched since the last run every 2 minutes, and every 15 minutes starts a "wide" round that also checks every board contact, every contact with an open task, and everyone Chandler emailed in 30 days (outbound, or no direction for emails stored before directions existed). The sync_log line shows `email:N (wide done/total)` on a wide run.
- **Time budget.** Each contact is one FUB call, made one at a time. Recent contacts are always fetched first (their window is lost if skipped); the wide contacts follow in contact-id order, and no new fetch starts once the pass has run 60 seconds (`EMAIL_PASS_BUDGET_MS`). A round cut short shows `, continues` and resumes on the next run after the last contact it reached, so every contact is reached even when no single run fits them all.
- **Progress** is in `settings.fub_email_pass`: `wide_at` (when the last complete round began; each wide fetch reaches back to it), plus, while a round is in progress, `cursor` (last contact id fetched), `round_at` (when the round began) and `failed`. A contact whose fetch fails is counted in one `skipped` entry and doesn't stop the pass; a round with any failure doesn't move `wide_at`, so the next round re-checks everyone from the same point. Progress is written only after that run's emails are stored. A 404 for a contact (person deleted in FUB) counts as no emails, not a failure, so it can't hold the round.
- Recent contacts are not under the 60-second budget (they're normally a handful). The exception is the very first run, which reaches back 90 days and can list many contacts; that run can take longer. A wide run always fetches at least one wide contact, even if the recent ones used the whole budget, so a round can't stall.
- On a run that isn't wide, a recent contact whose fetch fails (anything but a 404) loses that run's window, unless the contact is also in the wide set (board, open task, or emailed in 30 days), where the next wide round covers it.
- FUB has an `emailsCreated` webhook. Only the FUB **account owner** can register webhooks. If the owner registers `emailsCreated` to this project's `fub-webhook` URL (with `?secret=`), replies land within a minute; until then the 15-minute pass is the mechanism.
- VERIFY on the first live webhook email: the `/emails/:id` response shape (`email` key or the record itself).
