# Replies (email first, texts later): Design

**Date:** 2026-12-10
**Status:** Design approved 2026-12-10; visual notes added 2026-12-11 for the Relate restyle. Nothing built.
**Mockups:** [Sales OS borrower panel canvas](https://claude.ai/artifact/3rQv7jYnZcYeM3aXHtd21H), "Replied to you" group on the v2 Today artboards and the conversation bubbles on "v2 Desktop: borrower full page". The mockups show a text reply; v1 of this spec covers email only. Names and numbers are samples.
**Build order:** 5 of 6. Needs the Today queue and record page specs (2026-12-10).
**Visual style:** follows `2026-12-11-relate-restyle-design.md` (merge that branch first). The mockups on the canvas predate the restyle: take layout and content from them, colors and shapes from the visual notes below.
**Builds on:** `2026-07-13-phase11-activity-feed-design.md` (FUB activity sync, including the per-contact email pass), the Zoho activity sync (`zoho-activity-sync`, calls only today), migration 0027 (`activities.direction`).

---

## Problem

A lead who wrote back is the hottest item of the day, and Sales OS has no place that shows it. Chandler texts clients from his personal iMessage, so Sales OS can't see texts at all; FUB only holds the first automatic text.

## Decisions

1. **v1 is email only.** Texts are added once Chandler sets up a business texting line (FUB texting or a dialer with texting). Until then, texts stay on his phone.
2. **Bayway emails come from FUB**, which already syncs his chandler@baywayhtx.com mail. No new connection.
3. **MPG emails come from Zoho** once Chandler turns on Zoho CRM's email sync for his MPG inbox (a settings change he makes in Zoho, not code). Until it's on, MPG simply has no replies.
4. Sales OS never connects to an inbox directly.

## 1. Getting the emails

### Bayway (FUB)

`fub-activity-sync` already runs a per-contact `/emails` pass (FUB won't list emails account-wide). Changes:

- **Who gets checked:** every contact in an active Sales OS stage (Lead and In process groups), every contact with an open task, and every contact Chandler emailed in the last 30 days. Today's pass may use a narrower set; widen it to this.
- **Direction:** set `activities.direction` for emails to `inbound` or `outbound` from the FUB payload (today `direction` is only set for calls, per migration 0027). If FUB's payload doesn't say, compare the sender address with Chandler's address.
- **Cadence:** every 15 minutes with the existing cron.
- **Webhooks:** check whether FUB's webhooks fire on new emails. If they do, register for them in `fub-webhook` so a reply lands within a minute; keep the 15-minute pass as the backstop. If they don't, the 15-minute pass is the whole mechanism. Record which one applies in `docs/phase-activity-fub-setup.md`.

### MPG (Zoho)

- Add a per-record Emails pass to `zoho-activity-sync`, modeled on the FUB per-contact pass: for each MPG contact in Not Contacted, Initial Lead Follow Up, Open or Submitted, fetch the record's related emails and map them to `activities` with `type = 'email'` and `direction`.
- If Zoho returns no emails because email sync isn't turned on, log "Zoho email sync appears off" once a day in `sync_log` (not an error) and show that line on Sync Status.
- Same 15-minute cadence.

## 2. What counts as a reply

A person is in **Replied to you** when:

- their most recent inbound email is newer than Chandler's most recent outbound email **and** newer than his most recent logged call or note for them, and
- that email isn't from a no-reply or automated sender (a short blocklist: `noreply`, `no-reply`, `notifications`, `mailer-daemon`, and the Arive, title and lender system addresses Chandler adds in Settings).

It leaves the group when:

- Chandler sends an email to that person (picked up by the next sync), or
- he logs a call or note for them, or
- he taps **Done** on the row (stored in `queue_snoozes` with `until` set to the email's time, so the same email never brings it back).

## 3. Where replies show

- **Today:** the Replied to you group (Today spec section 2), oldest first. Each row: name, "emailed 1 hour ago", the first line of the email, **Reply** (`mailto:` with "Re: {subject}"), Done, Snooze. Replies join the current batch right away.
- **Record page timeline:** inbound emails as left bubbles, outbound as right bubbles, in the Conversation tab.
- **Sidebar:** the Today count includes replies.

## 4. Texts later

When a business texting line exists, its texts write to `activities` with `type = 'text'` and `direction`, through whatever sync or webhook that service offers. Nothing else changes: the reply rule in section 2 already compares "most recent inbound" across emails and texts, so texts start appearing in Replied to you and in the timeline without a redesign. That work gets its own short spec when the line is chosen.

## Visual notes

- **Replied to you rows** (Today): same row style as the Today spec. Name weight 600, then "emailed 1 hour ago" in `--dim`; the first line of the email in `--muted`, one line, truncated with an ellipsis. **Reply** is the small primary pill; Done and Snooze the round secondary icon buttons.
- **Timeline bubbles** (record page): inbound `--panel2`, outbound `--chrome` with white text, per the record page visual notes. The email subject sits above the bubble in `caption` weight 600.
- **Sync Status line** for "Zoho email sync appears off": `--warn-ink` text with a `--warn` dot, not an error style.
- **Settings, automated senders list:** a `cc-card` with one address per row and a secondary pill **Add address**; inputs `rounded-lg`.

## Out of scope

- Reading or sending from Outlook directly.
- Texts in v1.
- AI summaries of replies (the record page's Where it stands covers the person).

## Testing

- `replies.test.js`: the reply rule (inbound newer than outbound, call and note), the automated-sender blocklist, Done not bringing the same email back, a new inbound bringing the person back.
- FUB sync tests: direction set for emails, the widened contact set.
- Zoho sync tests: email mapping, the "email sync appears off" log once a day.
- Today render test: Replied to you rows and their actions.
