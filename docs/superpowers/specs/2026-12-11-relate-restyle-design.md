# Relate restyle (UX only): Design

**Date:** 2026-12-11
**Status:** Built on branch `redesign/relate-style` (commit `8ff4aed`, "Restyle to the Relate style guide (UX only)"). Not merged yet. All 2,184 tests pass and the app builds.
**Source:** the Relate style guide (DESIGN.md, "cool dawn over product canvas") Chandler supplied on 2026-12-11.
**Build order:** merge this first. The six specs from 2026-12-10 (navigation, pipeline quiet limits, record page, Today queue, replies, Duet bot drafts) describe their screens in these terms.

---

## What it is

A restyle of the whole app through the design tokens in `src/index.css` and `tailwind.config.js` plus a few shared components. No logic, data, route or feature changed; every JSX change is a class or style string. Components still take colors only from tokens (`src/designSystem.test.js` enforces it), so new screens get the look by using the tokens below.

## Tokens

### Color

| Token | Value | Use |
|---|---|---|
| `--bg` | `#F5F7FE` | Page background: a pale cool wash, so white cards float on it |
| `--panel` | `#FFFFFF` | Cards, sidebar, sheets, side panels |
| `--panel2` | `#F6F8FC` | Wells inside cards, card footers, segmented-control track |
| `--hover` | `#EFF3F9` | Hover fill |
| `--line` / `--line2` | `#E2E8F0` / `#D3DAE5` | Hairlines / control borders |
| `--wash` | `#F0F4FE` | A highlighted band behind a block (use sparingly) |
| `--heading` | `#020520` | Page titles (`h1`), and **neutral data marks** (see rules) |
| `--text` | `#14141E` | Body text |
| `--muted`, `--ink2` | `#374151` | Secondary text, secondary button text |
| `--dim` | `#6B7280` | Helper text, timestamps, labels |
| `--chrome` | `#145AFF` | Royal Signal: primary buttons, links, active nav item |
| `--chrome-hover` | `#0F4AE0` | Primary button hover |
| `--chrome-soft` | `#EAF0FF` | Active nav item fill, selected rows |
| `--focus` | `#0099FF` | Focus ring |
| `--night*` | `#0A0E27` and steps | The dark focus card (Next up), midnight navy |
| `--mpg*`, `--bay*` | unchanged | Business identity only |
| `--pos*`, `--neg*`, `--warn*` | unchanged | Status: good, late, due / aging |

### Type

Inter. `micro 11`, `caption 12`, `body 14`, `ui 15`, `lead 18 (-0.01em)`, `title 24 (-0.02em)`, `display 32 (-0.03em)`. Body text is never under 14px. Weights 400 / 500 / 600 for new work (some older screens still use 700; leave them).

### Shape and lift

| | Radius | Lift |
|---|---|---|
| Buttons, segmented controls, tags, filter chips | `rounded-full` (pill) | none |
| Inputs, selects, popovers | `rounded-lg` (12px) | |
| Inner rows, chips inside cards | `rounded-md` (8px) | |
| Cards (`cc-card`), board columns | `rounded-card` (16px) | `shadow-card`: hairline border plus a faint glow |
| Sheets, dialogs, side panels, menus, toasts | `rounded-card` | `shadow-float`: three soft layers |

Focus: 2px `--focus` outline, 2px offset.

## Rules for new screens

1. **Royal Signal means "act here".** Primary buttons, links, the active nav item, the selected row. One primary (filled) button per area; the rest are outlined pills (`Button variant="secondary"`).
2. **Royal Signal never stands for both books.** MPG's own blue is a different hue, but a royal bar next to an MPG bar still reads as MPG. Anything that means "all books" or "no book" (the selected All/MPG/Bayway tab, combined goal bars, totals, sparklines, progress through a queue) uses `--heading` (midnight ink).
3. **Business colors mark business only.** A row's dot, tag or stage chip takes its color from the row's own business, never from the filter (rule carried over from the original spec).
4. **Status keeps its own colors.** Late = `neg`, due or aging = `warn`, good = `pos`. Don't use the style guide's decorative green / coral / amber for status.
5. **Cards float on the wash.** Page content sits in white `cc-card`s on `--bg`; don't put large white areas directly on the page without a card.
6. **Dark card once per view.** The night card is for the single most important item on screen (Next up). Don't stack two.

## What the style guide asked for that the app doesn't follow

- **One saturated accent only:** MPG blue and Bayway green stay; they're features, not decoration.
- **Ghost-only CTAs:** primary actions are filled pills; a work app needs its main action to stand out.
- **Marketing scale type (56 to 80px), frosted glass, logo strips:** landing-page devices, not app UI.

## Files touched

`src/index.css`, `tailwind.config.js`, `components/ui/Button.jsx`, `ui/Modal.jsx`, `BusinessFilter.jsx`, `Segmented.jsx`, `Sidebar.jsx`, `TemperaturePicker.jsx`, `OverviewTop.jsx`, `OverviewBook.jsx`, and pill-shape class changes on filled and outlined buttons across about 25 page and component files.
