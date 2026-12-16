# Claude Duet setup (spec 2026-12-10 Duet)

Duet never sends anything and never touches the Sales OS database. It reads
and writes FollowUpBoss through the Composio connector on your Claude account.
Everything it writes is labeled CA.

No FUB custom fields are used (the shared account doesn't allow them). Duet
and Sales OS talk through three kinds of things, all created on first use, so
there is no FUB admin setup:

- **`CA Quiet` tag.** Sales OS puts it on quiet Bayway contacts and takes it off when they're no longer quiet.
- **`CA Enrich` tags.** Duet adds exactly one per past client it has looked up: `CA Enrich Matched`, `CA Enrich Needs Title Rep` or `CA Enrich Not Found`. A past client with none of the three is next in line.
- **Notes.** Drafts are `[CA bot draft]` notes and enrichment results are `[CA enrich]` notes (formats below). Sales OS stores both as `bot_note`, so neither counts as a touch or resets a contact's quiet days.

## Before turning anything on

1. **Composio in Duet.** In Duet, ask it to read one FUB contact's notes and tags through Composio, and to add and remove a tag on a test contact. Anthropic's Duet help doesn't mention custom connectors, so this is a test. If Duet can't see Composio, stop: the plan needs another path.
2. **Migration 0091 is already applied** (draft note id, first enrichment view). **Apply migration 0093** next: it rebuilds the enrichment view from `[CA enrich]` notes (same columns, so the app needs no change). Don't apply 0092 yet.
3. **Deploy.** Merging to main runs the "Deploy Supabase functions" workflow. This branch changes `_shared/`, so the workflow redeploys every function in `deploy.json`, not just the ones below. The ones that actually change behavior:
   - `quiet-publish` (tag only)
   - `fub-activity-sync` (bot-note sweep into Drafts; enrich notes ignored by the sweep)
   - `fub-webhook` (bot notes typed `bot_note`)
   - `crm-action` (shares `_shared/fub-activity.ts`, which types bot notes)
   - `daily-briefing` (regenerated bundle with the shared quiet rule)
4. **Run quiet-publish once by hand.** From the SQL editor: `select private.invoke_edge('quiet-publish', 150000);`. Check:
   - a few quiet contacts now carry the `CA Quiet` tag in FUB, and their other tags are unchanged;
   - Sync Status shows "Quiet deals to FUB (for Duet)".

   What to expect on the first run:
   - It writes the tag only. It skips contacts already tagged `CA Quiet` and reads each person's live tags from FUB before writing, since FUB replaces the whole tag list on a write.
   - It refuses to run if more than 25 contacts would be untagged and that is more than half of the currently tagged ones (a circuit breaker against a bad fetch). If that's really what you want, call the function as the signed-in owner with `?force=1`. Cron can't force.
   - It stops starting new writes after about 120 seconds. The log says "partial: N left", and the next run picks up the rest.
5. **Run the Routine 2 test** (below, by hand) and follow one draft end to end:
   1. The note appears in FUB.
   2. Within a few minutes (fub-activity-sync runs every 2 minutes) there's a row in Drafts, and it shows in Today under Handed to you.
   3. Review, then approve, opens Outlook.
   4. A FUB note is logged on approve.
   5. The contact's quiet days did not reset (the bot note is stored as `bot_note`).
6. **Run one Routine 1 test, a single contact.** Tell Duet to do Routine 1 for one past client only. Check:
   1. FUB shows one `CA Enrich` tag and a `[CA enrich]` note on that contact.
   2. After the next activity sync, Today's Bot block shows that contact in its enrichment line (1 checked).
7. **Apply migration 0092.** It schedules `quiet-publish` weekdays at 12:30 UTC. Apply it only after steps 4 to 6 look right.
8. **Schedule both routines** in Duet.

## How bot notes get in

`fub-activity-sync` stores every note that opens with `[CA bot draft]` or `[CA enrich]` as a `bot_note` activity. It sweeps the draft notes from the last 14 days into Drafts, so a draft that failed once is retried on the next run; enrich notes are left alone there and read by the enrichment view instead. A draft you delete (not skip) within 14 days of its note comes back; skipped and approved drafts stay in the table and don't. Duet must write plain text notes in the exact formats below, with the marker as the first line. HTML-wrapped notes are tolerated.

`quiet-publish` tags every quiet Bayway contact, Attempted leads included, so Today and FUB agree. Routine 2 skips the Attempted stage itself. `quiet-publish` only adds `CA Quiet` to contacts that don't carry it yet. If you remove the tag by hand from a contact that is still quiet, it comes back on a later run.

The enrichment note:

```
[CA enrich]
status: matched | needs title rep | not found
checked: YYYY-MM-DD
---
{what Duet found: the Database Opportunity Agent data, free text}
```

`status` must be one of the three values, and `checked` a plain date. Today's Bot block counts the newest `[CA enrich]` note per past client.

## Timing

`quiet-publish` runs at 12:30 UTC on weekdays: 6:30 AM CST in winter, 7:30 AM CDT in summer. pg_cron doesn't follow daylight time. Set Routine 2 to 7:30 AM in winter and 7:45 AM in summer (March to November), so it always reads fresh tags.

## Routine 1: past-client enrichment, nightly 10:00 PM

> Each night, take the next 25 contacts in Follow Up Boss whose source is Past Client and who carry none of the tags "CA Enrich Matched", "CA Enrich Needs Title Rep" or "CA Enrich Not Found", the ones added to Follow Up Boss longest ago first. For each, look up the person in TitlePro247 (use the browser; I'm already signed in). First write a Follow Up Boss note on the contact with the subject "CA enrich" and this exact body format, with what you found from my Database Opportunity Agent instructions below the line:
>
> ```
> [CA enrich]
> status: matched | needs title rep | not found
> checked: YYYY-MM-DD
> ---
> {what you found}
> ```
>
> Use one status, lower case, and today's date. Only after the note is saved, add exactly one of those three tags to the contact: "CA Enrich Matched" if you found them, "CA Enrich Needs Title Rep" if the title rep has to look, or "CA Enrich Not Found". If the note fails, don't add the tag, so the contact is picked up again tomorrow. Don't change any field, stage or other tag, and don't contact anyone. When the batch is done, post one line here: how many you checked, matched, and need the title rep.

Sign in to TitlePro247 in Duet's browser yourself; Duet doesn't hold the password.

## Routine 2: quiet-deal follow-up drafts, weekdays 7:30 AM

> Each weekday morning, find Follow Up Boss contacts tagged "CA Quiet". There's no field to sort by, so put the ones with the oldest last note or email first. Skip anyone whose stage is "Attempted" (I never reached them, so a follow-up email doesn't fit), and anyone who already has a note titled "CA bot draft" from the last 7 days. For up to 5 people, read their last few notes and emails and their stage, then write a short, plain follow-up email in my voice: no exclamation points, no em dashes, no salesy phrasing, and one clear next step. Save it as a Follow Up Boss note on that contact with the subject "CA bot draft" and this exact body format:
>
> ```
> [CA bot draft]
> bot: quiet_followup
> type: email
> subject: {subject}
> ---
> {body}
> ```
>
> Never send an email, and don't change stages, tags or fields.
