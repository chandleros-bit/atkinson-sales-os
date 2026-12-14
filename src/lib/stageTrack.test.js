import { describe, it, expect } from 'vitest'
import { stageTrack } from './stageTrack'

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
})
