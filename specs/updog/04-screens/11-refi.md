# Screen 11: Refi opportunities

**Sales OS home:** the **Past clients** saved list (the Opportunities page, `/bayway/opportunities`). These are changes to the opportunity scoring. The math is in `03-workflows.md` §10.
**Screenshot:** `img/updog-refi-blurred.jpg` (the pricing settings dialog opened by itself on first visit)

## What Updog shows (OBSERVED [ui:/refi 2026-12-19])
- **Pricing line:** "Priced on Thursday … Prices past clients again on weekdays between 11 and noon." A **Watch an outside loan** button.
- A beta caution: the rates are estimates; price the loan before calling.
- **Hero number:** "0 clients are in the money today", with a sentence about the comp goal.
- **Comp switcher:** 1% · 1.25% · 1.5% · 1.75% · 2% · 2.25% · 2.5% · 2.75%. The goal is 1.5%.
- **Tabs with counts:** All · In the money · Check this · Not yet.
- **Side panel "When someone is in the money":** pick a journey (the five starters are listed), then Ask first / Start automatically. An email is sent when someone crosses the line.
- **Pricing dialog:** goal comp, cost (percent and flat), minimum rate drop, maximum payback months.

## Sales OS layout

### Top of the Opportunities page (ADD)
- **Par rate strip**: "Today's par rate" inputs for Conv 30, FHA 30, VA 30, Conv 15, with "Last set: today 8:40". The LO fills these in each morning. Until they're set, the page uses PMMS and says "estimate".
- **Hero line**: "6 past clients would save money today · 2 new since yesterday".
- **Comp switcher**: pills 1% to 2.5% in quarter steps. The default comes from `settings.refi_rules.goal_comp`.

### Tabs
- **Worth a call** (green)
- **Close** (yellow)
- **Not yet** (red, too new, or no rate on file)
- **All picks** (today's existing scoring)

### Rows (green and yellow)
- Name
- Current rate → new rate
- Drop, e.g. "−0.875%"
- Monthly savings
- Payback: "22 mo"
- Estimated comp at the chosen goal
- Last touch
- Actions: **Call**, **Start refi check-in** (journey), **Snooze 30 days**

### Settings gear
Goal comp, flat cost, cost %, minimum drop (0.5%), maximum payback (48 months). The same fields as Updog's dialog, in our own words.

### Bulk actions
Add to call block (focus Past clients) · Start refi check-in.

### Empty states
- No funded loans imported: "Import ARIVE loans to see refi picks."
- None in the money: "Nobody clears 1.5% comp at today's rate. Try a lower comp to see who's close."

### Phone
- The par rate strip collapses to one line ("Par set 8:40 · edit").
- Rows become cards showing name, drop, savings and payback.

## Not taken from Updog
- Live wholesale pricing (Phase 5 checks options).
- Watching outside loans: v2, as a "loan closed elsewhere" form on the record page.
