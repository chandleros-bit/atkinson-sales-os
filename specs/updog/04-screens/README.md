# 04: Screens

Phase 4 of the Updog study. There is one file per key screen. Each file covers:
- What Updog shows (OBSERVED, with the screen path).
- Where it lives in Sales OS: **Today, Pipeline, People, Calendar, Reports**, or a new place under **More**. These are the five links from `docs/superpowers/specs/2026-12-10-navigation-slimdown-design.md`.
- Layout, components, filters, search, bulk actions, empty states and phone layout.
- Changes to an existing Sales OS spec, written as ADD / CHANGE / KEEP rather than a rewrite.

**Visual style.** Every new screen follows the Relate restyle (`2026-12-11-relate-restyle-design.md`). Color names (`--chrome`, `--warn-ink` and so on) come from that spec. None of Updog's look, copy, icons or images are copied.

**Business rule.** Every screen here is Bayway only unless it says otherwise. A Bayway-only page shows the locked "Bayway" chip in place of the All / MPG / Bayway switch (navigation spec). On mixed pages, each row's color comes from that row's own business.

**Evidence.**
- The Updog account is empty, so only empty states and settings pages were seen in the UI on 2026-12-19.
- Populated layouts are INFERRED from the MCP response shapes in `02-data-model.md` §9 and from `02a-updog-mcp-tools.md`.
- The `[ui:...]` tags mark what was seen on screen.

## Index

| # | File | Updog screen | Sales OS home |
|---|---|---|---|
| 0 | [00-home.md](00-home.md) | Home | **new: Home**, the first page (`/`). Today moves to `/today` |
| 1 | [01-today.md](01-today.md) | My Day, Tasks | **Today** (changes to the Today spec) |
| 2 | [02-call-blocks.md](02-call-blocks.md) | My Day call blocks, Event Queue | **Calendar** + Today's current batch |
| 3 | [03-pipeline-loans.md](03-pipeline-loans.md) | My Pipeline | **Pipeline**, Closing group + loan panel |
| 4 | [04-leads.md](04-leads.md) | Lead Tracker | **Pipeline**, Lead group + saved lists |
| 5 | [05-people.md](05-people.md) | Contacts | **People** |
| 6 | [06-partners.md](06-partners.md) | Relationship Tracker, Untracked Agents, Needs Referral Source | **People › Partners** |
| 7 | [07-record-page.md](07-record-page.md) | Contact detail | Record page (changes to the record page spec) |
| 8 | [08-journeys.md](08-journeys.md) | Journey Builder, Tasks › Journeys | **new: More › Journeys**; steps land in Today |
| 9 | [09-email.md](09-email.md) | Email Campaigns hub (status updates, weekly updates, programs, consent) | **new: More › Outreach** |
| 10 | [10-texts.md](10-texts.md) | Texts | Today *Handed to you* + **More › Settings › Texting** |
| 11 | [11-refi.md](11-refi.md) | Refi opportunities | Past clients saved list (Opportunities page) |
| 12 | [12-goals-points.md](12-goals-points.md) | Goals, Analytics, Activity Log | **Reports** (new tabs) + Home ring |
| 13 | [13-cards.md](13-cards.md) | Handwritten Cards | Record page action + Today *Handed to you* |

Not given a screen, as decided in Phase 1: leaderboards, leagues, Power Hours, recruiting, landing pages, video, merch, Wrapped, social posts.

## New places in navigation

**Home** is a new first link above Today (decided 2026-12-20, `00-home.md`). Sales OS opens to it, and Today keeps its layout at `/today`.

Two new pages go under **More**: **Journeys** and **Outreach**. The five main links stay as they are. These pages are set up rarely and then run on their own. Their daily output (to-dos, drafts to review) lands in Today, so they don't need a main link.

## Screenshots

All are in `img/`. Each was taken with a CSS blur over the whole page, so no text can be read, including the account owner's name in the sidebar. Updog's tour pop-up covers some of them.

| File | Screen |
|---|---|
| `img/updog-my-day-blurred.jpg` | My Day: day calendar left, Event Queue right |
| `img/updog-lead-tracker-blurred.jpg` | Lead Tracker: tabs + three kanban columns |
| `img/updog-contacts-blurred.jpg` | Contacts: search, segment chips, table |
| `img/updog-relationship-tracker-blurred.jpg` | Relationship Tracker: views + score table |
| `img/updog-pipeline-blurred.jpg` | My Pipeline: four KPI tiles, tabs, filters |
| `img/updog-refi-blurred.jpg` | Refi: pricing settings dialog over the page |
| `img/updog-texts-blurred.jpg` | Texts setup: iPhone steps, Mac add-on, side help |
| `img/updog-loan-updates-blurred.jpg` | Loan status updates: readiness warnings, send mode |
| `img/updog-cards-blurred.jpg` | Cards: design grid behind the tour pop-up |

These were not captured:
- **Tasks, Journeys and Goals** were covered by the tour pop-up. Closing it would have changed a setting ("Turn off page tours"), so it was left open.
- **Home** redirected to the set-up page while it loaded.
