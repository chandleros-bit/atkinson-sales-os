// Weekly client updates (Updog specs Release 1 #5, specs/updog/06-build-plan.md).
// Every Friday, one email draft per borrower with an open loan and documents
// still outstanding in borrower_docs. Drafts go to bot_drafts (bot
// 'weekly_client'); the LO approves them in Drafts, as for every bot.
// Pure: no Supabase, no Deno.

export const BOT = 'weekly_client'

const OPEN_GROUPS = ['prospect', 'processing', 'closing']
// Stage order, so a borrower with two open loans gets the one furthest along.
const STAGE_ORDER = [
  'app intake', 'qualification', 'pre-approved', 'loan setup', 'disclosed', 'submitted to uw',
  'approved w/ conditions', 're-submittal', 'clear to close', 'docs out', 'docs signed',
]
const norm = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const rank = (stage: unknown) => STAGE_ORDER.indexOf(norm(stage))

// Plain words for where the loan is. Unknown stage: no line.
const WHERE: Record<string, string> = {
  'app intake': "we're reviewing your application",
  qualification: "we're reviewing your application",
  'pre-approved': "you're pre-approved",
  'loan setup': 'your loan is being set up',
  disclosed: 'your loan disclosures have gone out',
  'submitted to uw': 'your file is with the underwriter',
  'approved w/ conditions': "you're approved, and we're working through the last conditions",
  're-submittal': "we've sent the underwriter the last items they asked for",
  'clear to close': "you're clear to close",
  'docs out': 'your closing documents are out',
  'docs signed': "you've signed, and we're finishing up",
}

export type Loan = {
  id: string; contact_id: string | null; stage: string | null; stage_group: string | null
  borrower_first?: string | null; borrower_name?: string | null; borrower_email?: string | null
  property_address?: string | null; scenario_auto?: boolean | null; scenario_override?: boolean | null
}
export type Contact = { id: string; name?: string | null; email?: string | null }
export type Doc = { contact_id: string; doc_type: string }
export type Existing = { contact_id: string | null; status: string; meta?: Record<string, unknown> | null }

const street = (addr: unknown) => {
  const s = String(addr ?? '').split(',')[0].trim()
  return s || null
}

export function composeUpdate(o: { first: string | null; stage: string | null; street: string | null; docs: string[] }) {
  const where = WHERE[norm(o.stage)]
  const lines = [
    `Hi ${o.first || 'there'},`,
    '',
    `Here's your Friday update${o.street ? ` on ${o.street}` : ''}.${where ? ` Right now, ${where}.` : ''}`,
    '',
    o.docs.length === 1 ? 'To keep things moving, we still need one item from you:' : 'To keep things moving, we still need these from you:',
    ...o.docs.map((d) => `- ${d}`),
    '',
    "You can reply to this email with them attached. If anything on the list is hard to get, tell me and we'll find a way around it.",
    '',
    'Have a great weekend,',
  ]
  return {
    subject: o.street ? `Your loan update: ${o.street}` : 'Your weekly loan update',
    body: lines.join('\n'),
  }
}

// -> { rows, skipped }. week: the Friday's date (YYYY-MM-DD, Central).
// Skips: scenario loans; borrowers with nothing outstanding; anyone who
// already has a weekly update this week, or one still waiting from before.
export function buildClientUpdates(input: {
  loans: Loan[]; contacts: Contact[]; docs: Doc[]; existing: Existing[]; week: string
}) {
  const docsBy = new Map<string, string[]>()
  for (const d of input.docs) {
    const t = String(d.doc_type ?? '').trim()
    if (!t) continue
    const list = docsBy.get(d.contact_id) ?? []
    if (!list.includes(t)) list.push(t)
    docsBy.set(d.contact_id, list)
  }
  const blocked = new Set(
    input.existing
      .filter((e) => e.contact_id && (e.status === 'waiting' || e.meta?.week === input.week))
      .map((e) => e.contact_id as string),
  )
  const contacts = new Map(input.contacts.map((c) => [c.id, c]))

  // One loan per borrower: the open one furthest along.
  const best = new Map<string, Loan>()
  for (const l of input.loans) {
    if (!l.contact_id || !OPEN_GROUPS.includes(String(l.stage_group))) continue
    if (l.scenario_override ?? l.scenario_auto) continue
    const prev = best.get(l.contact_id)
    if (!prev || rank(l.stage) > rank(prev.stage)) best.set(l.contact_id, l)
  }

  const rows: Record<string, unknown>[] = []
  let nothingOwed = 0, already = 0
  for (const [cid, l] of best) {
    const docs = (docsBy.get(cid) ?? []).sort((a, b) => a.localeCompare(b))
    if (!docs.length) { nothingOwed++; continue }
    if (blocked.has(cid)) { already++; continue }
    const c = contacts.get(cid)
    const first = l.borrower_first || String(c?.name ?? l.borrower_name ?? '').split(' ')[0] || null
    const { subject, body } = composeUpdate({ first, stage: l.stage, street: street(l.property_address), docs })
    rows.push({
      business_id: 'bay', bot: BOT, draft_type: 'email', contact_id: cid,
      to_name: c?.name ?? l.borrower_name ?? null, to_email: l.borrower_email || c?.email || null,
      subject, body, original_subject: subject, original_body: body, status: 'waiting',
      meta: { source: 'client-updates', week: input.week, loan_id: l.id, stage: l.stage, docs },
    })
  }
  return { rows, skipped: { nothing_owed: nothingOwed, already_drafted: already } }
}

// The calendar date in Central time, for the week key.
export function centralDate(now: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
