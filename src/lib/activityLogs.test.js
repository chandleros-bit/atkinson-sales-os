import { describe, it, expect, vi } from 'vitest'

vi.mock('./supabase', () => ({ isDemoMode: true, supabase: {} }))
const { buildLog } = await import('./activityLogs')

const now = new Date()
const person = { id: 'c1', name: 'Pat Example' }

describe('buildLog', () => {
  it('builds a face-to-face meeting with its person', () => {
    expect(buildLog({ kind: 'face_to_face', contact: person, occurredAt: now, note: '  coffee  ' })).toEqual({
      kind: 'face_to_face', business_id: 'bay', contact_id: 'c1', occurred_at: now.toISOString(), note: 'coffee',
      platform: null, workout_type: null, duration_band: null,
    })
  })
  it('needs a person for kinds that have one, not for the rest', () => {
    expect(() => buildLog({ kind: 'face_to_face', occurredAt: now })).toThrow('Pick who it was with')
    expect(buildLog({ kind: 'event_self_hosted', occurredAt: now }).contact_id).toBeNull()
    expect(buildLog({ kind: 'workout', contact: person, occurredAt: now, durationBand: 30 }).contact_id).toBeNull()
  })
  it('checks the platform, the workout length and the time', () => {
    expect(() => buildLog({ kind: 'social_post', occurredAt: now })).toThrow('Pick the platform')
    expect(buildLog({ kind: 'social_post', occurredAt: now, platform: 'instagram' }).platform).toBe('instagram')
    expect(() => buildLog({ kind: 'workout', occurredAt: now, durationBand: 20 })).toThrow('30 minutes or more')
    expect(buildLog({ kind: 'workout', occurredAt: now, durationBand: '45', workoutType: 'Running' })).toMatchObject({ duration_band: 45, workout_type: 'Running' })
    expect(() => buildLog({ kind: 'nope', occurredAt: now })).toThrow('Pick what you did')
    expect(() => buildLog({ kind: 'thank_you_card', contact: person, occurredAt: new Date(Date.now() + 3600_000) })).toThrow('future')
    expect(() => buildLog({ kind: 'thank_you_card', contact: person, occurredAt: 'x' })).toThrow('Pick when')
  })
})
