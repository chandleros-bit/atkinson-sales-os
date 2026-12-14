# Pipeline: next-action sort and quiet limits: Design

**Date:** 2026-12-10
**Status:** Design approved 2026-12-10; visual notes added 2026-12-11 for the Relate restyle. Nothing built.
**Mockups:** [Sales OS borrower panel canvas](https://claude.ai/artifact/3rQv7jYnZcYeM3aXHtd21H), artboard "Desktop: panel docked beside Pipeline" (Lead / In process / Closing columns, a card per deal with amount, stage and days). Names and numbers are samples.
**Build order:** 2 of 6. Needs `2026-12-10-navigation-slimdown-design.md`. Feeds "Going quiet" in `2026-12-10-today-queue-design.md`.
**Visual style:** follows `2026-12-11-relate-restyle-design.md` (merge that branch first). The mockups on the canvas predate the restyle: take layout and content from them, colors and shapes from the visual notes below.
**Builds on:** `2026-07-10-phase4-pipeline-board-design.md`, `2026-10-19-tier1-pipeline-flow-design.md`, `2026-10-30-arive-loans-import-design.md`, the stuck-days rules in `src/lib/priorityQueue.js` (`DEFAULT_RULES.stuck_days_by_stage`, `stuckDaysFor`, `humanTouchAt`).

---

## Problem

- Cards inside a column have no clear order, so the deal that needs you can sit at the bottom.
- The board stops at Application Received. Loans in process live on a separate Loans page (Arive import), so a borrower drops off the board as soon as the file is real.
- "Stuck" today means days **in a stage** (`stuck_days_by_stage`). That flags a deal that's been in Application Received for 14 days even if you talked to the borrower yesterday, and misses one you haven't touched in a week if it moved stages recently.

## 1. One board from lead to funded (Bayway)

Three groups, left to right, each holding its stages as columns:

| Group | Columns (source) |
|---|---|
| **Lead** | New Lead, Attempted, Contacted/Working, Application/Estimate Sent (Sales OS stages) |
| **In process** | Application Received, Pre-Approved, Disclosed (Sales OS stages) |
| **Closing** | Processing, Clear to Close, Funded this month (Arive stages from the `loans` import) |

- Closing columns read the Arive import. A loan is matched to its contact the way the Loans page and Next up already match them; an unmatched loan still shows as a card with the borrower name from Arive.
- Funded loans stay in "Funded this month" until the 1st of next month, then leave the board.
- **Nurture / Credit Repair** is not a column. It is a saved list ("Nurture") reachable from the board header and from Saved lists.
- Group headers show the count and total loan amount of the group.
- MPG keeps its own stages on the same board pattern: Not Contacted, Initial Lead Follow Up, Open, Submitted, Approved (`mpg_stage()` in migration 0064). Nurture and Closed Non-Compatible stay off the board, as today.

## 2. Card order inside a column

Sorted by next action, in this order (stable sort; ties broken by oldest last touch first):

1. **Overdue**: has an open task or cadence step past due. Red arrow.
2. **Due today**: open task or step due today. Green arrow.
3. **Nothing scheduled**: no open task or step. Amber warning. These are the deals most likely to fall through.
4. **Future**: next task or step is after today. Grey arrow, shows the date.

The indicator sits at the top-right of the card. The "next action" comes from the same sources Today uses: FUB / Zoho open tasks (`tasks` table), the lead cadence (`buildDialList` in `dialList.js`), and Sales OS work items.

## 3. Quiet limits (new)

A deal is **quiet** when the days since its last human touch are greater than the limit for its current stage. "Human touch" is `humanTouchAt(row, rules)`, which already counts logged calls, notes, appointments and inbound calls. In addition, these reset the clock: an email sent or received (once the Replies spec ships), a task completed, a stage move made by Chandler.

Defaults (approved):

| Bayway stage | Quiet after (days) |
|---|---|
| New Lead | 1 |
| Attempted | 2 |
| Contacted/Working | 5 |
| Application/Estimate Sent | 3 |
| Application Received | 5 |
| Pre-Approved | 8 |
| Disclosed | 3 |
| Processing (Arive) | 5 |
| Clear to Close (Arive) | 2 |
| Nurture / Credit Repair | 30 (shown in the Nurture list, not on the board) |

| MPG stage | Quiet after (days) |
|---|---|
| Not Contacted | 2 |
| Initial Lead Follow Up | 2 |
| Open | 3 |
| Submitted | 5 |
| Approved (onboarding) | 7 |

Note on MPG: during brainstorming the MPG stages were sketched as Open lead / Statement-Proposal Review / Submitted / Approved. The table above maps those numbers onto the real stages from `mpg_stage()`: Not Contacted and Initial Lead Follow Up take the "open lead" value (2), Open takes the "statement / proposal review" value (3).

**Storage:** a new key `quiet_days_by_stage` in `settings.priority_rules`, mirrored in `DEFAULT_RULES` in `priorityQueue.js` (same pattern as `stuck_days_by_stage`, seeded by a migration that only adds the key and never overwrites an edited value). A stage not listed falls back to `quiet_days` (7). `null` means never quiet.

**Editable** in Settings: a small table of stage and days, per business, with Reset to defaults.

**Relationship to "stuck":** `stuck_days_by_stage` (days in stage) stays as is and keeps feeding Up Next's "stuck in stage" bucket. Quiet (days without a touch) is what turns a card red and what feeds **Going quiet** on Today. When a deal is both, show quiet.

## 4. Card content

Each card, top to bottom:

- Name · loan type (Bayway) or business name (MPG).
- Amount (Bayway: loan amount from Arive when a file exists, else the quick-fields price range from the record page spec; MPG: monthly volume when known), stage age in days.
- The next action in one line ("Overdue: rate lock call", "Send the estimate").
- When quiet: a red tint on the card and "Quiet 6d / limit 5" in red. This replaces the current red stuck styling for the board.
- Existing docs line from `2026-07-20-borrower-docs-pipeline-cards-design.md` stays.
- Phone numbers on cards become `tel:` links (they're plain text today).

Clicking a card opens the record page side panel (record page spec).

## 5. Going quiet list

`quietDeals(rows, rules, now)` in a new `src/lib/quiet.js` returns quiet deals sorted by days over limit, most first, with `{ contactId, biz, stage, daysSinceTouch, limit, over }`. Used by:

- the Going quiet saved list and Today's right column (Today spec);
- the Duet follow-up drafts routine, which reads the same list through FUB (Duet spec), so the rule lives in one place.

## Visual notes

- **Board:** sits on the wash page background. Each **group** (Lead / In process / Closing) is a label row: name in `lead` weight 600, then count and total amount in `--heading`. Totals stay neutral ink, never royal (restyle rule 2).
- **Columns:** `bg-panel`, `rounded-card`, `border-line`, `shadow-card`, 12px padding. Header: stage name in `ui` weight 600 and the count in `--dim`.
- **Cards:** `bg-panel`, `rounded-lg`, `border-line`, `shadow-card`, 12 x 16px padding. The left business rail stays (2px, business color).
- **Next-action indicator** (top right, 16px icon): overdue `--neg-ink`, due today `--pos-ink`, nothing scheduled `--warn-ink`, future `--dim` with the date in `caption`.
- **Quiet:** card fill `--neg-bg`, border `--neg-line`, and "Quiet 6d / limit 5" in `caption` weight 600 `--neg-ink`.
- **Phone numbers:** `tel:` links styled as body text, `--chrome` on hover and focus.
- **Quiet limits in Settings:** a simple table inside a `cc-card`; day inputs `rounded-lg`, 64px wide; Reset to defaults is a secondary pill button.

## Out of scope

- No drag-and-drop changes. Moving a card still writes the stage through `crm-action` as today.
- No forecasting on the board.

## Testing

- `quiet.test.js`: limits per stage, fallback to `quiet_days`, `null` never quiet, the touch types that reset the clock, a stage move resetting it, MPG stage names.
- `pipelineView.test.js`: the four-level sort and the tie-break; Closing columns from Arive loans; Funded this month rollover on the 1st; Nurture excluded from the board.
- `Pipeline.render.test.jsx`: group headers with counts and totals, the quiet tint and label, `tel:` links on cards.
- Migration test: `quiet_days_by_stage` is added only when missing.
