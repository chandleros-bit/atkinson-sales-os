# Screen 6: Partners (Updog Relationship Tracker, Untracked Agents, Needs Referral Source)

**Sales OS home:** **People › Partners** (Bayway only, locked chip). The workflow is in `03-workflows.md` §14.
**Screenshot:** `img/updog-relationship-tracker-blurred.jpg`

## What Updog shows (OBSERVED [ui:/relationship-tracker 2026-12-19])
- **Window:** 60 Days, and **Add Relationship**.
- **Views:** All Relationships, Priority, Needs Attention, Risers, Prospects, Connections, Partners.
- **Columns:** #, Name, Relationship, Score, Change, Last Activity, Tasks, Leads, Funded Loans, Last Lead.
- Two more pages: **Untracked Agents** (agents on loans who aren't tracked, with funded volume) and **Needs Referral Source** (ARIVE applications with no source). OBSERVED [ui Phase 1].
- How the score is calculated isn't shown. History is available [mcp:relationship_score_history].

## Sales OS layout

KEEP the existing Partners page and its stages (prospect → dream_20 → invited → attended_class → one_to_one → referring → top_partner). Changes:

### Views (chips, ADD)
| View | Rule |
|---|---|
| All | every partner |
| Starred | `partner_profiles.is_starred` |
| Needs attention | referring or top partner with no touch in 30 days, or any partner with an open task overdue |
| Rising | more leads or loans in the last 60 days than in the 60 days before |
| Prospects | prospect, dream_20 |
| Connections | invited, attended_class, one_to_one |
| Partners | referring, top_partner |
| **New from loans (N)** | `loan_parties` agents with no partner record |
| **Who sent these? (N)** | open or funded loans with no referral partner or source |

### Table columns
- KEEP name, stage, last touch.
- ADD **Leads 60d**, **Funded (count · $)**, **Last lead**, **Open tasks**, **★**.
- No score number. The Rising and Needs attention views do that job without a formula that can't be explained (INFERRED choice). A score can come in v2 using `relationship_score_history` as a model.

### New from loans view
- Rows: agent name, brokerage, email, loans together (count · $), last loan date.
- Actions: **Add partner**, which creates a `partner_profiles` row with stage prospect and source arive, and **Ignore**.
- Empty: "Every agent on your loans is already a partner."

### Who sent these view
- Rows: borrower, loan status, application date, and a **Pick partner** search. The search also offers "Not a referral" and a free-text source.
- Saving writes `loan_parties` with role `referral_partner`.
- Empty: "Every loan has a source."

### Bulk actions
Add to call block · Star / unstar · Move stage · Start journey (manual) · Include in partner updates on / off (`09-email.md`).

### Search
By name, brokerage, email or phone.

### Phone
Views become chips. The table becomes cards showing name, stage, last touch and funded count.
