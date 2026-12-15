// "Where it stands" (spec 2026-12-10 record page): two or three plain
// sentences on one deal. Pure helpers; the network call is in the function.

export type StandFacts = {
  firstName: string
  book: 'bay' | 'mpg'
  stage: string | null
  daysInStage: number | null
  lastTouchDays: number | null
  nextTask: { title: string; due: string | null } | null
  recent: { type: string; date: string; dir: string | null; text: string }[]
  loan: { stage: string | null; closing: string | null; lockExpires: string | null } | null
  docsNeeded: string[]
}

export const systemPrompt = () =>
  `You write a status note on one sales lead for the person who owns the relationship: two or three sentences. Use only the facts given. Say where the deal stands, what happened last, and what is next. Write plainly, like a seasoned loan officer or payments rep talking to himself. No em dashes, no exclamation points, no hype, no lists. Never state or imply a rate, payment, savings or approval. Never mention or guess age, race, religion, national origin, sex, familial status, disability or any other protected trait. Refer to a lock only as "rate lock", for example "the rate lock ends Dec 20". If the facts are thin, say so in one sentence. Reply with the note only.`

export const userPrompt = (f: StandFacts) => JSON.stringify(f)

// Sentences, without splitting on decimals ("6.5") or month abbreviations
// ("Dec. 20"); an unterminated last sentence is kept.
const ABBREV = /\b(?:jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|mr|mrs|ms|dr|st|vs|no)\.$/i
export function splitSentences(t: string): string[] {
  const parts = t.split(/(?<=[.?])\s+(?=[A-Z])/)
  const out: string[] = []
  for (const p of parts) {
    if (out.length && ABBREV.test(out[out.length - 1])) out[out.length - 1] += ` ${p}`
    else out.push(p)
  }
  return out.map((x) => x.trim()).filter(Boolean)
}

// Nothing the note says may sound like a rate, a savings claim, a dollar
// figure or an approval. "Payment" is banned for Bayway only (an MPG lead may
// really switch payment processors; a mortgage payment is a quote).
const BANNED = /%|\$\d|\brates?\b|\bapprov|\bsav(?:e|es|ings)\b/i
const PAYMENT = /\bpayments?\b/i
const RATE_LOCK = /\brate[\s-]?lock(?:s|ed)?\b/gi
const escapeRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// The model's reply, made safe to show: dashes and exclamation points out,
// at most three sentences. null = not usable (empty, too long, or it mentions
// a rate, payment or approval); the caller keeps the old row or uses the template.
export function cleanSummary(
  text: string | null | undefined,
  { allow = [], book }: { allow?: (string | null | undefined)[]; book?: 'bay' | 'mpg' } = {},
): string | null {
  const t = String(text || '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/!/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
  if (!t || t.length > 600) return null
  const out = splitSentences(t).slice(0, 3).join(' ')
  // The ban runs on a copy with the deal's own stage names and "rate lock"
  // taken out; the stored text stays as written.
  let check = out.replace(RATE_LOCK, ' ')
  for (const phrase of allow) if (phrase) check = check.replace(new RegExp(`\\b${escapeRe(phrase)}\\b(?!\\s+(?:for|by|at)\\b)`, 'gi'), ' ')
  if (BANNED.test(check)) return null
  if (book !== 'mpg' && PAYMENT.test(check)) return null
  return out
}

// End-of-road stages are not worth a nightly model call (MPG_STAGES names:
// Closed Non-Compatible, Nurture; Bayway: Lost, Nurture / Credit Repair).
// Bayway contacts only get a stage from the eight board stages (derive_stage),
// so Closed, Past Client and Other are defensive: if one ever shows up it is
// not a live deal. Excluding "Funded this month" is deliberate: a funded deal
// needs no nightly summary.
const END_STAGES = new Set([
  'lost', 'nurture / credit repair', 'nurture', 'closed non-compatible',
  'closed', 'funded this month', 'past client', 'other',
])
export const isEndStage = (stage: string | null | undefined) => END_STAGES.has(String(stage ?? '').trim().toLowerCase())

type Cand = { id: string; stage: string | null }

// Who to refresh: live stages only, people with no summary first, then the
// oldest summary. The cap is split evenly between the books; slots one book
// doesn't use go to the other.
export function pickCandidates({ bay, mpg, generatedAt, cap = 200 }: {
  bay: Cand[]; mpg: Cand[]; generatedAt: Map<string, string>; cap?: number
}): string[] {
  const order = (rows: Cand[]) =>
    rows
      .filter((r) => !isEndStage(r.stage))
      .map((r) => ({ id: r.id, at: generatedAt.get(r.id) ?? null }))
      .sort((x, y) => (x.at === y.at ? 0 : x.at === null ? -1 : y.at === null ? 1 : x.at < y.at ? -1 : 1))
      .map((r) => r.id)
  const b = order(bay)
  const m = order(mpg)
  const half = Math.floor(cap / 2)
  const takeB = Math.min(b.length, Math.max(half, cap - m.length))
  const takeM = Math.min(m.length, cap - takeB)
  return [...b.slice(0, takeB), ...m.slice(0, takeM)]
}

// A failed model call keeps the old summary only while it is fresher than this.
export const KEEP_DAYS = 3

// What to do for one contact. Without an API key the fresh template always
// wins (nothing better will come). When the model failed or its text was
// rejected, a recent row stays; an old or missing one gets the template.
// The caller stamps attempted_at either way so the contact goes to the back
// of the stalest-first line.
export function decideWrite({ modelText, hasKey, existingGeneratedAt, template, now }: {
  modelText: string | null; hasKey: boolean; existingGeneratedAt: string | null; template: string; now: number
}): { action: 'write'; text: string; template: boolean } | { action: 'keep' } {
  if (modelText) return { action: 'write', text: modelText, template: false }
  if (hasKey && existingGeneratedAt && now - new Date(existingGeneratedAt).getTime() < KEEP_DAYS * 86_400_000) return { action: 'keep' }
  return { action: 'write', text: template, template: true }
}

// Runs worker over items with limited concurrency and stops STARTING new items
// once budgetMs has passed. left = items never started.
export async function runBudgeted<T>(items: T[], worker: (x: T) => Promise<void>, { concurrency = 4, budgetMs = 100_000, now = () => Date.now(), start = now() }: { concurrency?: number; budgetMs?: number; now?: () => number; start?: number } = {}) {
  let next = 0
  const lane = async () => {
    while (next < items.length && now() - start < budgetMs) await worker(items[next++])
  }
  await Promise.all(Array.from({ length: concurrency }, lane))
  return { left: items.length - next }
}

const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function templateSummary(f: StandFacts): string {
  const stage = `${f.firstName} is in ${f.stage || 'no stage'}${f.daysInStage != null ? `, day ${f.daysInStage}` : ''}.`
  const touch =
    f.lastTouchDays == null
      ? 'No calls or notes logged yet.'
      : f.lastTouchDays === 0
        ? 'Last touch was today.'
        : `Last touch was ${f.lastTouchDays} day${f.lastTouchDays === 1 ? '' : 's'} ago.`
  const next = f.nextTask ? `Next up: ${f.nextTask.title}${f.nextTask.due ? `, due ${day(f.nextTask.due)}` : ''}.` : 'No next step is set.'
  return `${stage} ${touch} ${next}`
}
