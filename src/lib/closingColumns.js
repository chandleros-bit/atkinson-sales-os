// The Bayway board's Closing group, from the Arive import (spec 2026-12-10
// pipeline): Processing, Clear to Close, Funded this month. Pure.
// Arive's prospect stages stay off the board: those borrowers are already in
// the Sales OS stages (Application Received, Pre-Approved, Disclosed).
// Adverse / other stage groups (withdrawn, denied, unknown stages) are not
// mapped, so they never appear.
import { isScenario } from './loans'

export const CLOSING_STAGES = ['Processing', 'Clear to Close', 'Funded this month']
const GROUP_TO_STAGE = { processing: 'Processing', closing: 'Clear to Close' }

const pad = (n) => String(n).padStart(2, '0')
const monthOf = (now) => {
  const d = new Date(now)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
// Closing date soonest first, then bigger loans first (same tie-break as loansInFlight).
const byDateAsc = (k) => (a, b) => String(a[k] || '9999').localeCompare(String(b[k] || '9999')) || Number(b.amount || 0) - Number(a.amount || 0)

export function loanCard(l, stage) {
  return {
    id: `loan:${l.id}`,
    loan_id: l.id,
    contact_id: l.contact_id || null,
    business_id: 'bay',
    name: l.borrower_name || '(no name)',
    stage,
    arive_stage: l.stage || null,
    amount: l.amount != null && Number.isFinite(Number(l.amount)) ? Number(l.amount) : null,
    lender: l.lender || null,
    closing_on: l.firm_closing_on || null,
    funded_on: l.funded_on || null,
    phone: l.borrower_phone || null,
    isLoan: true,
  }
}

export function closingColumns(loans, now = Date.now()) {
  const month = monthOf(now)
  const cards = { Processing: [], 'Clear to Close': [], 'Funded this month': [] }
  for (const l of loans || []) {
    if ((l.business_id ?? 'bay') !== 'bay' || isScenario(l) || l.role === 'assisted') continue
    if (l.funded_on || l.stage_group === 'funded') {
      if (String(l.funded_on || '').slice(0, 7) === month) cards['Funded this month'].push(loanCard(l, 'Funded this month'))
      continue
    }
    const stage = GROUP_TO_STAGE[l.stage_group]
    if (stage) cards[stage].push(loanCard(l, stage))
  }
  cards.Processing.sort(byDateAsc('closing_on'))
  cards['Clear to Close'].sort(byDateAsc('closing_on'))
  cards['Funded this month'].sort((a, b) => String(b.funded_on).localeCompare(String(a.funded_on)))
  return CLOSING_STAGES.map((stage) => ({ stage, isLost: false, isClosing: true, cards: cards[stage] }))
}

// One card per borrower: a contact whose loan is in a Closing column leaves
// the Sales OS columns.
export function withoutClosingContacts(rows, columns) {
  const ids = new Set(columns.flatMap((c) => c.cards.map((k) => k.contact_id)).filter(Boolean))
  return (rows || []).filter((r) => !ids.has(r.id))
}
