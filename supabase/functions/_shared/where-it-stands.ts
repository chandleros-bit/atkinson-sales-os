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

// The model's reply, made safe to show: dashes and exclamation points out,
// at most three sentences. null = use the template.
export function cleanSummary(text: string | null | undefined): string | null {
  const t = String(text || '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/!/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
  if (!t || t.length > 600) return null
  const sentences = t.match(/[^.?]+[.?]+/g) || [t]
  return sentences.slice(0, 3).map((s) => s.trim()).join(' ')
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
