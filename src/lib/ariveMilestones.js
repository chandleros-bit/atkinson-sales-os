// Updog specs Release 1 #3 and #4 (specs/updog/03-workflows.md §4): from an
// imported Arive loan, its status key, the milestones it has reached and the
// people on it. Pure: no Supabase here (loansData.saveLoanExtras writes them).
import { norm, parseUsDate } from './ariveImport'

// Stage Name -> loans.status_key.
const STATUS_KEY = {
  'app intake': 'app_intake', qualification: 'qualification', 'pre-approved': 'pre_approved',
  'loan setup': 'loan_setup', disclosed: 'disclosed', 'submitted to uw': 'submitted_to_uw',
  'approved w/ conditions': 'approved_with_conditions', 're-submittal': 're_submittal',
  'clear to close': 'clear_to_close', 'docs out': 'docs_out', 'docs signed': 'docs_signed',
  'loan funded': 'loan_funded', 'loan finalized': 'loan_finalized',
  'broker check received': 'broker_check_received', adverse: 'adverse', suspended: 'suspended',
}
export const statusKey = (stage) => STATUS_KEY[norm(stage)] ?? null

// Stage Name -> the milestone that reaching it means.
const STAGE_MILESTONE = {
  'app intake': 'application_started', qualification: 'qualified', 'pre-approved': 'preapproved',
  'loan setup': 'loan_setup', disclosed: 'disclosed', 'submitted to uw': 'submitted_to_uw',
  'approved w/ conditions': 'approved_with_conditions', 're-submittal': 're_submittal',
  'clear to close': 'clear_to_close', 'docs out': 'docs_out', 'docs signed': 'docs_signed',
  'loan funded': 'funded', 'loan finalized': 'post_closed',
  'broker check received': 'broker_check_received', adverse: 'adverse', suspended: 'suspended',
}

// Dated report columns -> milestone. The saved report has some of these
// today; the rest are read if the report ever adds them. For a milestone with
// two names, the first filled one wins.
export const MILESTONE_COLUMNS = [
  ['TRID Completion Date', 'application_complete'],
  ['App/TRID Completed Date', 'application_complete'],
  ['Application Date', 'application_complete'],
  ['Credit Pulled Date', 'credit_pulled'],
  ['PreApproval Date', 'preapproved'],
  ['Pre-Approval Date', 'preapproved'],
  ['Lock Date', 'locked'],
  ['Disclosed', 'disclosed'],
  ['Disclosed Date', 'disclosed'],
  ['Submit to Underwriting', 'submitted_to_uw'],
  ['Submitted to UW Date', 'submitted_to_uw'],
  ['Appraisal Ordered Date', 'appraisal_ordered'],
  ['Appraisal Received Date', 'appraisal_received'],
  ['Title Ordered Date', 'title_ordered'],
  ['Title Received Date', 'title_received'],
  ['HOI Ordered Date', 'hoi_ordered'],
  ['HOI Received Date', 'hoi_received'],
  ['Approved with Conditions', 'approved_with_conditions'],
  ['Approved w/ Conditions Date', 'approved_with_conditions'],
  ['CD Signed Date', 'cd_signed'],
  ['Clear To Close', 'clear_to_close'],
  ['Clear To Close Date', 'clear_to_close'],
  ['Docs Out Date', 'docs_out'],
  ['Docs Signed / Loan Closed', 'docs_signed'],
  ['Loan Funded', 'funded'],
  ['Broker Check Received Date', 'broker_check_received'],
]

const ACTIVE_GROUPS = new Set(['prospect', 'processing', 'closing'])

// The loan's stage is new to the OS: a loan not stored before, or a stored
// one whose Stage Name changed (buildPreview sets is_new and prev_stage).
export const stageChanged = (loan) => !!loan.is_new || norm(loan.prev_stage) !== norm(loan.stage)

// A report date is a day; noon UTC keeps it on that day in every US zone.
const dayAt = (d) => `${d}T12:00:00.000Z`

// -> [{ milestone_key, reached_at, approximate }]. Dated columns first (a date
// after today isn't reached yet). When the stage changed and no column dates
// its milestone, it's recorded at the import time, marked approximate; only
// for loans still in progress, so an old closed loan seen for the first time
// doesn't look like it closed today.
export function milestonesFor(loan, nowIso) {
  const today = nowIso.slice(0, 10)
  const out = new Map()
  for (const [header, key] of MILESTONE_COLUMNS) {
    if (out.has(key)) continue
    const d = parseUsDate(loan.raw?.[header])
    if (d && d <= today) out.set(key, { milestone_key: key, reached_at: dayAt(d), approximate: false })
  }
  const key = STAGE_MILESTONE[norm(loan.stage)]
  const moved = loan.is_new ? ACTIVE_GROUPS.has(loan.stage_group) : stageChanged(loan)
  if (key && moved && !out.has(key)) out.set(key, { milestone_key: key, reached_at: nowIso, approximate: true })
  return [...out.values()]
}

const text = (v) => {
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}
const phone10 = (v) => {
  const d = String(v ?? '').replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : null
}

// -> [{ role, name, email, phone, company }] for the co-borrower and both agents.
export function partiesFor(loan) {
  const raw = loan.raw ?? {}
  return [
    {
      role: 'co_borrower', name: loan.co_borrower_name ?? null, email: loan.co_borrower_email ?? null,
      phone: phone10(raw['Co-Borrower Cell Phone']) ?? phone10(raw['Co-Borrower Home Phone']), company: null,
    },
    {
      role: 'buyer_agent', name: loan.buyer_agent_name ?? null, email: loan.buyer_agent_email ?? null,
      phone: loan.buyer_agent_phone ?? null, company: loan.buyer_agent_company ?? null,
    },
    {
      role: 'listing_agent', name: loan.seller_agent_name ?? null, email: loan.seller_agent_email ?? null,
      phone: loan.seller_agent_phone ?? null, company: loan.seller_agent_company ?? null,
    },
  ].filter((p) => text(p.name) || text(p.email))
}

// partner_profiles: [{ id, email, phone }]. Email, then last-10 phone (the
// same order as the dialer's agent match). Co-borrowers aren't partners.
export function matchPartner(party, partners) {
  if (party.role === 'co_borrower') return null
  const email = norm(party.email)
  if (email) {
    const hit = partners.find((p) => norm(p.email) === email)
    if (hit) return hit.id
  }
  const phone = phone10(party.phone)
  if (phone) {
    const hit = partners.find((p) => phone10(p.phone) === phone)
    if (hit) return hit.id
  }
  return null
}
