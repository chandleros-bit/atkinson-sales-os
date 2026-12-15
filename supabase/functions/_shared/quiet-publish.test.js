import { describe, it, expect } from 'vitest'
import * as mod from './quiet-publish.ts'
import { QUIET_TAG, publishPlan, withLoanStages, retagQuiet, guardPlan } from './quiet-publish.ts'

describe('quiet-publish helpers', () => {
  it('tags quiet contacts and untags the rest; other tags untouched, no custom field written', () => {
    const contacts = [
      { id: 'a', external_id: '1', tags: ['Working Estimate'] },
      { id: 'b', external_id: '2', tags: ['CA Quiet', 'Hot'] },
      { id: 'c', external_id: '3', tags: ['ca quiet', 'Application Received'] },
      { id: 'd', external_id: '4', tags: ['Attempted'] },
    ]
    const quiet = [
      { contactId: 'a', stage: 'Contacted/Working', daysSinceTouch: 7, limit: 5 },
      { contactId: 'b', stage: 'Pre-Approved', daysSinceTouch: 10, limit: 8 },
    ]
    expect(publishPlan({ quiet, contacts })).toEqual([
      { externalId: '1', quiet: true, body: { tags: ['Working Estimate', QUIET_TAG] } },
      { externalId: '3', quiet: false, body: { tags: ['Application Received'] } },
    ])
  })
  it('retags against the live list', () => {
    expect(retagQuiet(['Hot'], true)).toEqual(['Hot', QUIET_TAG])
    expect(retagQuiet(['Hot', 'CA QUIET'], false)).toEqual(['Hot'])
    expect(retagQuiet(null, false)).toEqual([])
  })
  it('gives contacts in Arive processing or closing their board stage', () => {
    const rows = withLoanStages([{ id: 'a', stage: 'Disclosed' }, { id: 'b', stage: 'Disclosed' }], [
      { contact_id: 'a', stage_group: 'closing' },
      { contact_id: 'b', stage_group: 'prospect' },
    ])
    expect(rows.map((r) => r.stage)).toEqual(['Clear to Close', 'Disclosed'])
  })
  it('skips quiet contacts already tagged, whatever their old info', () => {
    const contacts = [
      { id: 'a', external_id: '1', tags: ['ca quiet'] },
      { id: 'b', external_id: '2', tags: ['CA Quiet'] },
      { id: 'c', external_id: '3', tags: [] },
      { id: 'd', external_id: '4', tags: ['Hot'] },
    ]
    const quiet = ['a', 'b', 'c', 'd'].map((contactId) => ({ contactId, stage: 'Open', daysSinceTouch: 9, limit: 7, over: 2 }))
    expect(publishPlan({ quiet, contacts }).map((p) => p.externalId)).toEqual(['3', '4'])
  })
  it('dedupes quiet by contact: one write however many quiet entries', () => {
    const contacts = [{ id: 'a', external_id: '1', tags: [] }]
    const quiet = [
      { contactId: 'a', stage: 'Open', daysSinceTouch: 8, limit: 7, over: 1 },
      { contactId: 'a', stage: 'Open', daysSinceTouch: 12, limit: 7, over: 5 },
    ]
    const plan = publishPlan({ quiet, contacts })
    expect(plan).toHaveLength(1)
    expect(plan[0].body).toEqual({ tags: [QUIET_TAG] })
  })
  it('no longer knows about custom fields', () => {
    expect(mod).not.toHaveProperty('INFO_LABEL')
    expect(mod).not.toHaveProperty('infoLine')
    expect(mod).not.toHaveProperty('fieldNameFor')
  })
  it('retagQuiet returns a copy even when nothing changes', () => {
    const t = ['CA Quiet', 'Hot']
    expect(retagQuiet(t, true)).not.toBe(t)
    expect(retagQuiet(t, true)).toEqual(t)
  })
  it('guards against mass untagging', () => {
    const mk = (n, quiet) => Array.from({ length: n }, (_, i) => ({ externalId: String(i), quiet }))
    const tagged = (n) => Array.from({ length: n }, () => ({ tags: ['CA Quiet'] }))
    expect(() => guardPlan({ plan: mk(30, false), contacts: tagged(40) })).toThrow(/Refusing to untag 30 of 40/)
    expect(() => guardPlan({ plan: mk(30, false), contacts: tagged(40), force: true })).not.toThrow()
    expect(() => guardPlan({ plan: mk(30, false), contacts: tagged(80) })).not.toThrow()
    expect(() => guardPlan({ plan: mk(25, false), contacts: tagged(25) })).not.toThrow()
    expect(() => guardPlan({ plan: mk(30, true), contacts: tagged(30) })).not.toThrow()
  })
})
