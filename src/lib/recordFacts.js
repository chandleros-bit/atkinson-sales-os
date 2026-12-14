// The record page's Facts block (spec 2026-12-10 record page, "Facts").
// Bayway with an Arive file: read-only loan facts. Bayway without one: four
// quick fields saved in lead_quick_facts. MPG: Zoho Leads fields, written back
// through crm-action set_fields. Pure, no I/O.
import { isScenario, isOpen } from './loans'
import { localDateKey } from './crmActions'

export const QUICK_FIELDS = [
  { key: 'price_range', label: 'Price range', placeholder: '$350K to $400K' },
  { key: 'program', label: 'Program', options: ['Conventional', 'FHA', 'VA', 'USDA', 'DSCR', 'Bank statement', 'P&L', 'Other'] },
  { key: 'timeline', label: 'Timeline', options: ['Now', '1 to 3 months', '3 to 6 months', '6+ months'] },
  { key: 'credit_range', label: 'Credit range', options: ['Under 620', '620 to 679', '680 to 739', '740+'] },
]

// Zoho Leads API names, checked against the live org on 2026-12-11.
export const MPG_FIELDS = [
  { key: 'Monthly_Volume_1', label: 'Monthly volume', type: 'money' },
  {
    key: 'Current_Processor',
    label: 'Current processor',
    options: ['Square', 'Toast', 'Clover', 'Stripe', 'My Bank', 'Not yet taking cards', 'Not sure', 'Someone else'],
  },
  { key: 'Dual_Pricing', label: 'Pricing', type: 'bool', options: ['Dual pricing', 'Standard'] },
  { key: 'Statement_Status', label: 'Statement status', options: ['Uploaded', 'Sending by text', 'Not yet provided'] },
  { key: 'Software', label: 'POS' },
  { key: 'Lead_Source', label: 'Source', readOnly: true },
]

const money = (n) => (n == null || n === '' || !Number.isFinite(Number(n)) ? '' : `$${Math.round(Number(n)).toLocaleString('en-US')}`)
// Date-only strings use a noon anchor; timestamps are shown in local time.
const day = (iso) => {
  if (!iso) return ''
  const s = String(iso)
  const d = s.length > 10 ? new Date(s) : new Date(`${s}T12:00:00`)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// The best Arive loan for this contact: not a scenario, not assisted; open
// loans first, then newest updated_at, then id (so the pick is stable).
export function matchLoan(loans, contactId) {
  const mine = (loans || []).filter((l) => l.contact_id === contactId && !isScenario(l) && l.role !== 'assisted')
  mine.sort(
    (a, b) =>
      Number(isOpen(b)) - Number(isOpen(a)) ||
      String(b.updated_at || '').localeCompare(String(a.updated_at || '')) ||
      String(b.id || '').localeCompare(String(a.id || '')),
  )
  return mine[0] || null
}

const termLabel = (m) => (m % 12 === 0 ? `${m / 12} yr` : `${m} mo`)
const programLabel = (l) => [l.loan_type, l.term_months ? termLabel(Number(l.term_months)) : null].filter(Boolean).join(' ')

function lockLabel(l, now) {
  if (!l.lock_expires_on) return 'Not locked'
  return l.lock_expires_on < localDateKey(new Date(now)) ? `Expired ${day(l.lock_expires_on)}` : `Locked, expires ${day(l.lock_expires_on)}`
}

function mpgDisplay(f, v) {
  if (v == null || v === '-None-') return ''
  if (f.type === 'bool') return v === true ? 'Dual pricing' : v === false ? 'Standard' : ''
  if (typeof v === 'object') v = v.name ?? v.value ?? ''
  if (v === '-None-') return ''
  if (f.type === 'money') return money(v)
  return String(v)
}

// { mode: 'arive' | 'quick' | 'zoho', note, items: [{ key, label, value, editable, options?, placeholder? }] }
export function factsFor({ biz, loan = null, quick, raw, source = null, now = Date.now() }) {
  quick = quick || {}
  raw = raw || {}
  if (biz === 'mpg') {
    return {
      mode: 'zoho',
      note: 'Saves to Zoho',
      items: MPG_FIELDS.map((f) => {
        const value = mpgDisplay(f, raw[f.key])
        const options = f.options && value && !f.options.includes(value) ? [...f.options, value] : f.options
        return { key: f.key, label: f.label, value, editable: !f.readOnly, options, type: f.type }
      }),
    }
  }
  const src = { key: 'source', label: 'Source', value: source || '—', editable: false }
  if (loan) {
    return {
      mode: 'arive',
      note: `From Arive, imported ${day(loan.last_seen_at || loan.updated_at)}`,
      items: [
        { key: 'amount', label: 'Loan amount', value: money(loan.amount) || '—' },
        { key: 'purpose', label: 'Purpose', value: loan.purpose || '—' },
        { key: 'program', label: 'Program', value: programLabel(loan) || '—' },
        { key: 'lock', label: 'Rate lock', value: loan.funded_on ? '—' : lockLabel(loan, now) },
        { key: 'lender', label: 'Lender', value: loan.lender || '—' },
        { key: 'close', label: 'Target close', value: loan.funded_on ? `Funded ${day(loan.funded_on)}` : day(loan.firm_closing_on) || '—' },
        src,
      ].map((i) => ({ editable: false, ...i })),
    }
  }
  return {
    mode: 'quick',
    note: 'No Arive file yet',
    items: [
      ...QUICK_FIELDS.map((f) => ({ key: f.key, label: f.label, value: quick[f.key] || '', editable: true, options: f.options, placeholder: f.placeholder })),
      src,
    ],
  }
}

// The shown value -> what Zoho stores. null clears the field; NaN means the
// value is invalid and the caller must reject it (test with Number.isNaN).
export function zohoValue(key, shown) {
  const f = MPG_FIELDS.find((x) => x.key === key)
  const s = String(shown ?? '').trim()
  if (!f || s === '') return null
  if (f.type === 'money') return /^\$?[\d,]+(\.\d+)?$/.test(s) ? Number(s.replace(/[$,]/g, '')) : NaN
  if (f.options && !f.options.includes(s)) return NaN
  if (f.type === 'bool') return s === 'Dual pricing'
  return s
}

export const quickFactsMap = (rows) => Object.fromEntries((rows || []).map((r) => [r.field, r.value]))
