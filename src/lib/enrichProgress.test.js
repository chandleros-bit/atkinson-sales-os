import { describe, it, expect, vi } from 'vitest'

const h = vi.hoisted(() => ({ demo: false, result: { data: null, error: null } }))
vi.mock('./supabase', () => ({
  get isDemoMode() {
    return h.demo
  },
  supabase: { from: () => ({ select: () => ({ maybeSingle: () => Promise.resolve(h.result) }) }) },
}))

const { enrichLine, enrichPct, loadEnrichProgress } = await import('./enrichProgress')

const NOW = new Date('2026-12-11T14:00:00Z').getTime() // Fri 8 AM Central
const row = { total: 520, checked: 75, last_date: '2026-12-10', last_checked: 25, last_matched: 19, last_title_rep: 6 }

describe('enrichProgress', () => {
  it('says what last night found', () => {
    expect(enrichLine(row, NOW)).toBe('Last night: 25 checked, 19 matched, 6 need the title rep')
  })
  it('names the day when it was not last night', () => {
    expect(enrichLine({ ...row, last_date: '2026-12-07' }, NOW)).toBe('Dec 7: 25 checked, 19 matched, 6 need the title rep')
  })
  it('is null before the first run', () => {
    expect(enrichLine({ ...row, last_date: null, checked: 0 }, NOW)).toBeNull()
    expect(enrichLine(null, NOW)).toBeNull()
  })
  it('gives overall progress', () => {
    expect(enrichPct(row)).toBe(14)
    expect(enrichPct({ total: 0, checked: 0 })).toBe(0)
  })
  it('clamps and tolerates bad numbers', () => {
    expect(enrichPct({ total: 10, checked: 15 })).toBe(100)
    expect(enrichPct({ total: 10, checked: -3 })).toBe(0)
    expect(enrichPct({ total: 'x', checked: 3 })).toBe(0)
    expect(enrichPct({ total: 10, checked: undefined })).toBe(0)
  })
  it('calls last_date equal to today in Central last night', () => {
    expect(enrichLine({ ...row, last_date: '2026-12-11' }, NOW)).toMatch(/^Last night:/)
  })
  it('just after Central midnight, the previous day is still last night', () => {
    const t = new Date('2026-12-11T06:30:00Z').getTime() // 12:30 AM Central Dec 11
    expect(enrichLine({ ...row, last_date: '2026-12-10' }, t)).toMatch(/^Last night:/)
    expect(enrichLine({ ...row, last_date: '2026-12-09' }, t)).toMatch(/^Dec 9:/)
  })
  it('works the day after spring-forward', () => {
    const t = new Date('2027-03-15T05:30:00Z').getTime() // 12:30 AM CDT Mar 15
    expect(enrichLine({ ...row, last_date: '2027-03-14' }, t)).toMatch(/^Last night:/)
    expect(enrichLine({ ...row, last_date: '2027-03-13' }, t)).toMatch(/^Mar 13:/)
  })
  it('loader rejects on error, returns data, and is null in demo mode', async () => {
    h.demo = false
    h.result = { data: null, error: new Error('boom') }
    await expect(loadEnrichProgress()).rejects.toThrow('boom')
    h.result = { data: row, error: null }
    await expect(loadEnrichProgress()).resolves.toEqual(row)
    h.demo = true
    await expect(loadEnrichProgress()).resolves.toBeNull()
  })
})
