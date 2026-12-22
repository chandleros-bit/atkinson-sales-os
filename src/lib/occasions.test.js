import { describe, it, expect } from 'vitest'
import {
  nextOccurrence, parseBirthday, birthdayText, peopleFrom, upcomingOccasions, briefingOccasions,
  whenLabel, occasionDetail, chipText, loadOccasionSources,
} from './occasions'

// Mon Dec 28 2026, 10:00 Central.
const NOW = Date.parse('2026-12-28T16:00:00Z')
const who = (name, o = {}) => ({ name, business_id: 'bay', last_touch_at: null, ...o })
const sources = (o = {}) => ({ closings: [], properties: [], loans: [], extras: [], ...o })

describe('nextOccurrence', () => {
  it('counts today, wraps the year and gives the years', () => {
    expect(nextOccurrence('2021-12-28', '2026-12-28')).toEqual({ on: '2026-12-28', inDays: 0, years: 5 })
    expect(nextOccurrence('2021-01-02', '2026-12-28')).toEqual({ on: '2027-01-02', inDays: 5, years: 6 })
    expect(nextOccurrence('2021-12-27', '2026-12-28')).toEqual({ on: '2027-12-27', inDays: 364, years: 6 })
    expect(nextOccurrence(null, '2026-12-28')).toBeNull()
  })
  it('keeps Feb 29 in leap years and uses Feb 28 otherwise', () => {
    expect(nextOccurrence('2020-02-29', '2027-02-25').on).toBe('2027-02-28')
    expect(nextOccurrence('2020-02-29', '2028-02-25').on).toBe('2028-02-29')
    expect(nextOccurrence('2020-02-29', '2027-03-01').on).toBe('2028-02-29')
  })
})

describe('parseBirthday', () => {
  const T = '2026-12-28'
  it('reads with or without a year, Feb 29 included', () => {
    expect(parseBirthday('3/14/1985', T)).toEqual({ birthday: '1985-03-14', birthday_has_year: true })
    expect(parseBirthday(' 3/14 ', T)).toEqual({ birthday: '1904-03-14', birthday_has_year: false })
    expect(parseBirthday('2/29', T)).toEqual({ birthday: '1904-02-29', birthday_has_year: false })
    expect(parseBirthday('1985-03-14', T).birthday).toBe('1985-03-14')
    expect(parseBirthday('', T)).toEqual({ birthday: null, birthday_has_year: true })
  })
  it('refuses what is not a birthday', () => {
    expect(() => parseBirthday('March', T)).toThrow('Use month/day')
    expect(() => parseBirthday('2/30', T)).toThrow('calendar')
    expect(() => parseBirthday('2/29/1985', T)).toThrow('calendar')
    expect(() => parseBirthday('1/1/2030', T)).toThrow('year')
    expect(() => parseBirthday('1/1/1850', T)).toThrow('year')
  })
  it('shows back what was typed', () => {
    expect(birthdayText(parseBirthday('3/14', T))).toBe('3/14')
    expect(birthdayText(parseBirthday('3/14/1985', T))).toBe('3/14/1985')
    expect(birthdayText(null)).toBe('')
  })
})

describe('peopleFrom', () => {
  it('prefers the FUB closing over the recording a few days later', () => {
    const p = peopleFrom(sources({
      closings: [{ id: 'a', ...who('Pat Example'), closing: '2021-01-02' }],
      properties: [{ contact_id: 'a', recording_date: '2021-01-06', contact: who('Pat Example') }],
    })).get('a')
    expect(p.closedOn).toBe('2021-01-02')
  })
  it('moves to a newer funded loan and falls back to the recording date', () => {
    const map = peopleFrom(sources({
      closings: [{ id: 'a', ...who('Pat Example'), closing: '2021-01-02' }],
      properties: [{ contact_id: 'b', recording_date: '2020-05-05', contact: who('Lee Sample') }],
      loans: [{ id: 'l', contact_id: 'a', funded_on: '2025-06-01', contact: who('Pat Example') }],
    }))
    expect(map.get('a').closedOn).toBe('2025-06-01')
    expect(map.get('b').closedOn).toBe('2020-05-05')
  })
  it('leaves MPG people out', () => {
    expect(peopleFrom(sources({ extras: [{ contact_id: 'm', birthday: '1980-01-01', contact: who('Merchant', { business_id: 'mpg' }) }] })).size).toBe(0)
  })
})

