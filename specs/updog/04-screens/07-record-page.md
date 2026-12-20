# Screen 7: Record page additions (Updog contact detail)

**Sales OS home:** the record page (side panel, full page `/people/:id`, phone). These are changes to `2026-12-10-record-page-design.md`. Nothing in that spec is removed.

## What Updog has (OBSERVED from MCP; no populated record seen in the UI)
- Profile [mcp:contact_profile]: contact fields, tags, custom fields (50 contact and 50 loan), birthday, spouse, mailing address, email status and consent [mcp:contact_email_status].
- Loans by role [mcp:contact_loans_by_role]: borrower, co-borrower, buyer's agent, listing agent, referral partner.
- Journey runs [mcp:contact_journey_runs]: current step, next due date, pause and resume.
- Texts [mcp:contact_texts], notes, activity history, upcoming events.

## Changes to the record page

| Section | Change |
|---|---|
| Header actions | ADD **Card** (opens `13-cards.md`) and **Start journey** (manual journeys) to the overflow menu. KEEP Call / Text / Note / Say it. |
| Facts (Bayway) | ADD **Birthday**, **Spouse**, **Mailing address** (needed for cards) from `contact_extras`, editable in place. ADD a **Consent** line: "Email: granted · verbal · 3/2/26" or "Email: none · Log consent". |
| Loan (new section, Bayway) | One block per loan: status and the milestone dots (same as the pipeline card), amount, purpose, rate and lock, lender, est. close or funded date, first payment. **People on this loan** lists the buyer's agent, listing agent, co-borrower and referral partner, each linked if matched. **Status updates**: last sent, plus "1 held · Review". |
| People on the deal | KEEP. Fill it from `loan_parties` when FUB relationships are empty. |
| Journeys (new, under Next step) | One row per run: "Just funded · step 4 of 12 · next: Referral text, Jan 8", with **Pause**, **Resume** and **Stop**. "Paused · they replied 12/3" shows in `--warn-ink`. |
| Timeline | ADD row kinds: journey step done, status update sent, program email sent, card ordered, activity logged (with points). |
| Occasions (chip under header) | "🎂 Birthday in 3 days" or "🏠 1 yr since closing Friday", only within 14 days. |

## Empty states
- No loans: the Loan section is hidden.
- No journeys: "Not on a journey" plus **Start journey**.
- No consent: Consent line reads "none", plus **Log consent**. This makes clear that marketing email won't go to this person.

## Phone
Loan and Journeys become collapsible sections below Next step. The Card and Start journey actions are in the ⋯ menu, not pinned to the bottom bar.

## MPG
- Merchants get none of these sections in v1.
- The MPG record page is unchanged except for the timeline row kinds, which never appear for MPG.
