# Screen 13: Handwritten cards

**Sales OS home:** the record page (**Card** action), **Today** (*Handed to you* "cards ready" row), and a small **More › Outreach › Cards** history list. The workflow is in `03-workflows.md` §13.
**Screenshot:** `img/updog-cards-blurred.jpg`

## What Updog shows (OBSERVED [ui:/cards 2026-12-19])
- **Tabs:** Send Cards · Suggested · Order History. Plus **Add logo**.
- "3 free cards left".
- **13 designs**, each $4.95 per card: Congrats, Happy Birthday, Happy Hanukkah, Happy Holidays, Happy Thanksgiving, Loan Anniversary, Loan Closed, Merry Christmas, Thank You, Thank You – Closing, Thank You – Partnership (2), Thank You – Referral.
- Each design has a message box and a logo spot.
- Suggestions come weekly from birthdays, anniversaries and closings [mcp:card_suggestions_list].

## Sales OS layout

### Card sheet (from the record page or a Today row)
- **Design** picker: a grid of the card provider's designs (Phase 5), filtered by occasion.
- **Message**: 300 characters max, with a live count and merge chips {first_name} {my_first_name}.
- **Handwriting style**: picker.
- **To**: the contact's mailing address, editable, with a warning if it's missing.
- **Return address**: from Settings.
- **Price line**: "$4.95 + postage (est.)". Wording depends on the provider (INFERRED).
- **Order** asks once: "Order 1 card for $X?" Nothing is ordered without that tap.

### Today row
- "2 cards ready (birthday, closing)" → **Review**, which lists drafts.
- Each draft has **Edit**, **Order** and **Skip**.
- **Order all** shows the total first.

### History (Outreach › Cards)
- Table: date, to, design, status (draft / ordered / printed / mailed / cancelled), cost.
- **Cancel** shows only while the provider allows it.

## Empty states
- No mailing address: "Add a mailing address to send a card," with a link to the record facts.
- No drafts: no Today row.

## Phone
The card sheet opens full screen. Ordering works on phone with the same confirm step.
