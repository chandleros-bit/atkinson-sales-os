# Navigation slim-down: Design

**Date:** 2026-12-10
**Status:** Design approved 2026-12-10; visual notes added 2026-12-11 for the Relate restyle. Nothing built.
**Mockups:** [Sales OS borrower panel canvas](https://claude.ai/artifact/3rQv7jYnZcYeM3aXHtd21H) (every artboard uses the new five-link sidebar; the phone artboards show the bottom tabs). Names and numbers in the mockups are samples.
**Build order:** 1 of 6. The other five specs from 2026-12-10 assume this one has shipped:
`2026-12-10-pipeline-quiet-limits-design.md`, `2026-12-10-record-page-design.md`, `2026-12-10-today-queue-design.md`, `2026-12-10-replies-design.md`, `2026-12-10-duet-bot-drafts-design.md`.
**Visual style:** follows `2026-12-11-relate-restyle-design.md` (merge that branch first). The mockups on the canvas predate the restyle: take layout and content from them, colors and shapes from the visual notes below.

---

## Problem

`Sidebar.jsx` has fifteen links in five groups (`LINKS`). Several pages do the same job (Overview and Workbench, Contacts and Partners), and the All / MPG / Bayway switch disappears on pages that only belong to one business, so the switch seems to move around. On a phone, the bottom tabs are already five items, but they don't match the desktop groups.

## What changes

Five main links, the same on desktop and phone:

**Today · Pipeline · People · Calendar · Reports**

Every page that exists today still exists. It moves under one of the five, into a saved list, or under **More**.

| Page today | Route today | Where it goes |
|---|---|---|
| Overview | `/` | Merged into **Today** (`/`). See the Today spec. |
| Workbench | `/workbench`, `/priority` | Merged into **Today**. Both old routes redirect to `/`. |
| Tasks | `/tasks` | Items in **Today**, plus the Tasks tab on each record page. `/tasks` stays as a full list reachable from More. |
| Power Dialer | `/dialer/*` | A **Power dial these** button on Today and on any saved list. `/dialer/*` routes stay; the upload and queue screens are reachable from More. |
| Drafts | `/bayway/drafts` | Feeds **Handed to you** on Today, plus a **Drafts** saved list. Route stays. |
| Opportunities | `/bayway/opportunities` | A **Past clients** saved list. Route stays. |
| Contacts | `/contacts`, `/mpg/contacts`, `/bayway/contacts` | **People** (`/people`), tab **Borrowers** (Bayway) or **Merchants** (MPG). Old routes redirect with the tab preselected. |
| Partners | `/bayway/partners` | **People**, tab **Partners**. Old route redirects. |
| Activity | `/activity`, `/mpg/activity`, `/bayway/activity` | **People**, tab **Activity**, plus the timeline on each record page. Old routes redirect. |
| Loans | `/bayway/loans` | The Closing columns in **Pipeline** (see the Pipeline spec) and funded volume in **Reports**. The page stays reachable from Reports as a tab named **Loans**. |
| Tune-up | `/bayway/tune-up` | A tab inside **Reports** named **Friday tune-up**. |
| Reference | `/reference` | Under **More**, and every calculator and lender is findable from the search palette (Ctrl K). |
| Settings, Sync status, Rate leads | `/settings`, `/sync`, `/rate` | Under **More**, at the bottom. |

Old routes keep working through redirects in `App.jsx`, so bookmarks and links in Slack alerts and briefing emails don't break.

## Sidebar (desktop)

Top to bottom:

1. Logo and search (unchanged).
2. **Today** with the count of items left in today's queue (replaces the Workbench `urgent` badge).
3. Pipeline, People, Calendar, Reports.
4. **Saved lists**, a group label, then the lists Chandler has pinned. Defaults: Calls, Files, Partners, today's theme list (label reads the theme, for example "Thu: Pre-approved"), Going quiet, Past clients, Drafts. Each shows its count. Clicking one opens Today filtered to that list.
5. **More** at the bottom: Reference, Tasks (full list), Power Dialer uploads, Settings, Sync status (keeps the green / amber / red `SyncMark`).
6. Profile and sign out (unchanged).

Pinning: a **Pin** action on any saved list's header on Today; pinned keys stored in `settings` under a new key `pinned_lists` (ordered array). Unpinned lists are still reachable from a "All lists" link at the bottom of the group.

## Bottom tabs (phone)

**Today · Pipeline · People · Calendar · More.** Reports moves under More on the phone only, because there are five slots and Reports is a desk task. Saved lists show as filter chips at the top of Today on the phone.

## The business switch

The All / MPG / Bayway switch stays in the top bar on every page.

- On a page or tab that only applies to one business (for example People > Partners, Reports > Loans, Reports > Friday tune-up), the switch is replaced by a locked chip that names the business ("Bayway") with a small lock icon and a tooltip: "This page is Bayway only."
- The rule from the original spec still holds: row-level color always comes from the row's own business, never from the filter.

## Roles

`canVisit()` in `src/lib/roles.js` keeps working by route. The assistant role sees Today (her Files view, per the Workbench v2 spec section 13), Pipeline and the Tasks list under More. Update the role tests for the new routes and redirects.

## Visual notes

- **Sidebar:** white (`bg-panel`) with a hairline right border, on the wash page background. Main links are 32px rows, `rounded-lg`. The active link is `--chrome-soft` fill with `--chrome` text and icon, weight 600; the others are `--muted`, hover `--hover`.
- **Today count:** a small `--heading` pill with white text (neutral, not royal, because it counts both books).
- **Saved lists:** group label in `micro` uppercase `--dim`; each list is a 32px row with its count right-aligned in `--dim`. Going quiet's count is `--neg-ink` when above zero.
- **More:** a plain row at the bottom that opens a menu with `shadow-float`.
- **Business switch:** the restyled pill switch. The selected tab is `--heading` fill (not royal), per restyle rule 2.
- **Locked chip:** `rounded-full`, `border-line2`, `bg-panel`, a 14px lock icon, the business name in that business's ink color (`--bay-ink` or `--mpg-ink`), 34px tall to match the switch.
- **Phone bottom tabs:** white bar with `shadow-float` upward; the active tab is `--chrome` with a 20 x 3px pill indicator above the label.

## Out of scope

- No page is deleted in this spec. Removing dead routes later is a separate cleanup.
- The app-wide restyle; that shipped separately in `2026-12-11-relate-restyle-design.md`.

## Testing

- `Sidebar.render.test.jsx`: five main links, Saved lists group renders pinned lists with counts, More menu contents, assistant sees only her links.
- Redirect tests in `App` for every old route in the table, including `/workbench`, `/priority`, `/contacts`, `/mpg/contacts`, `/bayway/partners`, `/activity` variants, with the right People tab preselected.
- `BusinessFilter.render.test.jsx`: the locked chip shows on single-business pages and the switch shows everywhere else.
- `Layout.titles.test.js`: page titles for the new routes.
