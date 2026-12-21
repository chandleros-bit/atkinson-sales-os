// Partners queues (Updog specs Release 1 #6, 04-screens/06-partners.md):
//   New from loans   agents the Arive sync added as partners, not yet reviewed
//   Who sent these?  loans with no referral source saved yet
// Pure: no Supabase here (partners.js loads and saves).

import { isScenario } from './loans'

export { isScenario }

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const phone10 = (v) => {
  const d = String(v ?? '').replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : null
}

// The partner named on a loan as buyer's or listing agent: email, phone or
// name (the same rule as v_partners).
export function agentOnLoan(p, l) {
  const email = norm(p.email)
  const phone = phone10(p.phone)
  const name = norm(p.name)
  return (!!email && [l.buyer_agent_email, l.seller_agent_email].some((e) => norm(e) === email))
    || (!!phone && [l.buyer_agent_phone, l.seller_agent_phone].some((x) => phone10(x) === phone))
    || (!!name && [l.buyer_agent_name, l.seller_agent_name].some((n) => norm(n) === name))
}

const loanDate = (l) => l.funded_on || l.closed_on || l.application_on || null

// -> [{ ...partner, loanCount, loanVolume, lastLoanOn }], newest loan first.
export function newFromLoans(partners, loans) {
  const real = (loans || []).filter((l) => !isScenario(l))
  return (partners || [])
    .filter((p) => p.source === 'arive' && !p.reviewed_at && !p.hidden)
    .map((p) => {
      const mine = real.filter((l) => agentOnLoan(p, l))
      return {
        ...p,
        loanCount: mine.length,
        loanVolume: mine.reduce((s, l) => s + (Number(l.amount) || 0), 0),
        lastLoanOn: mine.map(loanDate).filter(Boolean).sort().at(-1) ?? null,
      }
    })
    .sort((a, b) => String(b.lastLoanOn ?? '').localeCompare(String(a.lastLoanOn ?? '')) || norm(a.name).localeCompare(norm(b.name)))
}

const SOURCE_GROUPS = new Set(['prospect', 'processing', 'closing', 'funded'])

// Open or funded Bayway loans (not scenarios, not adverse) with no
// referral_partner row. referralLoanIds: loan ids that already have one.
export function whoSentThese(loans, referralLoanIds) {
  const done = new Set(referralLoanIds || [])
  return (loans || [])
    .filter((l) => (l.business_id ?? 'bay') === 'bay' && SOURCE_GROUPS.has(l.stage_group) && !isScenario(l) && !done.has(l.id))
    .sort((a, b) => String(b.application_on ?? '').localeCompare(String(a.application_on ?? '')) || String(a.borrower_name ?? '').localeCompare(String(b.borrower_name ?? '')))
}

export const NOT_A_REFERRAL = 'Not a referral'

// choice: { partner } | { notReferral: true } | { source: 'free text' }.
// -> the loan_parties row, or null when there's nothing to save.
export function referralRow(loanId, choice) {
  const base = { loan_id: loanId, role: 'referral_partner', source: 'manual', email: null, phone: null, company: null }
  if (choice?.partner) {
    const p = choice.partner
    return { ...base, partner_id: p.id, contact_id: p.contact_id ?? null, name: p.name, email: p.email ?? null, phone: p.phone ?? null, company: p.brokerage ?? null }
  }
  if (choice?.notReferral) return { ...base, partner_id: null, contact_id: null, name: NOT_A_REFERRAL }
  const text = String(choice?.source ?? '').trim()
  return text ? { ...base, partner_id: null, contact_id: null, name: text } : null
}

// Partners whose name, brokerage, email or phone matches the search, best first.
export function searchPartners(partners, q, limit = 8) {
  const s = norm(q)
  if (!s) return []
  const digits = s.replace(/\D/g, '')
  const hits = (partners || []).filter((p) => !p.hidden && (
    norm(p.name).includes(s) || norm(p.brokerage).includes(s) || norm(p.email).includes(s)
    || (digits.length >= 4 && String(p.phone ?? '').replace(/\D/g, '').includes(digits))))
  return hits
    .sort((a, b) => Number(!norm(a.name).startsWith(s)) - Number(!norm(b.name).startsWith(s)) || norm(a.name).localeCompare(norm(b.name)))
    .slice(0, limit)
}

// Agent loan_parties saved before the sync added their partner: link them
// by email, then phone, then exact name. -> [{ id, partner_id }].
export function partyLinks(parties, partners) {
  const live = (partners || []).filter((p) => !p.hidden)
  const out = []
  for (const party of parties || []) {
    if (party.partner_id || !['buyer_agent', 'listing_agent'].includes(party.role)) continue
    const email = norm(party.email)
    const phone = phone10(party.phone)
    const name = norm(party.name)
    const hit = (email && live.find((p) => norm(p.email) === email))
      || (phone && live.find((p) => phone10(p.phone) === phone))
      || (name && live.filter((p) => norm(p.name) === name).length === 1 && live.find((p) => norm(p.name) === name))
    if (hit) out.push({ id: party.id, partner_id: hit.id })
  }
  return out
}
