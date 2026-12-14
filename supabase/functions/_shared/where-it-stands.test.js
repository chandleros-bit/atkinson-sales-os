import { describe, it, expect } from 'vitest'
import { systemPrompt, userPrompt, cleanSummary, templateSummary } from './where-it-stands.ts'

const facts = {
  firstName: 'Marcus', book: 'bay', stage: 'Disclosed', daysInStage: 4, lastTouchDays: 3,
  nextTask: { title: 'Call about rate lock', due: '2026-12-12' },
  recent: [{ type: 'call', date: '2026-12-07', dir: 'outbound', text: 'Left Message' }],
  loan: { stage: 'Submitted to UW', closing: '2026-12-29', lockExpires: '2026-12-20' },
  docsNeeded: ['W-2s'],
}

describe('where-it-stands helpers', () => {
  it('the prompt keeps the house voice and the guardrails', () => {
    const s = systemPrompt()
    expect(s).toMatch(/two or three sentences/i)
    expect(s).toMatch(/no em dashes/i)
    expect(s).toMatch(/never state or imply a rate/i)
    expect(s).toMatch(/protected/i)
  })
  it('the user prompt is the facts as JSON', () => {
    expect(JSON.parse(userPrompt(facts))).toEqual(facts)
  })
  it('cleans the reply: no dashes or exclamation points, three sentences at most', () => {
    expect(cleanSummary('Marcus is in Disclosed — waiting on W-2s! Call Friday. Lock ends Dec 20. Extra line.')).toBe(
      'Marcus is in Disclosed, waiting on W-2s. Call Friday. Lock ends Dec 20.',
    )
    expect(cleanSummary('   ')).toBeNull()
    expect(cleanSummary('x'.repeat(700))).toBeNull()
  })
  it('writes a plain template without a model', () => {
    expect(templateSummary(facts)).toBe('Marcus is in Disclosed, day 4. Last touch was 3 days ago. Next up: Call about rate lock, due Dec 12.')
    expect(templateSummary({ ...facts, lastTouchDays: null, nextTask: null, daysInStage: null })).toBe(
      'Marcus is in Disclosed. No calls or notes logged yet. No next step is set.',
    )
  })
})
