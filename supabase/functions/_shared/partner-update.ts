// Weekly partner updates (Updog specs 03-workflows.md §6, M6). Every
// Thursday, one email draft per referral partner who shares an open Bayway
// loan: each shared client as first name and last initial, where the loan is
// in plain words and the next date. Never amounts, rates or addresses.
// Drafts go to bot_drafts (bot 'weekly_partner'); the LO approves them in
// Drafts, which opens Outlook and notes the partner in FUB. Nothing is sent
// from here. The wording is our own. Pure: no Supabase, no Deno.

export const BOT = 'weekly_partner'

const OPEN_GROUPS = ['prospect', 'processing', 'closing']
const ROLES = ['buyer_agent', 'listing_agent', 'referral_partner']

const norm = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
const phone10 = (v: unknown) => {
  const d = String(v ?? '').replace(/\D/g, '')
  return d.length >= 10 ? d.slice(-10) : ''
}
const email = (v: unknown) => {
  const s = String(v ?? '').trim()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null
}

// Where the loan is, in a few plain words. Unknown stage: "In progress".
const STAGE: Record<string, string> = {
  'app intake': 'Application in', qualification: 'Application in', 'pre-approved': 'Pre-approved',
  'loan setup': 'Loan setup', disclosed: 'Disclosures out', 'submitted to uw': 'With underwriting',
  'approved w/ conditions': 'Approved with conditions', 're-submittal': 'Clearing last conditions',
  'clear to close': 'Clear to close', 'docs out': 'Docs out', 'docs signed': 'Signed, funding next',
}
export const stageWords = (stage: unknown) => STAGE[norm(stage)] ?? 'In progress'

export type Loan = {
  id: string; business_id?: string | null; stage: string | null; stage_group: string | null
  borrower_first?: string | null; borrower_name?: string | null
  firm_closing_on?: string | null
  scenario_auto?: boolean | null; scenario_override?: boolean | null
  buyer_agent_name?: string | null; buyer_agent_email?: string | null; buyer_agent_phone?: string | null
  seller_agent_name?: string | null; seller_agent_email?: string | null; seller_agent_phone?: string | null
}
export type Party = { loan_id: string; role: string; partner_id?: string | null; contact_id?: string | null; name?: string | null; email?: string | null; phone?: string | null }
export type Partner = { id: string; contact_id?: string | null; name?: string | null; email?: string | null; phone?: string | null; hidden?: boolean | null }
export type Existing = { status: string; meta?: Record<string, unknown> | null }

// "Pat Example" -> "Pat E." Never the full last name.
export function shortName(first: unknown, full: unknown): string {
  const parts = String(full ?? '').trim().split(/\s+/).filter(Boolean)
  const f = String(first ?? '').trim() || parts[0] || 'Client'
  const last = parts.length > 1 ? parts[parts.length - 1] : ''
  return last ? `${f} ${last[0].toUpperCase()}.` : f
}

// 'YYYY-MM-DD' -> 'Fri 12/27'.
export function dayLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]
  return `${wd} ${d.getUTCMonth() + 1}/${d.getUTCDate()}`
}

// One shared client's line: "Pat E. · Clear to close · closing Fri 12/27".
export function clientLine(l: Loan, today: string): string {
  const parts = [shortName(l.borrower_first, l.borrower_name), stageWords(l.stage)]
  if (l.firm_closing_on && l.firm_closing_on >= today) parts.push(`closing ${dayLabel(l.firm_closing_on)}`)
  return parts.join(' · ')
}

export function composePartnerUpdate(o: { first: string | null; lines: string[] }) {
  const body = [
    `Hi ${o.first || 'there'},`,
    '',
    o.lines.length === 1 ? "Here's where our shared client stands this week:" : "Here's where our shared clients stand this week:",
    ...o.lines.map((x) => `- ${x}`),
    '',
    "If anything changes on your side, let me know and I'll keep things moving on mine.",
    '',
    'Thanks for the partnership,',
  ].join('\n')
  return { subject: o.lines.length === 1 ? 'Weekly update on our shared client' : 'Weekly update on our shared clients', body }
}

