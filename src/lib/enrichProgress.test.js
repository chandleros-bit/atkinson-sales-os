import { describe, it, expect } from 'vitest'
import { enrichLine, enrichPct } from './enrichProgress'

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
})
