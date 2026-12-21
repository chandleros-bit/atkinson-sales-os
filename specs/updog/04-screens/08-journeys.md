# Screen 8: Journeys (Updog Journey Builder, Tasks › Journeys)

**Sales OS home:** new, **More › Journeys** (`/journeys`), Bayway only. Daily steps land in **Today**. The workflow is in `03-workflows.md` §7.
**Screenshot:** none. The tour pop-up covered the page (see README).

## What Updog shows
- **List** [ui:/journey-builder 2026-12-19, OBSERVED]:
  - **New journey** button.
  - One row per journey with name, trigger line ("Starts when a loan reaches Disclosed · Only for loans where Loan purpose is Purchase"), and "4 steps · 0 enrolled".
  - The five starter journeys are present and switched off.
- **Builder**: INFERRED from [mcp:journey_create/save]:
  - trigger and stop
  - filter tree
  - loan condition
  - a step list with timing, kind, send mode, recipients, script, and per-step condition
  - pause on reply
  - on / off switch
- **Tasks › Journeys tab**: works one person at a time down a journey's lane, with recently ended runs [mcp:journey_task_rails].

## Sales OS: list page
- **Header:** "Journeys", **+ New journey**, **Working hours** (opens a small sheet: days, start, end, to-do time).
- **Rows:** on/off switch, name, trigger line, "12 steps · 8 active · 2 paused", and last started.
- **Row menu:** Edit · Duplicate · Start for open loans (shows the count first) · Archive.
- **Empty state:** "No journeys yet." Below it, four starter cards (Just funded, Listing agent conquest, Refi check-in, Pre-approval to the agent), each with **Use this**. A starter is created **off**.

## Sales OS: builder (`/journeys/:id`)

Two columns on desktop.

**Left column (settings):**
- **Starts when:** kind (loan reaches / lead stage becomes / partner stage becomes / tag added / added to Sales OS / started by hand), then a value picker.
- **Only if:** the filter builder from People (`05-people.md`), plus loan chips (purchase / refi, FHA / VA / Conv, first-time buyer).
- **Stops when:** none / loan reaches / tag added.
- **Pause when they reply:** toggle, on by default.
- A footer line: "Starts only for loans that reach this after you turn it on."

**Right column (steps):** a vertical list of step cards. Each card shows:
- **When:** "3 days after the previous step at 9:00", edited in place. Anchor choices: previous / start / milestone / birthday. Units: hours / days / weeks / months. Repeat: none / monthly / quarterly / yearly.
- **Kind:** Call to-do · Text to-do · Email draft · Card draft · Add tag. Gift is left out.
- **With:** borrower / buyer's agent / listing agent / referral partner.
- **Script or message:** merge chips {first_name} {my_first_name} {property_street}.
- **Only if:** loan chips.
- Cards can be dragged to reorder.
- **+ Add step** between cards. Maximum 50 steps.

**Top bar:** name (editable), on/off, **Save**, **Preview timeline**. The preview shows the steps laid out on a date axis for a sample start date.

### Validation messages
- "A text step needs a person with a mobile number. Borrower is fine."
- "Email steps become drafts you approve in Today."
- "Steps on weekends move to Monday."

## Sales OS: people on a journey
- A **People** tab in the builder lists runs: name, current step, next due date, and status (active / paused / done / stopped). Filter chips match the statuses.
- **Bulk:** Pause · Resume · Stop.
- Empty: "No one on this journey yet."

## Phone
- The list works on phone.
- The builder is **desktop only**: on phone it shows read-only steps and a note, "Edit on a computer". INFERRED as reasonable for a setup screen.
