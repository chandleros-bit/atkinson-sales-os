// FUB loan custom fields -> refi facts (Updog specs Release 1 #2).
// contacts.raw already carries FUB custom fields (fub.ts PEOPLE_FIELDS =
// 'allFields'). Past clients have the closed loan's rate, amount, closing date
// and type there. These fill gaps only: Arive (loans) and the matched property
// record (past_client_property) always win.
//
// Value shapes seen 2026-12-20 (shape only): rate '6.50%', amounts '$350,000',
// date '2021-06-15', type Conventional / FHA / VA / HELOC / Unknown.
// Pure: no Supabase, no Deno.

export type FubLoanFacts = {
  rate: number | null
  loanAmount: number | null
  closingDate: string | null
  purchasePrice: number | null
  loanType: string | null
  subjectProperty: string | null
}

const str = (v: unknown): string | null => {
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}

// '$350,000' / '350000' / 350000 -> 350000. Not a positive number -> null.
export function parseMoney(v: unknown): number | null {
  const s = str(v)?.replace(/[$,\s]/g, '')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? n : null
}

// '6.50%' / '6.5' -> 6.5. Outside 0.5-20 (a typo or a fraction like 0.065) -> null.
export function parseRate(v: unknown): number | null {
  const s = str(v)?.replace(/[%\s]/g, '')
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) && n >= 0.5 && n <= 20 ? n : null
}

// 'YYYY-MM-DD' (or M/D/YYYY) -> 'YYYY-MM-DD'. Impossible or future dates -> null.
export function parseDate(v: unknown, now: Date = new Date()): string | null {
  const s = str(v)
  if (!s) return null
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]|$)/)
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s|$)/)
  if (!iso && !us) return null
  const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]] : [+us![3], +us![1], +us![2]]
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  if (dt.getTime() > now.getTime()) return null
  return dt.toISOString().slice(0, 10)
}

// A HELOC's rate, amount and date aren't the first mortgage, so a HELOC row
// gives nothing. 'Unknown' is no type.
export function fubLoanFacts(raw: Record<string, unknown> | null | undefined, now: Date = new Date()): FubLoanFacts {
  const r = raw ?? {}
  const type = str(r.customMortgageType)
  const none: FubLoanFacts = { rate: null, loanAmount: null, closingDate: null, purchasePrice: null, loanType: null, subjectProperty: null }
  if (type && /heloc|home\s*equity/i.test(type)) return none
  return {
    rate: parseRate(r.customInterestRate),
    loanAmount: parseMoney(r.customTotalLoanAmount),
    closingDate: parseDate(r.customCAClosingDate, now),
    purchasePrice: parseMoney(r.customPurchasePrice),
    loanType: type && !/^unknown$/i.test(type) ? type : null,
    subjectProperty: str(r.customSubjectProperty),
  }
}

export type RefiFacts = {
  recording_date: string | null
  sale_price: number | null
  orig_loan_amount: number | null
  rate_actual: number | null
  term_months: number | null
  market_value: number | null
  county: string | null
  loan_type: string | null // for the par rate (refi math)
}

type Src = 'property' | 'arive' | 'fub' | null

// First non-null value, with where it came from.
function pick<T>(...c: [T | null | undefined, Src][]): [T | null, Src] {
  for (const [v, s] of c) if (v != null) return [v, s]
  return [null, null]
}

// Precedence per field: property record -> Arive funded loan -> FUB.
// (Same order as before for the first two; FUB only fills what's left.)
// sources says which one each value came from, for opportunity_estimates.inputs.
export function mergeRefiFacts(
  p: Record<string, unknown> | null,
  funded: Record<string, unknown> | null | undefined,
  fub: FubLoanFacts | null,
): { facts: RefiFacts; sources: Record<string, Src> } {
  const fundedDate = funded ? ((funded.funded_on ?? funded.closed_on) as string | null) ?? null : null
  const [recording_date, s1] = pick<string>([p?.recording_date as string, 'property'], [fundedDate, 'arive'], [fub?.closingDate, 'fub'])
  const [sale_price, s2] = pick<number>([p?.sale_price as number, 'property'], [fub?.purchasePrice, 'fub'])
  const [orig_loan_amount, s3] = pick<number>([p?.orig_loan_amount as number, 'property'], [funded?.amount as number, 'arive'], [fub?.loanAmount, 'fub'])
  const [rate_actual, s4] = pick<number>([p?.rate_actual as number, 'property'], [funded?.rate as number, 'arive'], [fub?.rate, 'fub'])
  const [term_months] = pick<number>([p?.term_months as number, 'property'], [funded?.term_months as number, 'arive'])
  return {
    facts: {
      recording_date, sale_price, orig_loan_amount, rate_actual, term_months,
      market_value: (p?.market_value as number) ?? null,
      county: (p?.county as string) ?? null,
      loan_type: ((funded?.loan_type as string) || fub?.loanType) ?? null,
    },
    sources: { recording_date: s1, sale_price: s2, orig_loan_amount: s3, rate_actual: s4 },
  }
}
