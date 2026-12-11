# Today (one queue): Design

**Date:** 2026-12-10
**Status:** Design approved 2026-12-10. Nothing built.
**Mockups:** [Sales OS borrower panel canvas](https://claude.ai/artifact/3rQv7jYnZcYeM3aXHtd21H), artboards "v2 Desktop: Today as a queue you clear" and "v2 Phone: Today with swipe". The v1 Today artboards are superseded. Names and numbers are samples.
**Build order:** 4 of 6. Needs navigation, pipeline quiet limits and the record page (all 2026-12-10).
**Supersedes:** the page layout in `2026-11-23-workbench-v2-design.md` sections 1, 4, 5, 6, 7, 9 and 10, and Overview as the landing page (`2026-11-22-overview-workbench-redesign-design.md`).
**Keeps from Workbench v2, unchanged:** section 2 new-lead banner, section 3 hard dates, section 11 Open file, section 12 After the call (with the outcome rules below), section 13 assistant view, section 14 end-of-day wrap, and the keyboard shortcuts in section 5.

---

## Problem

Overview and Workbench both try to be the start of the day. Overview is about two screens of month-level cards; Workbench splits the day into three lists you choose between. Neither gives one answer to "what do I do now", and nothing shows how much is left.

## What Today is

One list you work down to zero. It answers what to do now. How you're pacing sits in a narrow right column; the month moves to Reports.

## 1. Layout

**Desktop:** header, then the queue (about 2/3 width), then the right column.

- **Header:** date, "Today", the global business switch, **+ New**. No greeting paragraph and no morning brief (the briefing email and Slack post already do that job).
- **Above the queue, carried over from Workbench v2:** the new-lead banner (lead under 30 minutes, `freshLead()`) and Hard dates (closing disclosures and lock expiries within 14 days, `hardDates()`). Both are pinned above the queue and don't count toward the batch.
- **Queue header:** "{N} left", "{M} done today", a progress bar for the current batch, and **Power dial the calls** (starts the existing `Dialer` on the call items of the current batch).

**Phone:** header with "Today · {N} left" and the progress bar, saved lists as filter chips, then the queue, then the right-column blocks stacked under it.

## 2. What's in the queue and in what order

Fixed groups, always in this order:

| # | Group | Holds |
|---|---|---|
| 1 | **Handed to you** | Bot drafts waiting (`bot_drafts.status = 'waiting'`) and bot hand-offs. See the Duet spec. |
| 2 | **Replied to you** | Inbound emails (and later texts) newer than Chandler's last message to that person. See the Replies spec. |
| 3 | **Overdue** | Open tasks (FUB / Zoho `tasks`), cadence steps (`buildDialList`) and work items past due. |
| 4 | **Due today** | Everything due today. On a theme day, that day's theme list (`buildThemeList`) comes first inside this group; then the rest. |

Inside each group: oldest first (for Overdue, most overdue first; for Due today, earliest due time first, then oldest).

Each item keeps its kind from today's code (`workLists()` keys: calls, files, partners), which drives its row actions and the saved-list filters.

## 3. Batches of 10

- The queue shows 10 items at a time, taken from the top of the group order.
- The batch is fixed until cleared, so the order doesn't reshuffle under you. This replaces Workbench v2's "day's order" and "New since 8:00" strip.
- **Urgent arrivals join the current batch right away** at the top of their group, and may push the batch past 10: new hand-offs, new replies. New leads already get the banner. Everything else that arrives waits for the next batch.
- When every item in the batch is done or snoozed, the next 10 load automatically, with a one-line "Batch 2" label.
- Nothing rolls to tomorrow on its own. Only Snooze moves an item.
- An item not done by end of day stays in the queue and is overdue tomorrow; the end-of-day wrap (Workbench v2 section 14) records what was left.

## 4. Rows

Each row: business dot (MPG blue or Bayway green, from the row's own business), name, why it's here in one line, age or due time, and actions.

- **Call items:** Call (`tel:` with `callAttrs`), Done, Snooze. Reply items: Reply (`mailto:`), Done, Snooze. File items: Open (opens Open file, Workbench v2 section 11), Done, Snooze. Hand-offs: Review (opens the draft), Call when there's a number.
- **The top row of the batch** is styled as next up: heavier, the dark Next up style, with its actions as full buttons and one more line of context (last touch, from `nextUpModel()`). When it's done, the next row takes the style.
- Clicking the name opens the record page side panel.

## 5. Done on a call: outcome, follow-up, write-back

Done on a call item (and Call when `PostCallHost` comes back) asks for the outcome. This upgrades `PostCallHost` and the Dialer log step; it is not a new flow.

| Outcome | Next follow-up | Logged as |
|---|---|---|
| **Talked** | Chandler picks: Tomorrow, 3 days, 1 week or Pick a date, with an optional one-line note | Conversation (counts toward calls and conversations) |
| **Voicemail** | Try again in 2 days | Call |
| **No answer** | Try again tomorrow | Call |
| **Bad number** | No follow-up; flags the contact's number | Call |

- Bad number is kept from the current `PostCallHost` options.
- Every outcome writes the call to FUB or Zoho through `crm-action`, creates the follow-up task there, and counts toward the business's daily numbers (`dialer_daily_numbers`).
- Same rules for both businesses.
- **New leads on the call cadence** (`dialList.js`) keep the cadence's own timing for attempts 1 to 5 (as soon as it arrives, +3 hours, next business day, day 3, day 5) instead of the Voicemail and No answer rules above, because speed to lead beats "try tomorrow". The cadence drops attempt 6 so it matches the 5-try stop.

### The 5-try stop

After 5 logged attempts with no Talked outcome, the lead leaves Chandler's queue:

- **Bayway:** moves to Nurture / Credit Repair through `crm-action set_stage` (the cadence's existing `move_nurture` step, at 5 instead of 6). Once a bot texting line exists, this becomes a hand-off to the bot instead.
- **MPG:** Zoho status set to Nurture.
- One line appears in the queue's done area: "Lee moved to nurture after 5 tries."

## 6. Snooze

- Choices: **Later today** (+3 hours), **Tomorrow morning** (9:00 AM next business day), **Next week** (Monday 9:00 AM), **Pick a date**.
- One tap, no reason asked.
- Storage: a new table `queue_snoozes` (`item_key` from `itemKey()`, `until`, `count`, `updated_at`; owner-only RLS). The Calls "Not today" (`dial_skips`) and the Files check-back date (`work_items`) keep working and are written through the same helper, so there is one place to ask "is this snoozed".
- An item snoozed 3 or more times shows a small "snoozed 3x" tag.

## 7. Saved lists

The lists in the sidebar's Saved lists group (navigation spec) are filters over this same queue, not separate pages:

- **Calls**, **Files**, **Partners** (the `workLists()` kinds),
- **today's theme** (label reads the theme),
- **Going quiet** (`quietDeals()` from the pipeline spec),
- **Past clients** (today's Opportunities picks),
- **Drafts** (waiting bot drafts).

A filtered view keeps the same group order, batches and actions, and shows **Power dial these** when it holds calls.

## 8. Right column

Top to bottom:

1. **Today's numbers:** Bayway calls done / target and MPG outreach done / target, separate, each with a bar and Behind / On pace. Uses the existing per-business daily targets.
2. **Going quiet:** the top 3 quiet deals with "6 days / limit 5" and an **All N** link to the saved list.
3. **Bot:** drafts waiting, and the last enrichment batch result once the Duet routine runs ("Last night: 25 checked, 19 matched"). Links to the Drafts list.
4. **Next meeting:** the next calendar event today and the one after it, from `calendar_events`.

## 9. Phone gestures

- **Swipe right** on a row: Done. On a call item this opens the outcome sheet; otherwise it completes the item.
- **Swipe left:** Tomorrow morning.
- A one-line hint at the bottom of the queue the first few days: "Swipe right when done. Swipe left to push to tomorrow."
- Buttons stay available for anyone who doesn't swipe.

## 10. Where Overview's cards go

Overview's month and book cards move to **Reports**, in a new first tab **Month**: December goals, forecast, merchants in flight, book health, rate watch, source pull-through, touchpoints, the 90-day sprint and income. They keep their current components; only their page changes. Today shows none of them.

## Out of scope

- AI scoring of the queue order (decided against: the order stays predictable).
- Sending emails or texts from Today.

## Testing

- `todayQueue.test.js`: group order, oldest-first rules, theme-day list first inside Due today, batch of 10, urgent arrivals joining the current batch, the next batch loading when cleared, nothing rolling over without snooze.
- `afterCall.test.js`: the four outcomes and their follow-ups, write-back calls, daily number counts, the cadence timing for new leads, the 5-try stop for both businesses.
- `queueSnoozes.test.js`: the four snooze choices, business-day handling, the "snoozed 3x" tag, `dial_skips` and `work_items` written through the shared helper.
- `Today.render.test.jsx`: top-row next-up styling moving down, saved-list filters, right column blocks, the assistant view unchanged.
- Phone: swipe right and left handlers, buttons still work.