describe('upcomingOccasions', () => {
  const src = sources({
    closings: [
      { id: 'a', ...who('Pat Example'), closing: '2021-01-02' },
      { id: 'b', ...who('New Buyer'), closing: '2026-12-28' },
      { id: 'c', ...who('Too Far'), closing: '2021-01-05' },
      { id: 'd', ...who('Reached Already', { last_touch_at: '2026-12-28T15:00:00Z' }), closing: '2024-12-28' },
      { id: 'e', ...who('Zed Today'), closing: '2025-12-28' },
    ],
    extras: [{ contact_id: 'a', birthday: '1904-01-04', birthday_has_year: false, contact: who('Pat Example') }],
  })
  it('lists today through 7 days, soonest first, reached people last for the day', () => {
    const rows = upcomingOccasions(src, { now: NOW })
    expect(rows.map((o) => `${o.name} ${o.kind} ${o.inDays} ${o.years}`)).toEqual([
      'Zed Today anniversary 0 1', 'Reached Already anniversary 0 2', 'Pat Example anniversary 5 6', 'Pat Example birthday 7 null',
    ])
    expect(rows.map((o) => o.handled)).toEqual([false, true, false, false])
  })
  it('uses the Central day late in the evening', () => {
    const late = Date.parse('2026-12-29T04:00:00Z') // 10 PM Dec 28 Central
    expect(upcomingOccasions(src, { now: late, days: 0 }).map((o) => o.name)).toContain('Zed Today')
  })
  it('briefs today only, and the weekend on Friday', () => {
    expect(briefingOccasions(src, NOW)).toHaveLength(2)
    const friday = Date.parse('2027-01-01T13:30:00Z')
    expect(briefingOccasions(src, friday).map((o) => o.on)).toEqual(['2027-01-02'])
  })
})

describe('labels', () => {
  it('reads plainly', () => {
    expect(whenLabel({ inDays: 0 })).toBe('today')
    expect(whenLabel({ inDays: 1 })).toBe('tomorrow')
    expect(whenLabel({ inDays: 5, on: '2027-01-02' })).toBe('Sat')
    expect(whenLabel({ inDays: 7, on: '2027-01-04' })).toBe('Jan 4')
    expect(occasionDetail({ kind: 'anniversary', years: 1 })).toBe('1 year since closing')
    expect(occasionDetail({ kind: 'birthday', years: 41 })).toBe('turns 41')
    expect(occasionDetail({ kind: 'birthday', years: null })).toBe('')
    expect(chipText({ kind: 'birthday', inDays: 3 })).toBe('Birthday in 3 days')
    expect(chipText({ kind: 'anniversary', inDays: 0, years: 2 })).toBe('2 years since closing today')
  })
})

describe('loadOccasionSources', () => {
  const db = { from: (t) => { const q = { t }; for (const m of ['select', 'eq', 'not', 'order']) q[m] = () => q; return q } }
  it('still loads anniversaries before 0103, but not when a real read fails', async () => {
    const read = (bad) => async (make) => {
      const { t } = make()
      if (t === bad) throw new Error('missing')
      return [{ t }]
    }
    const s = await loadOccasionSources(db, read('contact_extras'))
    expect(s).toMatchObject({ extras: [], birthdaysReady: false, closings: [{ t: 'contacts' }] })
    await expect(loadOccasionSources(db, read('contacts'))).rejects.toThrow('missing')
  })
})