// The partner a person on a loan is: by id, then email, then phone, then the
// exact name. -> a Partner or null.
export function matchPartner(p: { partner_id?: string | null; name?: string | null; email?: string | null; phone?: string | null }, partners: Partner[]): Partner | null {
  if (p.partner_id) return partners.find((x) => x.id === p.partner_id) ?? null
  const em = norm(p.email)
  if (em) { const hit = partners.find((x) => norm(x.email) === em); if (hit) return hit }
  const ph = phone10(p.phone)
  if (ph) { const hit = partners.find((x) => phone10(x.phone) === ph); if (hit) return hit }
  const nm = norm(p.name)
  if (nm) { const hits = partners.filter((x) => norm(x.name) === nm); if (hits.length === 1) return hits[0] }
  return null
}

// loan_parties rows for a loan, or (before an import has filled them) the
// agent columns on the loan itself.
function peopleOn(l: Loan, parties: Party[]): Party[] {
  const own = parties.filter((p) => p.loan_id === l.id && ROLES.includes(p.role))
  if (own.length) return own
  return [
    { loan_id: l.id, role: 'buyer_agent', name: l.buyer_agent_name, email: l.buyer_agent_email, phone: l.buyer_agent_phone },
    { loan_id: l.id, role: 'listing_agent', name: l.seller_agent_name, email: l.seller_agent_email, phone: l.seller_agent_phone },
  ].filter((p) => p.name || p.email || p.phone)
}

// -> { rows, skipped }. week: the Thursday's date (YYYY-MM-DD, Central);
// today: the same date, for "closing" lines. One draft per partner per week;
// none while last week's is still waiting.
export function buildPartnerUpdates(input: {
  loans: Loan[]; parties: Party[]; partners: Partner[]; existing: Existing[]; week: string; today?: string
}) {
  const today = input.today ?? input.week
  const partners = (input.partners ?? []).filter((p) => !p.hidden)
  const blocked = new Set(
    (input.existing ?? [])
      .filter((e) => e.status === 'waiting' || e.meta?.week === input.week)
      .map((e) => String(e.meta?.partner_key ?? '')),
  )
  const byPartner = new Map<string, { to: { name: string | null; email: string; contact_id: string | null; partner_id: string | null }; loans: Loan[] }>()
  let unmatched = 0
  for (const l of input.loans ?? []) {
    if (l.business_id && l.business_id !== 'bay') continue
    if (!OPEN_GROUPS.includes(String(l.stage_group))) continue
    if (l.scenario_override ?? l.scenario_auto) continue
    for (const person of peopleOn(l, input.parties ?? [])) {
      const partner = matchPartner(person, partners)
      const to = email(partner?.email) ?? email(person.email)
      if (!to) { unmatched++; continue }
      const key = partner ? `p:${partner.id}` : `e:${to.toLowerCase()}`
      const entry = byPartner.get(key) ?? {
        to: { name: partner?.name ?? person.name ?? null, email: to, contact_id: partner?.contact_id ?? person.contact_id ?? null, partner_id: partner?.id ?? null },
        loans: [],
      }
      if (!entry.loans.some((x) => x.id === l.id)) entry.loans.push(l)
      byPartner.set(key, entry)
    }
  }

  const rows: Record<string, unknown>[] = []
  let already = 0
  for (const [key, { to, loans }] of byPartner) {
    if (blocked.has(key)) { already++; continue }
    // Soonest closing first; loans with no date last.
    const lines = loans
      .sort((a, b) => String(a.firm_closing_on ?? '9999').localeCompare(String(b.firm_closing_on ?? '9999')))
      .map((l) => clientLine(l, today))
    const first = String(to.name ?? '').trim().split(/\s+/)[0] || null
    const { subject, body } = composePartnerUpdate({ first, lines })
    rows.push({
      business_id: 'bay', bot: BOT, draft_type: 'email', contact_id: to.contact_id,
      to_name: to.name, to_email: to.email,
      subject, body, original_subject: subject, original_body: body, status: 'waiting',
      meta: { source: 'partner-updates', week: input.week, partner_key: key, partner_id: to.partner_id, loan_ids: loans.map((l) => l.id) },
    })
  }
  return { rows, skipped: { no_email: unmatched, already_drafted: already } }
}
