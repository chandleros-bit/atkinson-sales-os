// Loan status updates at milestones (Updog specs 03-workflows.md §5, M6).
// When a loan reaches a milestone, one email draft per recipient (borrower,
// co-borrower, buyer's agent, listing agent) goes to bot_drafts as bot
// 'status_update', held for the LO to review in Drafts. Approving opens it in
// Outlook; nothing is sent from Sales OS. Unsent drafts drop after 7 days.
// The wording is our own. Pure: no Supabase here (statusUpdatesData.js loads
// and writes).

export const BOT = 'status_update'
export const HOLD_DAYS = 7
export const ROLES = ['borrower', 'co_borrower', 'buyer_agent', 'listing_agent']
const ROLE_LABEL = { borrower: 'borrower', co_borrower: 'co-borrower', buyer_agent: "buyer's agent", listing_agent: 'listing agent' }

// The milestones that send an update, in loan order (the furthest one wins
// when a loan reaches several at once). Appraisal received is left out: it
// is a manual send in the source product, and the stage it comes with already
// sends one. label: the milestone in plain words; client / agent: what it
// means, for each audience.
export const MILESTONES = [
  { key: 'application_complete', label: 'Application received', client: 'we have your full application and are setting up your loan', agent: 'the application is complete and the file is being set up' },
  { key: 'disclosed', label: 'Disclosed', client: 'your loan disclosures have gone out. Please sign them when you can so we can keep moving', agent: 'initial disclosures have gone out to the borrower' },
  { key: 'submitted_to_uw', label: 'Submitted to underwriting', client: 'your file is now with the underwriter', agent: 'the file has been submitted to underwriting' },
  { key: 'appraisal_ordered', label: 'Appraisal ordered', client: 'the appraisal has been ordered. The appraiser will reach out to set a time', agent: 'the appraisal has been ordered' },
  { key: 'title_ordered', label: 'Title ordered', client: 'title work has been ordered', agent: 'title has been ordered' },
  { key: 'hoi_ordered', label: 'Insurance requested', client: "we've asked for your homeowner's insurance details", agent: "homeowner's insurance has been requested" },
  { key: 'appraisal_scheduled', label: 'Appraisal scheduled', client: 'the appraisal visit is on the calendar', agent: 'the appraisal visit is scheduled' },
  { key: 'appraisal_inspected', label: 'Appraisal visit done', client: 'the appraiser has been out to the property', agent: 'the appraiser has inspected the property' },
  { key: 'appraisal_waived', label: 'Appraisal waived', client: "the appraisal was waived, so there's no appraisal visit to plan for", agent: 'the appraisal was waived' },
  { key: 'title_received', label: 'Title received', client: 'title work is back', agent: 'title work is back' },
  { key: 'hoi_received', label: 'Insurance received', client: "we have your homeowner's insurance", agent: "homeowner's insurance is in" },
  { key: 'approved_with_conditions', label: 'Approved with conditions', client: "you're approved! We're working through the last few conditions now", agent: 'the loan is approved with conditions, and we are clearing them' },
  { key: 're_submittal', label: 'Conditions sent back', client: "we've sent the underwriter the last items they asked for", agent: 'the last conditions are back with the underwriter' },
  { key: 'clear_to_close', label: 'Clear to close', client: "you're clear to close", agent: 'the loan is clear to close' },
  { key: 'cd_signed', label: 'Closing Disclosure signed', client: 'your Closing Disclosure is signed', agent: 'the borrower has signed the Closing Disclosure' },
  { key: 'docs_out', label: 'Docs out', client: 'your closing documents are out to the title company', agent: 'closing documents are out to title' },
  { key: 'funded', label: 'Funded', client: 'your loan has funded. Congratulations', agent: 'the loan has funded' },
]
const BY_KEY = new Map(MILESTONES.map((m, i) => [m.key, { ...m, rank: i }]))
export const milestoneOf = (key) => BY_KEY.get(key) || null

// Who gets which milestone. Borrowers and both agents on by default; the
// listing agent hears nothing about the appraisal.
export function defaultMatrix() {
  const m = {}
  for (const { key } of MILESTONES) {
    m[key] = { borrower: true, co_borrower: true, buyer_agent: true, listing_agent: !key.startsWith('appraisal_') }
  }
  return m
}

const first = (name) => String(name ?? '').trim().split(/\s+/)[0] || null
const initial = (name) => {
  const parts = String(name ?? '').trim().split(/\s+/)
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0] || 'your client'
}
const street = (addr) => String(addr ?? '').split(',')[0].trim() || null
const email = (v) => {
  const s = String(v ?? '').trim()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null
}

// -> { subject, body }. role: a ROLES key; m: a MILESTONES row.
export function composeStatus({ role, m, toName, borrowerName, street: st }) {
  const client = role === 'borrower' || role === 'co_borrower'
  const on = st ? ` on ${st}` : ''
  const lines = client
    ? [
        `Hi ${first(toName) || 'there'},`,
        '',
        `Good news on your loan${on}: ${m.client}.`,
        '',
        "I'll keep you posted as things move. If you have any questions, just reply here or call me.",
        '',
        'Thanks,',
      ]
    : [
        `Hi ${first(toName) || 'there'},`,
        '',
        `A quick update on ${initial(borrowerName)}'s loan${on}: ${m.agent}.`,
        '',
        "I'll let you know when the next step is done. Call me anytime with questions.",
        '',
        'Thanks,',
      ]
  return {
    subject: client ? `Loan update${st ? `: ${st}` : ''} · ${m.label}` : `${initial(borrowerName)}${st ? ` · ${st}` : ''}: ${m.label}`,
    body: lines.join('\n'),
  }
}

