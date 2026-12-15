import { describe, it, expect } from 'vitest'
import { QUIET_TAG, INFO_LABEL, infoLine, fieldNameFor, publishPlan, withLoanStages, retagQuiet } from './quiet-publish.ts'

describe('quiet-publish helpers', () => {
  it('writes one plain info line', () => {
    expect(infoLine({ stage: 'Application Received', daysSinceTouch: 6, limit: 5 })).toBe('Application Received · 6d without a touch · limit 5')
  })
  it('finds the custom field by its label', () => {
    expect(fieldNameFor([{ label: 'CA Quiet Info', name: 'customCAQuietInfo' }], INFO_LABEL)).toBe('customCAQuietInfo')
    expect(() => fieldNameFor([], INFO_LABEL)).toThrow('Create the FUB custom field "CA Quiet Info" first')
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
})
