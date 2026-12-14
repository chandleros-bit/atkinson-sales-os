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
  `You write a status note on one sales lead for the person who owns the relationship: two or three sentences. Use only the facts given. Say where the deal stands, what happened last, and what is next. Write plainly, like a seasoned loan officer or payments rep talking to himself. No em dashes, no exclamation points, no hype, no lists. Never state or imply a rate, payment, savings or approval. Never mention or guess age, race, religion, national origin, sex, familial status, disability or any other protected trait. If the facts are thin, say so in one sentence. Reply with the note only.`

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

// Nothing the note says may sound like a rate, a payment, a dollar figure or an approval.
const BANNED = /%|\brates?\b|\bapprov|\bpayments?\b|\$\d/i

// The model's reply, made safe to show: dashes and exclamation points out,
// at most three sentences. null = not usable (empty, too long, or it mentions
// a rate, payment or approval); the caller keeps the old row or uses the template.
export function cleanSummary(text: string | null | undefined): string | null {
  const t = String(text || '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/!/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
  if (!t || t.length > 600) return null
  const out = splitSentences(t).slice(0, 3).join(' ')
  return BANNED.test(out) ? null : out
}

// End-of-road stages are not worth a nightly model call (MPG_STAGES names:
// Closed Non-Compatible, Nurture; Bayway: Lost, Nurture / Credit Repair).
const END_STAGES = new Set(['lost', 'nurture / credit repair', 'nurture', 'closed non-compatible'])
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

// What to write: the model's text if it passed the check; otherwise leave an
// existing row alone (null) and only write the template when there is none.
export function summaryToWrite(modelText: string | null, hasRow: boolean, template: string): string | null {
  if (modelText) return modelText
  return hasRow ? null : template
}

// Runs worker over items with limited concurrency and stops STARTING new items
// once budgetMs has passed. left = items never started.
export async function runBudgeted<T>(items: T[], worker: (x: T) => Promise<void>, { concurrency = 4, budgetMs = 100_000, now = () => Date.now() } = {}) {
  const start = now()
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