// One update per loan: its furthest new milestone that sends one.
// milestones: loan_milestones rows { loan_id, milestone_key, reached_at }.
export function newestByLoan(milestones) {
  const best = new Map()
  for (const r of milestones || []) {
    const m = milestoneOf(r.milestone_key)
    if (!m) continue
    const prev = best.get(r.loan_id)
    if (!prev || m.rank > prev.m.rank) best.set(r.loan_id, { row: r, m })
  }
  return best
}

// -> { rows, skipped }. The bot_drafts rows to insert.
// loans: { id, contact_id, borrower_name, borrower_first, borrower_email,
//   co_borrower_name, co_borrower_email, buyer_agent_name, buyer_agent_email,
//   property_address, scenario_auto, scenario_override, business_id }
// parties: loan_parties rows; contacts: { id, name, email } for borrowers;
// existing: status_update drafts { meta } (any status), so each loan +
// milestone + role is drafted once; matrix: defaultMatrix() or a saved one.
export function buildStatusUpdates({ milestones, loans, parties, contacts, existing, matrix = defaultMatrix() }) {
  const loanBy = new Map((loans || []).map((l) => [l.id, l]))
  const contactBy = new Map((contacts || []).map((c) => [c.id, c]))
  const partiesBy = new Map()
  for (const p of parties || []) partiesBy.set(`${p.loan_id}|${p.role}`, p)
  const done = new Set((existing || []).map((e) => `${e.meta?.loan_id}|${e.meta?.milestone}|${e.meta?.role}`))

  const rows = []
  const skipped = { scenario: 0, no_email: 0, already: 0, off: 0 }
  for (const [loanId, { row, m }] of newestByLoan(milestones)) {
    const l = loanBy.get(loanId)
    if (!l || (l.business_id && l.business_id !== 'bay')) continue
    if (l.scenario_override ?? l.scenario_auto) { skipped.scenario++; continue }
    const borrower = contactBy.get(l.contact_id)
    const borrowerName = l.borrower_name || borrower?.name || null
    const recipients = {
      borrower: { name: l.borrower_first || borrowerName, email: email(l.borrower_email) || email(borrower?.email), contact_id: l.contact_id || null },
      co_borrower: (() => { const p = partiesBy.get(`${loanId}|co_borrower`); return { name: p?.name || l.co_borrower_name, email: email(p?.email) || email(l.co_borrower_email), contact_id: p?.contact_id || null } })(),
      buyer_agent: (() => { const p = partiesBy.get(`${loanId}|buyer_agent`); return { name: p?.name || l.buyer_agent_name, email: email(p?.email) || email(l.buyer_agent_email), contact_id: p?.contact_id || null } })(),
      listing_agent: (() => { const p = partiesBy.get(`${loanId}|listing_agent`); return { name: p?.name, email: email(p?.email), contact_id: p?.contact_id || null } })(),
    }
    const sentTo = new Set()
    const made = []
    for (const role of ROLES) {
      const r = recipients[role]
      if (!r.name && !r.email) continue
      if (!matrix[m.key]?.[role]) { skipped.off++; continue }
      if (!r.email) { skipped.no_email++; continue }
      if (sentTo.has(r.email.toLowerCase())) continue
      if (done.has(`${loanId}|${m.key}|${role}`)) { skipped.already++; continue }
      sentTo.add(r.email.toLowerCase())
      const { subject, body } = composeStatus({ role, m, toName: r.name, borrowerName, street: street(l.property_address) })
      made.push({ role, r, subject, body })
    }
    for (const { role, r, subject, body } of made) {
      rows.push({
        business_id: 'bay', bot: BOT, draft_type: 'email',
        // Every draft notes on the borrower in FUB when approved: the loan is theirs.
        contact_id: l.contact_id || null,
        to_name: r.name || null, to_email: r.email,
        subject, body, original_subject: subject, original_body: body, status: 'waiting',
        meta: {
          source: 'status-updates', loan_id: loanId, milestone: m.key, role, reached_at: row.reached_at,
          label: m.label, borrower: borrowerName,
          headline: `Status update: ${m.label} · ${ROLE_LABEL[role]}`,
        },
      })
    }
  }
  return { rows, skipped }
}

// "borrower, co-borrower, 2 agents" from a loan's waiting drafts' roles.
export function whoLine(roles) {
  const set = new Set(roles)
  const parts = []
  if (set.has('borrower')) parts.push('borrower')
  if (set.has('co_borrower')) parts.push('co-borrower')
  const agents = ['buyer_agent', 'listing_agent'].filter((r) => set.has(r))
  if (agents.length === 2) parts.push('2 agents')
  else if (agents.length) parts.push(ROLE_LABEL[agents[0]])
  return parts.join(', ')
}

// Waiting drafts older than the hold are dropped.
export const expiredBefore = (now = Date.now()) => new Date(now - HOLD_DAYS * 86_400_000).toISOString()
