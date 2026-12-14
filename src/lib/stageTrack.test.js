import { describe, it, expect } from 'vitest'
import { stageTrack } from './stageTrack'
import { MPG_STAGES } from '../../supabase/functions/_shared/mpg-stages.ts'

const states = (t) => t.groups.flatMap((g) => g.segments.map((s) => `${s.label}:${s.state}`))

describe('stageTrack', () => {
  it('Bayway: passed, current, upcoming across Lead / In process / Closing', () => {
    const t = stageTrack('bay', 'Pre-Approved', null)
    expect(t.groups.map((g) => g.label)).toEqual(['Lead', 'In process', 'Closing'])
    expect(states(t)).toEqual([
      'New Lead:passed', 'Attempted:passed', 'Contacted/Working:passed', 'Application/Estimate Sent:passed',
      'Application Received:passed', 'Pre-Approved:current', 'Disclosed:upcoming',
      'Processing:upcoming', 'Clear to Close:upcoming', 'Funded:upcoming',
    ])
    expect(t.offTrack).toBe(false)
  })
  it('an Arive loan in closing sets the stage', () => {
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'processing' }).current).toBe('Processing')
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'closing' }).current).toBe('Clear to Close')
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'funded', funded_on: '2026-12-03' }).current).toBe('Funded this month')
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'prospect' }).current).toBe('Disclosed')
  })
  it('MPG uses its own stages', () => {
    const t = stageTrack('mpg', 'Open', null)
    expect(states(t)).toEqual(['Not Contacted:passed', 'Initial Lead Follow Up:passed', 'Open:current', 'Submitted:upcoming', 'Approved:upcoming'])
  })
  it('Nurture and Lost are off the track', () => {
    const t = stageTrack('bay', 'Nurture / Credit Repair', null)
    expect(t.offTrack).toBe(true)
    expect(states(t).every((s) => s.endsWith(':upcoming'))).toBe(true)
  })

  it('Bayway loan stages mark every earlier segment passed', () => {
    const all = ['New Lead', 'Attempted', 'Contacted/Working', 'Application/Estimate Sent', 'Application Received', 'Pre-Approved', 'Disclosed', 'Processing', 'Clear to Close', 'Funded']
    const check = (loan, idx) => {
      const exp = all.map((l, i) => `${l}:${i < idx ? 'passed' : i === idx ? 'current' : 'upcoming'}`)
      expect(states(stageTrack('bay', 'Disclosed', loan))).toEqual(exp)
    }
    check({ stage_group: 'processing' }, 7)
    check({ stage_group: 'closing' }, 8)
    check({ stage_group: 'funded', funded_on: '2026-12-03' }, 9)
  })
  it('a funded_on date wins over the loan stage_group', () => {
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'processing', funded_on: '2026-12-03' }).current).toBe('Funded this month')
  })
  it('null, unknown, Lost and MPG off-path stages are off the track', () => {
    for (const st of [null, undefined]) {
      const t = stageTrack('bay', st, null)
      expect(t.offTrack).toBe(true)
      expect(t.currentLabel).toBe('')
      expect(t.offTrackStage).toBe(null)
    }
    for (const [biz, st] of [['bay', 'Weird'], ['bay', 'Lost'], ['mpg', 'Nurture'], ['mpg', 'Closed Non-Compatible']]) {
      const t = stageTrack(biz, st, null)
      expect(t.offTrack).toBe(true)
      expect(t.offTrackStage).toBe(st)
      expect(t.currentLabel).toBe(st)
      expect(states(t).every((x) => x.endsWith(':upcoming'))).toBe(true)
    }
  })
  it('currentLabel is the segment label on the track, offTrackStage null', () => {
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'funded' }).currentLabel).toBe('Funded')
    const t = stageTrack('bay', 'Pre-Approved', null)
    expect(t.currentLabel).toBe('Pre-Approved')
    expect(t.offTrackStage).toBe(null)
  })
  it('MPG ignores a loan argument; an unknown biz is safe', () => {
    expect(stageTrack('mpg', 'Open', { stage_group: 'funded', funded_on: '2026-12-03' }).current).toBe('Open')
    const t = stageTrack('zzz', 'Open', null)
    expect(t.groups).toEqual([])
    expect(t.offTrack).toBe(true)
  })
  it('a Lost or Nurture contact with a Processing loan shows the loan stage (matches the board)', () => {
    expect(stageTrack('bay', 'Lost', { stage_group: 'processing' }).current).toBe('Processing')
    expect(stageTrack('bay', 'Nurture / Credit Repair', { stage_group: 'closing' }).offTrack).toBe(false)
  })
  it('an adverse or other loan does not change the track (matches the board)', () => {
    // Plan 2's closingColumns does not map adverse loans either, so the contact's own stage stands.
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'adverse' }).current).toBe('Disclosed')
    expect(stageTrack('bay', 'Pre-Approved', { stage_group: 'other' }).current).toBe('Pre-Approved')
  })
  it('MPG segments match the on-path MPG_STAGES (drift guard)', () => {
    const flat = stageTrack('mpg', 'Open', null).groups.flatMap((g) => g.segments.map((x) => x.stage))
    expect(flat).toEqual(MPG_STAGES.slice(0, MPG_STAGES.indexOf('Approved') + 1))
  })
})
