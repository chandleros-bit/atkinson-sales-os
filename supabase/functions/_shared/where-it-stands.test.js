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
    expect(s).toMatch(/rate lock/i)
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

import { pickCandidates, isEndStage, decideWrite, runBudgeted } from './where-it-stands.ts'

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

describe('cleanSummary allowed phrases', () => {
  it('lets through the facts own stage names and rate lock', () => {
    expect(cleanSummary('Her rate lock ends Dec 20.', { book: 'bay' })).toBe('Her rate lock ends Dec 20.')
    expect(cleanSummary('The rate-locked loan closes soon.', { book: 'bay' })).not.toBeNull()
    expect(cleanSummary('Marcus is in Pre-Approved.', { allow: ['Pre-Approved'], book: 'bay' })).toBe('Marcus is in Pre-Approved.')
    expect(cleanSummary('Acme is in Approved.', { allow: ['Approved'], book: 'mpg' })).toBe('Acme is in Approved.')
    expect(cleanSummary('Loan is Clear to Close.', { allow: [null, 'Clear to Close'], book: 'bay' })).toBe('Loan is Clear to Close.')
  })
  it('still rejects rates, approvals, savings, percents and dollars', () => {
    for (const bad of ['Rates dropped this week.', 'He was approved for it.', 'He could save money.', 'Big savings here.', 'At 6% now.', 'Costs $400.']) {
      expect(cleanSummary(bad, { allow: ['Approved'], book: 'mpg' }), bad).toBeNull()
    }
  })
  it('bans payments for Bayway only', () => {
    expect(cleanSummary('Talk about the payment today.', { book: 'bay' })).toBeNull()
    expect(cleanSummary('He wants to switch payment processors.', { book: 'mpg' })).toBe('He wants to switch payment processors.')
  })
})

describe('isEndStage, Bayway closed and past-client names', () => {
  it('also skips closed, funded, past client and other', () => {
    for (const s of ['Closed', 'Funded this month', 'Past Client', 'Other']) expect(isEndStage(s)).toBe(true)
  })
})

describe('decideWrite', () => {
  const now = Date.parse('2026-12-14T12:00:00Z')
  const age = (d) => new Date(now - d * 86_400_000).toISOString()
  const base = { template: 'T', now }
  it('writes the model text when it passed', () => {
    expect(decideWrite({ ...base, modelText: 'Good.', hasKey: true, existingGeneratedAt: age(1) })).toEqual({ action: 'write', text: 'Good.', template: false })
  })
  it('without an API key always writes the fresh template', () => {
    expect(decideWrite({ ...base, modelText: null, hasKey: false, existingGeneratedAt: age(1) })).toEqual({ action: 'write', text: 'T', template: true })
  })
  it('keeps a recent row when the model failed, and bumps the attempt', () => {
    expect(decideWrite({ ...base, modelText: null, hasKey: true, existingGeneratedAt: age(2) })).toEqual({ action: 'keep' })
  })
  it('writes the template over an old row or when there is none', () => {
    expect(decideWrite({ ...base, modelText: null, hasKey: true, existingGeneratedAt: age(3) })).toEqual({ action: 'write', text: 'T', template: true })
    expect(decideWrite({ ...base, modelText: null, hasKey: true, existingGeneratedAt: null })).toEqual({ action: 'write', text: 'T', template: true })
  })
})

describe('runBudgeted start', () => {
  it('counts the budget from the given start', async () => {
    const res = await runBudgeted([1, 2, 3], async () => {}, { concurrency: 1, budgetMs: 100, now: () => 500, start: 300 })
    expect(res.left).toBe(3)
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
