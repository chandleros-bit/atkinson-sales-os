// Which Arive loan describes a contact: not a scenario, not one Chandler only
// assisted on; open loans first, then the newest updated_at, then id (stable).
// Shared by the record page (src/lib/recordFacts.js) and where-it-stands, so
// the page and its summary always talk about the same loan.
export const LOAN_PICK_COLUMNS = 'id, contact_id, role, stage_group, scenario_auto, scenario_override, updated_at'

// deno-lint-ignore no-explicit-any
type Loan = Record<string, any>

const isScenario = (l: Loan) => l.scenario_override ?? !!l.scenario_auto
const isOpen = (l: Loan) => ['prospect', 'processing', 'closing'].includes(l.stage_group)

export function pickLoan(loans: Loan[] | null | undefined, contactId: string): Loan | null {
  const mine = (loans || []).filter((l) => l.contact_id === contactId && !isScenario(l) && l.role !== 'assisted')
  mine.sort(
    (a, b) =>
      Number(isOpen(b)) - Number(isOpen(a)) ||
      String(b.updated_at || '').localeCompare(String(a.updated_at || '')) ||
      String(b.id || '').localeCompare(String(a.id || '')),
  )
  return mine[0] || null
}
