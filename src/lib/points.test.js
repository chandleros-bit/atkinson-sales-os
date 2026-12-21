import { describe, it, expect } from 'vitest'
import {
  scoreActivity, scoreLog, pointsPreview, dailyPoints, centralDay, bankHolidays, isBusinessDay,
  streakFor, recentWorkdays, personalBest, LOG_KINDS,
} from './points'

const call = (outcome, o = {}) => ({ business_id: 'bay', type: 'call', direction: 'outbound', outcome, occurred_at: '2026-12-18T16:00:00Z', ...o })

describe('scoreActivity', () => {
  it('scores Bayway calls by outcome and texts at 2', () => {
    expect(scoreActivity(call('No Answer')).points).toBe(1)
    expect(scoreActivity(call('Left Message')).points).toBe(1)
    expect(scoreActivity(call('Busy')).points).toBe(1)
    expect(scoreActivity(call('Interested'))).toMatchObject({ outcome: 'conversation', points: 8 })
    expect(scoreActivity(call('Not Interested')).points).toBe(8)
    expect(scoreActivity(call('Meeting set')).points).toBe(10)
    expect(scoreActivity(call('Bad Number')).points).toBe(0)
    expect(scoreActivity(call(null)).points).toBe(1)
    expect(scoreActivity(call(null, { direction: 'inbound' })).points).toBe(8)
    expect(scoreActivity({ business_id: 'bay', type: 'text' }).points).toBe(2)
  })
  it('scores nothing for MPG, emails or notes', () => {
    expect(scoreActivity(call('Interested', { business_id: 'mpg' }))).toBeNull()
    expect(scoreActivity({ business_id: 'bay', type: 'email' })).toBeNull()
    expect(scoreActivity({ business_id: 'bay', type: 'note' })).toBeNull()
  })
})

describe('scoreLog', () => {
  it('scores every kind', () => {
    const want = { face_to_face: 12, event_self_hosted: 20, event_partner_hosted: 10, open_house_sponsored: 20, open_house_stop_by: 10, thank_you_card: 4, social_post: 4, social_dm: 2 }
    for (const [kind, pts] of Object.entries(want)) expect(scoreLog({ kind }).points).toBe(pts)
    expect([30, 45, 60].map((d) => scoreLog({ kind: 'workout', duration_band: d }).points)).toEqual([4, 6, 8])
    expect(LOG_KINDS).toHaveLength(9)
    expect(scoreLog({ kind: 'face_to_face', business_id: 'mpg' })).toBeNull()
    expect(scoreLog({ kind: 'nope' })).toBeNull()
    expect(pointsPreview('face_to_face')).toBe(12)
    expect(pointsPreview('workout', 45)).toBe(6)
    expect(pointsPreview(null)).toBe(0)
  })
})

describe('dailyPoints', () => {
  it('totals by Central day and bucket, fitness capped at 16', () => {
    const days = dailyPoints({
      activities: [call('Interested'), call('No Answer'), call('Interested', { occurred_at: '2026-12-19T03:00:00Z' })],
      logs: [
        { kind: 'face_to_face', occurred_at: '2026-12-18T18:00:00Z' },
        { kind: 'workout', duration_band: 60, occurred_at: '2026-12-18T12:00:00Z' },
        { kind: 'workout', duration_band: 60, occurred_at: '2026-12-18T13:00:00Z' },
        { kind: 'workout', duration_band: 30, occurred_at: '2026-12-18T14:00:00Z' },
      ],
    })
    // 03:00Z on the 19th is 9pm on the 18th in Central.
    expect(days.get('2026-12-18')).toEqual({ total: 8 + 1 + 8 + 12 + 16, buckets: { conversation: 17, in_person: 12, social: 0, fitness: 16 } })
    expect(centralDay('2026-12-19T03:00:00Z')).toBe('2026-12-18')
  })
})

describe('business days', () => {
  it('knows the 11 Federal Reserve holidays', () => {
    expect([...bankHolidays(2026)]).toEqual([
      '2026-01-01', '2026-01-19', '2026-02-16', '2026-05-25', '2026-06-19', '2026-07-04',
      '2026-09-07', '2026-10-12', '2026-11-11', '2026-11-26', '2026-12-25',
    ])
    // Sunday holidays move to Monday; Saturday ones don't move.
    expect(bankHolidays(2027).has('2027-07-05')).toBe(true) // July 4 is a Sunday
    expect(bankHolidays(2027).has('2027-12-25')).toBe(true) // a Saturday: not moved
    expect(bankHolidays(2027).has('2027-12-24')).toBe(false)
    expect(bankHolidays(2022).has('2022-12-26')).toBe(true)
    expect(isBusinessDay('2026-12-18')).toBe(true)
    expect(isBusinessDay('2026-12-19')).toBe(false)
    expect(isBusinessDay('2026-12-25')).toBe(false)
  })
})

describe('streakFor', () => {
  const at = (list) => new Map(list.map(([d, t]) => [d, { total: t, buckets: {} }]))
  it('counts back over workdays; weekends and holidays don\'t break it', () => {
    // Mon 12/14 .. Fri 12/18 at 100, weekend 0, Monday 12/21 today in progress.
    const days = at([['2026-12-14', 100], ['2026-12-15', 120], ['2026-12-16', 100], ['2026-12-17', 100], ['2026-12-18', 101], ['2026-12-11', 40]])
    expect(streakFor(days, '2026-12-21')).toBe(5)
    days.set('2026-12-21', { total: 100 })
    expect(streakFor(days, '2026-12-21')).toBe(6)
    // A Saturday at 100 adds to it.
    days.set('2026-12-19', { total: 100 })
    expect(streakFor(days, '2026-12-21')).toBe(7)
  })
  it('breaks on a missed workday, not on a holiday', () => {
    const days = at([['2026-12-23', 100], ['2026-12-24', 100], ['2026-12-28', 100]])
    expect(streakFor(days, '2026-12-28')).toBe(3) // Christmas Friday is a holiday
    days.delete('2026-12-23')
    expect(streakFor(days, '2026-12-28')).toBe(2)
    expect(streakFor(new Map(), '2026-12-28')).toBe(0)
  })
  it('lists recent workdays and the best day', () => {
    const days = at([['2026-12-17', 100], ['2026-12-18', 60], ['2026-12-16', 130]])
    const w = recentWorkdays(days, '2026-12-21', 4)
    expect(w.map((x) => x.day)).toEqual(['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-21'])
    expect(w.map((x) => x.met)).toEqual([true, true, false, false])
    expect(w.at(-1).today).toBe(true)
    expect(personalBest(days)).toEqual({ total: 130, day: '2026-12-16' })
    expect(personalBest(new Map())).toBeNull()
  })
})

describe('Meeting set (Release 1 #9)', async () => {
  const { scoreActivity } = await import('./points')
  it('scores a call whose note starts with Meeting set as 10', () => {
    expect(scoreActivity({ business_id: 'bay', type: 'call', outcome: 'Interested', notes: 'Meeting set: Tuesday 2pm' }).points).toBe(10)
    expect(scoreActivity({ business_id: 'bay', type: 'call', outcome: 'Interested', notes: 'set a meeting later' }).points).toBe(8)
  })
})
