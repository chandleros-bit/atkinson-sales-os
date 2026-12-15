import { describe, it, expect } from 'vitest'
import { QUIET_TAG, INFO_LABEL, infoLine, fieldNameFor, publishPlan, withLoanStages, retagQuiet, guardPlan } from './quiet-publish.ts'

describe('quiet-publish helpers', () => {
  it('writes one plain info line', () => {
    expect(infoLine({ stage: 'Application Received', daysSinceTouch: 6, limit: 5 })).toBe('Application Received · 6d without a touch · limit 5')
  })
  it('finds the custom field by its label', () => {
    expect(fieldNameFor([{ label: 'CA Quiet Info', name: 'customCAQuietInfo' }], INFO_LABEL)).toBe('customCAQuietInfo')
    expect(() => fieldNameFor([], INFO_LABEL)).toThrow('Create the FUB custom field "CA Quiet Info" first')
  })
  it('rejects a field name that is not a plain identifier', () => {
    expect(() => fieldNameFor([{ label: 'CA Quiet Info', name: 'custom,raw->x' }], INFO_LABEL)).toThrow('not a plain identifier')
  })
  it('tags quiet contacts, refreshes the line, and untags the rest; other tags untouched', () => {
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
    expect(publishPlan({ quiet, contacts, field: 'customCAQuietInfo' })).toEqual([
      { externalId: '1', quiet: true, body: { tags: ['Working Estimate', QUIET_TAG], customCAQuietInfo: 'Contacted/Working · 7d without a touch · limit 5' } },
      { externalId: '2', quiet: true, body: { tags: ['CA Quiet', 'Hot'], customCAQuietInfo: 'Pre-Approved · 10d without a touch · limit 8' } },
      { externalId: '3', quiet: false, body: { tags: ['Application Received'], customCAQuietInfo: '' } },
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
  it('skips quiet contacts already tagged with the same info line', () => {
    const line = infoLine({ stage: 'Open', daysSinceTouch: 9, limit: 7 })
    const contacts = [
      { id: 'a', external_id: '1', tags: ['ca quiet'], info: line },
      { id: 'b', external_id: '2', tags: ['CA Quiet'], info: 'old' },
      { id: 'c', external_id: '3', tags: ['CA Quiet'] },
      { id: 'd', external_id: '4', tags: [], info: line },
    ]
    const quiet = ['a', 'b', 'c', 'd'].map((contactId) => ({ contactId, stage: 'Open', daysSinceTouch: 9, limit: 7, over: 2 }))
    expect(publishPlan({ quiet, contacts, field: 'f' }).map((p) => p.externalId)).toEqual(['2', '3', '4'])
  })
  it('dedupes quiet by contact, keeping the largest over', () => {
    const contacts = [{ id: 'a', external_id: '1', tags: [] }]
    const quiet = [
      { contactId: 'a', stage: 'Open', daysSinceTouch: 8, limit: 7, over: 1 },
      { contactId: 'a', stage: 'Open', daysSinceTouch: 12, limit: 7, over: 5 },
    ]
    const plan = publishPlan({ quiet, contacts, field: 'f' })
    expect(plan).toHaveLength(1)
    expect(plan[0].body.f).toContain('12d')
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
