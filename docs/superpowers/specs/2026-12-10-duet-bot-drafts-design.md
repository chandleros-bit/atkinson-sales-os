# Duet routines and bot drafts through FUB: Design

> **2026-12-15:** FUB custom fields aren't available; quiet uses the tag only and enrichment uses tags plus a `[CA enrich]` note; see `docs/duet-setup.md`.

**Date:** 2026-12-10
**Status:** Design approved 2026-12-10; visual notes added 2026-12-11 for the Relate restyle. Nothing built.
**Mockups:** [Sales OS borrower panel canvas](https://claude.ai/artifact/3rQv7jYnZcYeM3aXHtd21H), "Handed to you" on the v2 Today artboards and the bot chip on the v2 borrower page. Names and numbers are samples.
**Build order:** 6 of 6. Needs the pipeline quiet limits and Today queue specs (2026-12-10).
**Visual style:** follows `2026-12-11-relate-restyle-design.md` (merge that branch first). The mockups on the canvas predate the restyle: take layout and content from them, colors and shapes from the visual notes below.
**Builds on:** migration 0072 (`bot_drafts`), `src/lib/drafts.js` (approve opens Outlook through `mailto:`, logs a FUB note through `crm-action`, learning-loop fields), the Database Opportunity Agent spec (Bayway Engine), `fub-activity-sync` (notes).

---

## Problem

The Bayway Engine bots need somewhere to run that doesn't require hosting or babysitting, and their output has to land where Chandler already works. Claude Duet runs in the background on its own cloud computer, checks connected apps every few hours, keeps working with the laptop closed, and asks before sending anything. It reaches FUB through the Composio connector already on Chandler's Claude account. It can't send texts or make calls, and it isn't real-time, so it only gets jobs that fit those limits.

## Decisions

1. **Duet starts with two jobs:** past-client enrichment (the Database Opportunity Agent) and follow-up drafts for quiet Bayway deals.
2. **Duet only writes to FUB.** It never touches the Sales OS database. Enrichment results go into FUB custom fields; drafts go onto the contact as a tagged FUB note. Sales OS's normal sync turns those notes into `bot_drafts` rows.
3. **Duet never sends anything.** Chandler approves in Sales OS, which opens the email in Outlook, as Drafts does today.
4. **Drafts are Bayway only** in v1. Zoho blocks listing notes account-wide (admin-only), so the note-tag path doesn't work for MPG yet.
5. **Sales OS computes "quiet"**, not Duet. The rule lives in one place (`quietDeals()`, pipeline spec), and Sales OS publishes it to FUB for Duet to read.
6. Sending borrower names, loan amounts and closing dates to an AI provider is allowed under Bayway's compliance answer of 2026-11-16.

## 1. Sales OS: publish quiet deals to FUB

A new scheduled edge function, `quiet-publish`, weekdays at 6:30 AM Central (pg_cron, `CRON_SECRET` gate like the others):

- Runs `quietDeals()` for Bayway.
- For each quiet contact: adds the FUB tag `CA Quiet` and sets the FUB custom field `CA Quiet Info` to one line, for example `Application Received · 6d without a touch · limit 5`.
- For each contact that has the tag but is no longer quiet: removes the tag and clears the field.
- Writes through the existing FUB client in `_shared/fub.ts`. Touches only the `CA Quiet` tag and the `CA Quiet Info` field, nothing else, in line with the rule that everything Chandler builds in the shared FUB account is labeled `CA` and changes nothing for other users.
- Logs to `sync_log` as `quiet-publish`.

## 2. The draft note format

Duet writes each draft as a FUB note on the contact:

- **Note subject:** `CA bot draft`
- **Note body:**

```
[CA bot draft]
bot: quiet_followup
type: email
subject: {email subject}
---
{email body}
```

The first line is the marker. `bot` matches a key in `BOT_LABEL` (add `quiet_followup: 'Quiet follow-up'`). `type` maps to `bot_drafts.draft_type`.

## 3. Sales OS: notes to drafts

In `fub-activity-sync`, after notes are fetched:

- A note whose body starts with `[CA bot draft]` is parsed and inserted into `bot_drafts`: `business_id 'bay'`, `bot`, `draft_type`, `contact_id`, `to_name` and `to_email` from the contact, `subject`, `body`, `original_subject`, `original_body`, `status 'waiting'`, and `meta.fub_note_id`.
- Idempotent: a unique index on `(meta->>'fub_note_id')` for rows that have it, so a re-sync never makes a second draft.
- A note that doesn't parse (missing `---`, empty body) is skipped and logged as a warning with the note id.
- **Bot notes are not human touches.** They're stored in `activities` with `type = 'bot_note'` (not `note`), excluded from `humanTouchAt`, from the record page's Notes tab and from Priority Leads scoring. Otherwise a draft would reset the quiet clock it was written to fix.

From there, the existing Drafts flow handles it: the draft shows in **Handed to you** on Today and in the Drafts saved list; approve opens Outlook with `composeUrl()`, logs a FUB note through `crm-action`, and the learning-loop fields (change size, skip reason, outcome) work unchanged.

## 4. Enrichment results in FUB

Duet writes the fields defined in the Database Opportunity Agent spec, plus two status fields so progress is visible:

- `CA Enrich Status`: `matched`, `needs title rep`, `not found`.
- `CA Enrich Checked`: the date of the lookup.

Sales OS reads them from the synced contact (`contacts.raw` custom fields) to show the Bot block on Today: "Last night: 25 checked, 19 matched, 6 need the title rep" and overall progress against the Past Client source.

## 5. The two Duet routines

Set up in the Duet app by Chandler. Text to paste is in the appendix.

### Routine 1: Past-client enrichment

- **When:** nightly at 10:00 PM.
- **What:** the next 25 FUB contacts with source Past Client and no `CA Enrich Checked`, oldest first. Look each up in TitlePro247 in Duet's own browser; write the result fields and status to FUB.
- **Sign-in:** Chandler signs in to TitlePro247 in Duet's browser himself. Duet doesn't hold the password.
- **Report:** one line in the Duet thread when the batch is done.
- **Pace:** 500+ past clients at 25 a night takes about three weeks. Slow on purpose so background work doesn't use up the plan limits Chandler needs for daytime work.

### Routine 2: Quiet-deal follow-up drafts

- **When:** weekdays at 7:30 AM (after `quiet-publish` at 6:30; drafts reach Sales OS by the next 15-minute sync, well before the 9 to 11 call block).
- **What:** FUB contacts tagged `CA Quiet`, most days over the limit first. For each, read the last few notes, emails and the stage, and write one short email in Chandler's voice as a `CA bot draft` note.
- **Cap:** 5 drafts a day.
- **Skips:** anyone with a `CA bot draft` note in the last 7 days.
- **Never:** send email, change stages, change tags or fields other than its own notes.

## 6. Checks before turning it on

1. In Duet, confirm the Composio connector shows up and can read and write FUB notes and custom fields. Anthropic's Duet help page doesn't mention custom connectors, so this has to be tested, not assumed. If Composio isn't available in Duet, stop and revisit decision 2.
2. Create the FUB custom fields: `CA Quiet Info`, `CA Enrich Status`, `CA Enrich Checked`, plus the Database Opportunity Agent fields.
3. Ship sections 1 and 3, then run Routine 2 once by hand and check one draft end to end: note in FUB, row in `bot_drafts`, shows on Today, approve opens Outlook, FUB note logged, quiet clock not reset by the bot note.
4. Then schedule both routines.

## Visual notes

- **Handed to you rows** (Today): normal queue rows, not a second night card (restyle rule 6). Each carries the bot chip: `rounded-full`, `--chrome-soft` fill, `--chrome` text, "Bot". **Review** is the small primary pill; it opens the existing Drafts review, which already picks up the restyle.
- **Bot block** (Today right column): a `cc-card`; "Drafts waiting: N" with a `--chrome` link to the Drafts list; the enrichment line ("Last night: 25 checked, 19 matched, 6 need the title rep") in `--muted`, with an overall progress bar (6px, `--line` track, `--heading` fill: neutral, per restyle rule 2).
- **Record page bot chip:** the same pill style; "Bot paused: you're talking to him" or "Bot is following up".
- **Sync Status:** `quiet-publish` appears in the existing sync list with the same green / amber / red dot as the other jobs.

## Out of scope

- MPG drafts (needs a per-record Zoho Notes pass first).
- Duet writing to Supabase.
- Duet sending email or texts.
- Partner prospecting, the Thursday newsletter and MPG prospect research. These are the next Duet jobs once these two run well.

## Testing

- `quiet-publish` tests: tag added for quiet contacts, removed when no longer quiet, only `CA` tag and field touched.
- Note parser tests: valid draft, missing marker, missing `---`, empty body, unknown `bot` key falls back to the label "Bot".
- Sync tests: idempotent on `fub_note_id`; bot notes stored as `bot_note`; `humanTouchAt` ignores them; Priority Leads scoring ignores them.
- Today render test: a synced draft appears in Handed to you.

## Appendix: routine text for Duet

**Routine 1, nightly 10:00 PM**

> Each night, take the next 25 contacts in Follow Up Boss whose source is Past Client and whose "CA Enrich Checked" field is empty, oldest first. For each, look up the person in TitlePro247 (use the browser; I'm already signed in). Write what you find into the Follow Up Boss fields listed in my Database Opportunity Agent instructions, set "CA Enrich Status" to matched, needs title rep, or not found, and set "CA Enrich Checked" to today's date. Don't change any other field, tag or stage, and don't contact anyone. When the batch is done, post one line here: how many you checked, matched, and need the title rep.

**Routine 2, weekdays 7:30 AM**

> Each weekday morning, find Follow Up Boss contacts tagged "CA Quiet", sorted by the days over limit in their "CA Quiet Info" field, most first. Skip anyone who already has a note titled "CA bot draft" from the last 7 days. For up to 5 people, read their last few notes and emails and their stage, then write a short, plain follow-up email in my voice: no exclamation points, no em dashes, no salesy phrasing, and one clear next step. Save it as a Follow Up Boss note on that contact with the subject "CA bot draft" and this exact body format:
> `[CA bot draft]` / `bot: quiet_followup` / `type: email` / `subject: {subject}` / `---` / `{body}`
> Never send an email, and don't change stages, tags or fields.
