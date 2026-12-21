// Refi math (Updog specs M5, 03-workflows.md §10). Pure and dependency-free:
// the nightly scoring (Deno) and the Opportunities page (browser) both use it.
// Every number is an estimate for ranking who to call. Never quote it.
//
// Settings key 'refi' (migration 0100): { rules: {...}, par: { on: 'YYYY-MM-DD',
// rates: { conventional, fha, va } } }. Missing values take the defaults.

export type RefiRules = {
  comp_pct: number // the LO's goal comp, percent of the new loan
  cost_flat: number // closing costs, dollars
  cost_pct: number // closing costs, percent of the balance
  min_drop: number // rate drop needed, percentage points
  max_payback_months: number
  new_term_months: number
  par_fresh_days: number // how long a typed par rate counts
}

// The same thresholds the source product ships with.
export const DEFAULT_REFI_RULES: RefiRules = {
  comp_pct: 1.5, cost_flat: 3000, cost_pct: 0, min_drop: 0.5, max_payback_months: 48, new_term_months: 360, par_fresh_days: 4,
}

// Comp choices for the switcher, in eighths of a point from 1% to 2.75%.
export const COMP_CHOICES = [1, 1.125, 1.25, 1.375, 1.5, 1.625, 1.75, 1.875, 2, 2.25, 2.5, 2.75]

export type ParRates = { conventional?: number | null; fha?: number | null; va?: number | null }
export type Par = { on?: string | null; rates?: ParRates | null }
export type RefiSetting = { rules?: Partial<RefiRules> | null; par?: Par | null }

export const PAR_TYPES: { key: keyof ParRates; label: string }[] = [
  { key: 'conventional', label: 'Conventional' },
  { key: 'fha', label: 'FHA' },
  { key: 'va', label: 'VA' },
]

const num = (v: unknown): number | null => {
  if (v == null || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) ? n : null
}

export function rulesFrom(setting: RefiSetting | null | undefined): RefiRules {
  const out = { ...DEFAULT_REFI_RULES }
  for (const [k, v] of Object.entries(setting?.rules ?? {})) {
    const n = num(v)
    if (n != null && n >= 0 && k in out) (out as Record<string, number>)[k] = n
  }
  return out
}

// Days from a YYYY-MM-DD to another (both calendar dates).
const dayGap = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000)

// The par rate counts for scoring only while it's recent (covers a weekend).
export function parIsFresh(par: Par | null | undefined, today: string, rules: RefiRules = DEFAULT_REFI_RULES): boolean {
  if (!par?.on || !/^\d{4}-\d{2}-\d{2}$/.test(par.on)) return false
  const gap = dayGap(par.on, today)
  return gap >= 0 && gap <= rules.par_fresh_days
}

// The par rate for a loan type; anything not FHA or VA prices as conventional.
export function parFor(par: Par | null | undefined, loanType?: string | null): number | null {
  const r = par?.rates ?? {}
  const t = String(loanType ?? '').toLowerCase()
  const key: keyof ParRates = /\bfha\b/.test(t) ? 'fha' : /\bva\b/.test(t) ? 'va' : 'conventional'
  return num(r[key]) ?? num(r.conventional)
}

// Monthly principal and interest.
export function payment(principal: number, ratePct: number, months: number): number {
  if (months <= 0) return principal
  const r = ratePct / 100 / 12
  if (r === 0) return principal / months
  return (principal * r) / (1 - Math.pow(1 + r, -months))
}

// Months left on the loan (whole months since closing, off the term).
export function remainingMonths(closedOn: string | null | undefined, termMonths: number | null | undefined, now: Date): number | null {
  if (!closedOn) return null
  const a = new Date(closedOn.length === 10 ? `${closedOn}T00:00:00Z` : closedOn)
  if (Number.isNaN(a.getTime())) return null
  let m = (now.getUTCFullYear() - a.getUTCFullYear()) * 12 + (now.getUTCMonth() - a.getUTCMonth())
  if (now.getUTCDate() < a.getUTCDate()) m -= 1
  return Math.max(0, (termMonths || 360) - Math.max(0, m))
}

export type RefiColor = 'green' | 'yellow' | 'red'
export type RefiResult = {
  drop: number | null
  costs: number | null
  newAmount: number | null
  savings: number | null // per month
  paybackMonths: number | null
  comp: number | null
  color: RefiColor | null
  why: string
}

const r3 = (n: number) => Math.round(n * 1000) / 1000

// Drop, monthly savings, payback and color for one loan. Costs are rolled
// into the new loan. Green: the drop and the payback both pass. Yellow: one
// passes and the other is close (within 1/8 point, or 25% more months), or
// the drop passes but the balance is unknown. Red: anything else.
export function refiMath(input: {
  rate: number | null | undefined
  newRate: number | null | undefined
  balance?: number | null
  remainingMonths?: number | null
  rules?: RefiRules
}): RefiResult {
  const rules = input.rules ?? DEFAULT_REFI_RULES
  const rate = num(input.rate)
  const newRate = num(input.newRate)
  const none: RefiResult = { drop: null, costs: null, newAmount: null, savings: null, paybackMonths: null, comp: null, color: null, why: '' }
  if (rate == null || newRate == null) return { ...none, why: rate == null ? 'No current rate' : 'No par rate' }
  const drop = r3(rate - newRate)
  const dropOk = drop >= rules.min_drop
  const dropClose = drop >= rules.min_drop - 0.125
  const balance = num(input.balance)
  if (balance == null || balance <= 0) {
    return { ...none, drop, color: dropOk ? 'yellow' : 'red', why: dropOk ? 'Rate drop passes; balance unknown' : 'Rate drop too small' }
  }
  const costs = Math.round(rules.cost_flat + (balance * rules.cost_pct) / 100)
  const newAmount = Math.round(balance + costs)
  const comp = Math.round((newAmount * rules.comp_pct) / 100)
  const left = num(input.remainingMonths) ?? rules.new_term_months
  const savings = Math.round(payment(balance, rate, left) - payment(newAmount, newRate, rules.new_term_months))
  if (savings <= 0) return { drop, costs, newAmount, savings, paybackMonths: null, comp, color: 'red', why: 'No monthly savings' }
  const paybackMonths = Math.ceil(costs / savings)
  const payOk = paybackMonths <= rules.max_payback_months
  const payClose = paybackMonths <= rules.max_payback_months * 1.25
  let color: RefiColor = 'red'
  let why = 'Rate drop and payback both miss'
  if (dropOk && payOk) { color = 'green'; why = 'Rate drop and payback both pass' }
  else if (dropOk && payClose) { color = 'yellow'; why = 'Payback a little long' }
  else if (payOk && dropClose) { color = 'yellow'; why = 'Rate drop a little small' }
  else if (!dropOk) why = 'Rate drop too small'
  else why = 'Payback too long'
  return { drop, costs, newAmount, savings, paybackMonths, comp, color, why }
}
