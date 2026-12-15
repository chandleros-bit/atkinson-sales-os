# Claude Duet setup (spec 2026-12-10 Duet)

Duet never sends anything and never touches the Sales OS database. It reads
and writes FollowUpBoss through the Composio connector on your Claude account.
Everything it writes is labeled CA.

## Before turning anything on

1. **Composio in Duet.** In Duet, ask it to read one FUB contact's notes and custom fields through Composio. Anthropic's Duet help doesn't mention custom connectors, so this is a test. If Duet can't see Composio, stop: the plan needs another path.
2. **FUB custom fields.** In FUB (Admin > Custom Fields) create, as text fields:
   - `CA Quiet Info`
   - `CA Enrich Status`
   - `CA Enrich Checked`
   - the Database Opportunity Agent fields
3. **Check their API names** with `GET /v1/customFields`.
   - `quiet-publish` finds `CA Quiet Info` by label, so any API name works as long as it is plain letters, digits and underscores (FUB's usual `customCAQuietInfo`); the function refuses anything else.
   - `v_enrich_progress` (migration 0091) reads `customCAEnrichStatus` and `customCAEnrichChecked`. If FUB named them differently, edit those two names in 0091 before applying it.
4. **Apply migration 0091.** It adds the draft note id and the enrichment view. Don't apply 0092 yet.
5. **Deploy.** Merging to main runs the "Deploy Supabase functions" workflow. This branch changes `_shared/`, so the workflow redeploys every function in `deploy.json`, not just the ones below. The ones that actually change behavior:
   - `quiet-publish` (new)
   - `fub-activity-sync` (bot-note sweep into Drafts)
   - `fub-sync` (asks FUB for all fields, so custom fields land in `contacts.raw`)
   - `fub-webhook` (same all-fields read; bot notes typed `bot_note`)
   - `crm-action` (shares `_shared/fub-activity.ts`, which types bot notes)
   - `daily-briefing` (regenerated bundle with the shared quiet rule)

   Contacts only get their custom fields after the next hourly full people refresh. To force it now, call `fub-sync` with `?full=1`.
6. **Apply migration 0092 last.** It schedules `quiet-publish` weekdays at 12:30 UTC. Apply it after the function is deployed and the FUB field exists.
7. **Run quiet-publish once** from the SQL editor: `select private.invoke_edge('quiet-publish', 150000);`. Check:
   - a few quiet contacts now carry the `CA Quiet` tag and a `CA Quiet Info` line in FUB;
   - Sync Status shows "Quiet deals to FUB (for Duet)".

   What to expect on the first run:
   - It refuses to run if more than 25 contacts would be untagged and that is more than half of the currently tagged ones (a circuit breaker against a bad fetch). If that's really what you want, call the function as the signed-in owner with `?force=1`. Cron can't force.
   - It skips contacts already tagged with an unchanged line.
   - It stops starting new writes after about 120 seconds. The log says "partial: N left", and the next run picks up the rest.
8. **Run Routine 2 once by hand** (below) and follow one draft end to end:
   1. The note appears in FUB.
   2. Within a few minutes (fub-activity-sync runs every 2 minutes) there's a row in Drafts, and it shows in Today under Handed to you.
   3. Review, then approve, opens Outlook.
   4. A FUB note is logged on approve.
   5. The contact's quiet days did not reset (the bot note is stored as `bot_note`).
9. **Then schedule both routines** in Duet.

## How bot drafts get in

`fub-activity-sync` sweeps the stored bot notes from the last 14 days into Drafts, so a draft that failed once is retried on the next run. A draft you delete (not skip) within 14 days of its note comes back; skipped and approved drafts stay in the table and don't. Duet must write plain text notes in the exact format below. HTML-wrapped notes are tolerated.

## Timing

`quiet-publish` runs at 12:30 UTC on weekdays: 6:30 AM CST in winter, 7:30 AM CDT in summer. pg_cron doesn't follow daylight time. Set Routine 2 to 7:30 AM in winter and 7:45 AM in summer (March to November), so it always reads fresh tags.

## Routine 1: past-client enrichment, nightly 10:00 PM

> Each night, take the next 25 contacts in Follow Up Boss whose source is Past Client and whose "CA Enrich Checked" field is empty, oldest first. For each, look up the person in TitlePro247 (use the browser; I'm already signed in). Write what you find into the Follow Up Boss fields listed in my Database Opportunity Agent instructions, set "CA Enrich Status" to matched, needs title rep, or not found, and set "CA Enrich Checked" to today's date. Don't change any other field, tag or stage, and don't contact anyone. When the batch is done, post one line here: how many you checked, matched, and need the title rep.

Sign in to TitlePro247 in Duet's browser yourself; Duet doesn't hold the password.

## Routine 2: quiet-deal follow-up drafts, weekdays 7:30 AM

> Each weekday morning, find Follow Up Boss contacts tagged "CA Quiet", sorted by the days over limit in their "CA Quiet Info" field, most first. Skip anyone who already has a note titled "CA bot draft" from the last 7 days. For up to 5 people, read their last few notes and emails and their stage, then write a short, plain follow-up email in my voice: no exclamation points, no em dashes, no salesy phrasing, and one clear next step. Save it as a Follow Up Boss note on that contact with the subject "CA bot draft" and this exact body format:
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
