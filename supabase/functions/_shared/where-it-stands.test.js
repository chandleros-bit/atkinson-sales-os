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

import { pickCandidates, isEndStage, summaryToWrite, runBudgeted } from './where-it-stands.ts'

describe('cleanSummary sentences and post-check', () => {
  it('does not split on decimals or abbreviations, and keeps an unterminated last sentence', () => {
    expect(cleanSummary('Marcus has 6.5 weeks of notes. Call Dec. 20 about W-2s. Wait for the lender')).toBe(
      'Marcus has 6.5 weeks of notes. Call Dec. 20 about W-2s. Wait for the lender',
    )
    expect(cleanSummary('One. Two. Three. Four')).toBe('One. Two. Three.')
    expect(cleanSummary('Call Friday')).toBe('Call Friday')
  })
  it('rejects mentions of rates, percents, payments, dollars and approval', () => {
    for (const bad of ['Rate is locked.', 'He is at 6%.', 'Payment is due.', 'About $400 a month.', 'He is approved.', 'Pre-approval is in.']) {
      expect(cleanSummary(bad), bad).toBeNull()
    }
    expect(cleanSummary('Marcus is in Disclosed. Lock ends Dec 20.')).not.toBeNull()
  })
})

describe('isEndStage', () => {
  it('flags the end-of-road stages only', () => {
    for (const s of ['Lost', 'Nurture / Credit Repair', 'Nurture', 'Closed Non-Compatible']) expect(isEndStage(s)).toBe(true)
    for (const s of ['Disclosed', 'Open', null]) expect(isEndStage(s)).toBe(false)
  })
})

describe('pickCandidates', () => {
  const mk = (p, n, stage = 'Open') => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, stage }))
  it('drops end stages, puts no-summary first then oldest, and splits the cap fairly', () => {
    const gen = new Map([['b1', '2026-12-01T00:00:00Z'], ['b2', '2026-11-01T00:00:00Z']])
    const bay = [{ id: 'b1', stage: 'Disclosed' }, { id: 'b2', stage: 'Disclosed' }, { id: 'b3', stage: 'Disclosed' }, { id: 'bl', stage: 'Lost' }]
    expect(pickCandidates({ bay, mpg: [], generatedAt: gen, cap: 10 })).toEqual(['b3', 'b2', 'b1'])
    const out = pickCandidates({ bay: mk('b', 150), mpg: mk('m', 150), generatedAt: new Map(), cap: 200 })
    expect(out).toHaveLength(200)
    expect(out.filter((i) => i.startsWith('b'))).toHaveLength(100)
  })
  it('gives unused slots to the other book', () => {
    const out = pickCandidates({ bay: mk('b', 150), mpg: mk('m', 20), generatedAt: new Map(), cap: 200 })
    expect(out.filter((i) => i.startsWith('m'))).toHaveLength(20)
    expect(out.filter((i) => i.startsWith('b'))).toHaveLength(150)
  })
})

describe('summaryToWrite', () => {
  it('uses the model text when it passed', () => {
    expect(summaryToWrite('Good.', true, 'T')).toBe('Good.')
  })
  it('keeps the existing row when the model failed or was rejected', () => {
    expect(summaryToWrite(null, true, 'T')).toBeNull()
  })
  it('writes the template only when there is no row', () => {
    expect(summaryToWrite(null, false, 'T')).toBe('T')
  })
})

describe('runBudgeted', () => {
  it('runs with limited concurrency and stops starting new work past the deadline', async () => {
    let t = 0
    let active = 0
    let peak = 0
    const started = []
    const res = await runBudgeted([1, 2, 3, 4, 5, 6, 7, 8], async (x) => {
      started.push(x)
      active++
      peak = Math.max(peak, active)
      await Promise.resolve()
      t += 40
      active--
    }, { concurrency: 2, budgetMs: 100, now: () => t })
    expect(peak).toBeLessThanOrEqual(2)
    expect(res.left).toBe(8 - started.length)
    expect(started.length).toBeGreaterThan(0)
    expect(res.left).toBeGreaterThan(0)
  })
  it('processes everything when time allows and counts nothing left', async () => {
    const res = await runBudgeted([1, 2, 3], async () => {}, { concurrency: 4, budgetMs: 1000, now: () => 0 })
    expect(res.left).toBe(0)
  })
})
