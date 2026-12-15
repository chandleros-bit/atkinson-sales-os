# Record page (borrower and merchant): Design

**Date:** 2026-12-10
**Status:** Design approved 2026-12-10; visual notes added 2026-12-11 for the Relate restyle. Nothing built.
**Mockups:** [Sales OS borrower panel canvas](https://claude.ai/artifact/3rQv7jYnZcYeM3aXHtd21H). Artboards: "Desktop: panel docked beside Pipeline" (side panel), "Phone: full-screen borrower", "v2 Desktop: borrower full page, two columns". Where v1 and v2 differ, v2 wins. Names and numbers are samples.
**Build order:** 3 of 6. Needs the navigation and pipeline specs from 2026-12-10.
**Visual style:** follows `2026-12-11-relate-restyle-design.md` (merge that branch first). The mockups on the canvas predate the restyle: take layout and content from them, colors and shapes from the visual notes below.
**Replaces:** `PersonSheet.jsx` (the small centered popup with Hot / Warm / Cold, Schedule and tabs).
**Builds on:** `2026-11-23-workbench-v2-design.md` (section 11 Open file and section 12 After the call), `2026-11-05-docs-in-os-design.md`, `2026-10-18-quick-actions-writeback-design.md`, `2026-10-30-arive-loans-import-design.md`, `2026-11-03-temperature-forecast-briefings-design.md`.

---

## Problem

Opening a person shows a small popup with no Call or Text button, no loan facts and no docs. Phone numbers aren't tappable. Everything you'd want before a call is spread across Pipeline, Loans, Tasks and FUB.

## 1. One page for both businesses

One component, `RecordPage`, configured per business the way `Contacts.jsx` uses `CONFIGS[biz]`. The layout, the actions and their positions never change between businesses. Only the **facts** block differs:

| Bayway facts | MPG facts |
|---|---|
| Loan amount, purchase price, program, rate lock (status and expiry), lender, target close, source | Monthly processing volume, current processor, pricing model (for example dual pricing), statement status, POS, source |

## 2. How it opens

- **Side panel:** clicking a name anywhere (Today, Pipeline, People, search) opens it from the right, about 480 to 540 px wide. The page behind stays visible and usable. Esc or X closes it.
- **Full page:** an expand button in the panel header opens `/people/:id`, the two-column layout (section 4). The URL is stable, so Slack alerts, briefing emails and Duet hand-offs can link straight to a person.
- **Phone:** always full screen at `/people/:id`, with Call, Text, Note and Say it pinned to the bottom in the thumb zone.

## 3. Header (all three layouts)

- Avatar initials, name, and one line: loan type or business name · city · source CRM.
- Chips: stage with days in stage ("Application Received · day 12"), temperature (Hot / Warm / Cold, the existing `TemperaturePicker`), and "Last touch 3 days ago" in amber when the deal is quiet (pipeline spec).
- Actions, in this order: **Call** (`tel:` with `callAttrs`, so `PostCallHost` asks for the outcome), **Text** (`sms:` with the number, opens Messages on his phone; Sales OS never sends texts), **Email** (`mailto:`), **Book** (opens `ScheduleEvent`), **Move stage** (writes through `crm-action set_stage`).
- Phone number and email under the actions, both tappable.
- A small chip when a bot is involved: "Bot paused: you're talking to him" or "Bot is following up". Hidden when no bot touches this person.

## 4. Body

### Side panel and phone (one column, top to bottom)

1. Next step card
2. Stage track
3. Facts
4. People on the deal
5. Docs
6. Timeline
7. Command box (pinned to the bottom of the panel)

### Full page (two columns)

- **Left column (about 360 px), the facts:** Facts, Stage track with this stage's quiet limit ("Quiet limit for this stage: 5 days. Last touch 3 days ago."), Docs, People.
- **Right column, what's happening:** Next step card, Where it stands summary, Timeline, Command box.

### Next step card

The dark card style from Workbench v2 Next up. Shows the next open task or cadence step, how overdue it is, and three actions: **Call now**, **Tomorrow** (snooze to tomorrow 9 AM), **Done**. Done runs the same outcome flow as Today (Talked, Voicemail, No answer, Bad number; see the Today spec section 5). Here Bad number only logs the call with no follow-up; flagging the number so the queue and dialer skip it comes with the Today plan (owner decision 2026-12-14). With no open next step, the card reads "No next step" in amber with an **Add one** button, because a deal without a next step is the one that slips.

### Stage track

One bar from lead to funded in three groups, Lead / In process / Closing, matching the pipeline spec. Filled segments for stages passed, the current stage highlighted. MPG uses its own stages.

### Facts: where they come from and who can edit them

- **Bayway, an Arive file exists** (matched loan in the `loans` import): facts are **read-only** and labeled "From Arive, imported {date}". Arive is the source of truth; Sales OS never edits loan facts.
- **Bayway, no Arive file yet:** four **quick fields** Chandler can edit inline: price range, program interest (Conventional, FHA, VA, USDA, DSCR, Bank statement, P&L, Other), timeline (Now, 1 to 3 months, 3 to 6 months, 6+ months), credit range (under 620, 620 to 679, 680 to 739, 740+). Saved in a new Sales OS table `lead_quick_facts` (contact_id, field, value, updated_at; owner-only RLS). When an Arive file appears, the quick fields hide and Arive facts show.
- **MPG:** facts are **editable** and write back to Zoho custom fields through `crm-action` (the existing write-back path). If a write fails, the field shows the old value with "Couldn't save to Zoho, try again" and nothing is kept locally.

### People on the deal

Bayway: buyer's agent (from `useLoanAgents` or the Partners profile), title company, and any co-borrower. Each opens their own record. MPG: owner and any other contacts on the Zoho lead.

### Docs

The existing borrower docs (`borrower_docs`, `useBorrowerDocs`): each outstanding doc with days since requested, the oldest in amber. **Text a reminder** opens one drafted `sms:` listing every outstanding doc (the Workbench v2 "Remind about all N" behavior). For MPG this block tracks statements (requested, received, reviewed).

### Where it stands (full page only)

Two or three plain sentences on the deal's situation. Generated by the same nightly job that writes Priority Leads notes, and regenerated right after a call is logged for this person. Shows "Updated {time}". Never generated on page open, so the text doesn't shift while reading.

### Timeline

- Tabs: **Conversation** (default; calls, emails, notes, and texts once the business line exists), **Notes**, **Tasks**, **Files**.
- Emails and texts render as left / right bubbles; calls and notes as one-line rows.
- **Sync events** (stage changed by sync, tags added, records updated) are hidden by default behind a "Show sync events (N)" checkbox.
- Texts sent from Chandler's personal iMessage do not appear. The Replies spec covers how texts arrive later.

### Command box

A single input with a mic button (`useSpeech`), placeholder "Add a note, or: push the lock call to Friday 10am".

- **Plain text** is saved as a note (FUB or Zoho through `crm-action`).
- **Commands** in v1, scoped to this one person: reschedule the next step, add a task with a date, set temperature, move stage. Parsing extends `parseVoiceTask` in `voiceTask.js`.
- Before any command runs, a one-line preview with Confirm and Cancel: "Move 'Call about rate lock' to Fri 10:00 AM. Confirm?" Enter confirms.
- If the text could be either a note or a command, it shows the command preview with a "Save as note instead" link.
- No sending of texts or emails from the box in v1.

## Visual notes

- **Side panel:** `bg-panel`, full height, `border-l border-line`, `shadow-float`, 480 to 540px wide. No backdrop, so the page behind stays usable. Expand and Close are 36px icon buttons, secondary pills.
- **Header:** name in `title` (24px, tight tracking) and `--heading`; the one-line subtitle in `--muted`. Stage chip is a pill in the person's business colors (`--bay-soft` / `--bay-line` / `--bay-ink`, or the MPG set). Temperature uses the restyled pill `TemperaturePicker`. "Last touch" is `caption` `--warn-ink` when quiet.
- **Actions:** **Call** is the one primary pill (`Button` primary, `--chrome`). Text, Email, Book and Move stage are secondary pills. 40px tall on desktop, 44px on phone.
- **Next step card:** the night card (`--night` midnight navy, `rounded-card`). Call now is a white pill with `--night` text; Tomorrow and Done are outlined pills in `--night-edge`. "No next step" swaps the card for a `--warn-bg` / `--warn-line` card with an **Add one** primary pill.
- **Stage track:** 6px segments, `rounded-full`. Passed stages in the business color, the current stage in the business ink, upcoming in `--line`.
- **Facts:** a two- or three-column grid inside a `cc-card`; labels `caption` `--dim`, values `lead`. "From Arive, imported {date}" in `caption` `--dim`. Quick fields are inline inputs, `rounded-lg`, `border-line2`, with the `--focus` ring.
- **Docs:** `--warn-bg` block with `--warn-line` border, `rounded-lg`; the oldest doc's age in `--warn-ink`; **Text a reminder** is a secondary pill.
- **Where it stands:** a `--panel2` well, `rounded-lg`, label in `micro` uppercase `--dim`.
- **Timeline:** inbound emails and texts are `--panel2` bubbles; outbound are `--chrome` bubbles with white text; both `rounded-lg` with the corner nearest the sender at 8px. Calls and notes are one-line rows inside `border-line` boxes. Tabs: active tab `--text` weight 600 with a 2px `--chrome` underline.
- **Command box:** input `rounded-lg`, 44px, `border-line2`; mic is a secondary pill icon button; Send is the primary pill. The confirm preview is a one-line `--chrome-soft` strip with Confirm (primary pill) and Cancel (ghost).
- **Bot chip:** `rounded-full`, `--chrome-soft` fill, `--chrome` text, `caption` weight 600.
- **Phone:** the thumb bar (Call, Text, Note, Say it) is white with `shadow-float` upward; Call is the primary pill, the rest secondary pills, all 52px tall.

## 5. Out of scope

- Sending texts or emails from Sales OS.
- Editing Arive loan facts.
- A command bar for the whole app (this box is per person).

## Testing

- `RecordPage.render.test.jsx`: same action order for Bayway and MPG; Bayway facts read-only when a loan is matched; quick fields when not; MPG field write-back success and failure; bot chip states; side panel vs full page vs phone layout.
- `recordFacts.test.js`: Arive match wins over quick fields; quick fields hide once a file exists.
- `voiceTask.test.js`: new commands (reschedule, task with date, temperature, stage) and the note-vs-command fallback.
- Timeline: sync events hidden by default and counted; bubble vs row rendering by type.
- Accessibility: every action is a real `<a>` or `<button>`, 44 px targets on phone.
