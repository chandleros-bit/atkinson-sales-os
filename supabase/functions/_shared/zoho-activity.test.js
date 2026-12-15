import { describe, it, expect } from 'vitest'
import { mapActivity, occurredAt, snippet, contactExternalId, callDirection, mapZohoEmail, emailCheckList, emailOffDue, emailPassSkipped, myZohoEmailsFrom, leadEmailError, leadFailureSummary, emailLogLine, activityRunFailed } from './zoho-activity.ts'

describe('occurredAt', () => {
  it('prefers the call start time over created', () => {
    expect(
      occurredAt({ Call_Start_Time: '2026-07-12T15:00:00Z', Created_Time: '2026-07-01T00:00:00Z' }, 'call'),
    ).toBe('2026-07-12T15:00:00Z')
  })
  it('prefers the event start over created', () => {
    expect(
      occurredAt({ Start_DateTime: '2026-07-12T15:00:00Z', Created_Time: '2026-07-01T00:00:00Z' }, 'appointment'),
    ).toBe('2026-07-12T15:00:00Z')
  })
  it('falls back to created then modified for a note', () => {
    expect(occurredAt({ Created_Time: 'c', Modified_Time: 'm' }, 'note')).toBe('c')
    expect(occurredAt({ Modified_Time: 'm' }, 'note')).toBe('m')
  })
  it('returns null when nothing matches', () => {
    expect(occurredAt({}, 'call')).toBe(null)
  })
})

describe('snippet', () => {
  it('uses call description, then subject, then a duration fallback', () => {
    expect(snippet({ Description: 'Discussed pricing' }, 'call')).toBe('Discussed pricing')
    expect(snippet({ Subject: 'Owner callback' }, 'call')).toBe('Owner callback')
    expect(snippet({ Call_Duration: '3:20' }, 'call')).toBe('Call · 3:20')
    expect(snippet({}, 'call')).toBe('Call')
  })
  it('uses the event title, then subject', () => {
    expect(snippet({ Event_Title: 'Merchant demo' }, 'appointment')).toBe('Merchant demo')
    expect(snippet({ Subject: 'Underwriting call' }, 'appointment')).toBe('Underwriting call')
    expect(snippet({}, 'appointment')).toBe('Meeting')
  })
  it('uses note content, then title', () => {
    expect(snippet({ Note_Content: 'Statement analyzed' }, 'note')).toBe('Statement analyzed')
    expect(snippet({ Note_Title: 'Follow up' }, 'note')).toBe('Follow up')
    expect(snippet({}, 'note')).toBe('Note')
  })
})

describe('callDirection', () => {
  it('reads Zoho Call_Type prefix, case-insensitively', () => {
    expect(callDirection({ Call_Type: 'Outbound' })).toBe('outbound')
    expect(callDirection({ Call_Type: 'Outbound Call' })).toBe('outbound')
    expect(callDirection({ Call_Type: 'inbound' })).toBe('inbound')
    expect(callDirection({ Call_Type: 'Inbound Call' })).toBe('inbound')
  })
  it('returns null when Call_Type is missing or unrecognized', () => {
    expect(callDirection({})).toBe(null)
    expect(callDirection({ Call_Type: 'Missed' })).toBe(null)
  })
})

describe('contactExternalId', () => {
  it('reads Who_Id for calls and events', () => {
    expect(contactExternalId({ Who_Id: { id: '77' } }, 'call')).toBe('77')
    expect(contactExternalId({ Who_Id: { id: '88' } }, 'appointment')).toBe('88')
    expect(contactExternalId({}, 'call')).toBe(null)
  })
  it('falls back to a Lead in What_Id when Who_Id is null (MPG case)', () => {
    expect(
      contactExternalId({ Who_Id: null, What_Id: { id: '55' }, $se_module: 'Leads' }, 'call'),
    ).toBe('55')
    expect(
      contactExternalId({ Who_Id: null, What_Id: { id: '55' }, $se_module: 'Contacts' }, 'appointment'),
    ).toBe('55')
  })
  it('ignores What_Id when it points at a non-person module', () => {
    expect(contactExternalId({ What_Id: { id: '55' }, $se_module: 'Deals' }, 'call')).toBe(null)
    expect(contactExternalId({ What_Id: { id: '55' }, $se_module: 'Accounts' }, 'call')).toBe(null)
    expect(contactExternalId({ What_Id: { id: '55' } }, 'call')).toBe(null) // no $se_module
  })
  it('prefers Who_Id over What_Id when both are present', () => {
    expect(
      contactExternalId({ Who_Id: { id: '77' }, What_Id: { id: '55' }, $se_module: 'Leads' }, 'call'),
    ).toBe('77')
  })
  it('reads a note Parent_Id only when the parent is a person module', () => {
    expect(contactExternalId({ Parent_Id: { id: '5' }, $se_module: 'Contacts' }, 'note')).toBe('5')
    expect(contactExternalId({ Parent_Id: { id: '5' }, $se_module: 'Leads' }, 'note')).toBe('5')
    expect(contactExternalId({ Parent_Id: { id: '5' }, $se_module: 'Deals' }, 'note')).toBe(null)
    expect(contactExternalId({ Parent_Id: { id: '5' } }, 'note')).toBe('5') // unknown module: try the id
    expect(contactExternalId({}, 'note')).toBe(null)
  })
})

describe('mapActivity', () => {
  const contactIdByExternal = new Map([['77', 'uuid-contact']])
  it('namespaces external_id by type and resolves contact_id from Who_Id', () => {
    const row = mapActivity(
      { id: 12, Who_Id: { id: '77' }, Call_Start_Time: '2026-07-12T14:00:00Z', Description: 'Pricing Q', Call_Type: 'Outbound' },
      'call',
      contactIdByExternal,
    )
    expect(row).toMatchObject({
      business_id: 'mpg',
      source_crm: 'zoho',
      external_id: 'call-12',
      type: 'call',
      contact_id: 'uuid-contact',
      occurred_at: '2026-07-12T14:00:00Z',
      notes: 'Pricing Q',
      direction: 'outbound',
    })
    expect(row.raw.id).toBe(12)
  })
  it('leaves contact_id null when the Zoho id is unknown or missing', () => {
    expect(mapActivity({ id: 9, Who_Id: { id: '999' } }, 'call', contactIdByExternal).contact_id).toBe(null)
    expect(mapActivity({ id: 9 }, 'call', contactIdByExternal).contact_id).toBe(null)
  })
  it('resolves a call contact_id from a Lead in What_Id', () => {
    const row = mapActivity(
      { id: 14, Who_Id: null, What_Id: { id: '77', name: 'Kari Foster' }, $se_module: 'Leads' },
      'call',
      contactIdByExternal,
    )
    expect(row.external_id).toBe('call-14')
    expect(row.contact_id).toBe('uuid-contact')
  })
  it('resolves a note contact_id from its person parent', () => {
    const row = mapActivity(
      { id: 10, Parent_Id: { id: '77' }, $se_module: 'Contacts', Note_Content: 'Analyzed' },
      'note',
      contactIdByExternal,
    )
    expect(row.external_id).toBe('note-10')
    expect(row.contact_id).toBe('uuid-contact')
  })
  it('sets direction only for calls with a known direction', () => {
    expect(mapActivity({ id: 10, Parent_Id: { id: '77' }, $se_module: 'Contacts', Note_Content: 'x' }, 'note', contactIdByExternal).direction).toBe(null)
    expect(mapActivity({ id: 11, Who_Id: { id: '77' } }, 'call', contactIdByExternal).direction).toBe(null)
    expect(mapActivity({ id: 12, Who_Id: { id: '77' }, Call_Type: 'Inbound Call' }, 'call', contactIdByExternal).direction).toBe('inbound')
  })
})

describe('Zoho emails', () => {
  const mine = ['chandler@mediapaymentsgroup.com']
  it('maps an email on a lead, with direction', () => {
    expect(mapZohoEmail({ message_id: 'm1', sent: false, from: { email: 'owner@tacos.com' }, subject: 'Statements', time: '2026-12-09T15:00:00-06:00' }, 'c1', mine)).toEqual({
      business_id: 'mpg', source_crm: 'zoho', external_id: 'email-m1', type: 'email', direction: 'inbound', contact_id: 'c1',
      occurred_at: '2026-12-09T15:00:00-06:00', notes: 'Statements', raw: { message_id: 'm1', sent: false, from: { email: 'owner@tacos.com' }, subject: 'Statements', time: '2026-12-09T15:00:00-06:00' },
    })
    expect(mapZohoEmail({ message_id: 'm2', from: { email: 'Chandler@MediaPaymentsGroup.com' } }, 'c1', mine).direction).toBe('outbound')
    expect(mapZohoEmail({}, 'c1', mine)).toBeNull()
  })

  it('direction fails safe: no sent flag and no list of his addresses -> null', () => {
    expect(mapZohoEmail({ message_id: 'm3', from: { email: 'owner@tacos.com' } }, 'c1', []).direction).toBeNull()
    expect(mapZohoEmail({ message_id: 'm4', from: { email: 'owner@tacos.com' } }, 'c1').direction).toBeNull()
    expect(mapZohoEmail({ message_id: 'm5', sent: true }, 'c1', []).direction).toBe('outbound')
    expect(mapZohoEmail({ message_id: 'm6', from: 'chandler@mediapaymentsgroup.com' }, 'c1', [' Chandler@MediaPaymentsGroup.com ']).direction).toBe('outbound')
  })

  it('reads his addresses from the secret', () => {
    expect(myZohoEmailsFrom(() => 'A@x.com, b@y.com')).toEqual(['a@x.com', 'b@y.com'])
    expect(myZohoEmailsFrom(() => undefined)).toEqual(['chandler@mediapaymentsgroup.com'])
  })

  it('picks which leads to check: Open and Submitted, plus recent early-stage leads, capped', () => {
    const NOW = new Date('2026-12-10T15:00:00Z').getTime()
    const recent = new Date(NOW - 5 * 86400000).toISOString()
    const old = new Date(NOW - 90 * 86400000).toISOString()
    const rows = [
      { id: 'a', external_id: 'A', person_stage: 'Not Contacted', last_touch_at: old },
      { id: 'b', external_id: 'B', person_stage: 'Initial Lead Follow Up', last_touch_at: recent },
      { id: 'c', external_id: 'C', person_stage: 'Open', last_touch_at: old },
      { id: 'd', external_id: 'D', person_stage: 'Submitted', last_touch_at: recent },
      { id: 'e', external_id: 'E', person_stage: 'Approved', last_touch_at: recent },
    ]
    expect(emailCheckList(rows, NOW).map((r) => r.id)).toEqual(['d', 'c', 'b'])
    expect(emailCheckList(rows, NOW, 2)).toHaveLength(2)
  })

  it('logs "email sync appears off" at most once a Central day', () => {
    expect(emailOffDue(null, new Date('2026-12-10T15:00:00Z'))).toBe(true)
    expect(emailOffDue('2026-12-10T14:00:00Z', new Date('2026-12-10T20:00:00Z'))).toBe(false)
    expect(emailOffDue('2026-12-10T14:00:00Z', new Date('2026-12-11T07:00:00Z'))).toBe(true)
  })

  it('skips the per-lead pass for the rest of a Central day once sync was seen off', () => {
    const off = { ran_at: '2026-12-10T14:00:00Z', message: 'Zoho email sync appears off' }
    expect(emailPassSkipped(off, new Date('2026-12-10T20:00:00Z'))).toBe(true)
    // 05:59 UTC on the 11th is still the 10th in Central
    expect(emailPassSkipped(off, new Date('2026-12-11T05:59:00Z'))).toBe(true)
    // next Central day: probe again
    expect(emailPassSkipped(off, new Date('2026-12-11T07:00:00Z'))).toBe(false)
    expect(emailPassSkipped({ ran_at: '2026-12-10T14:00:00Z', message: 'email:3' }, new Date('2026-12-10T20:00:00Z'))).toBe(false)
    expect(emailPassSkipped(null, new Date('2026-12-10T20:00:00Z'))).toBe(false)
  })
})

describe('Zoho email pass, one lead at a time', () => {
  const err = (m) => new Error(m)
  it('sorts a lead fetch error: gone, stop the pass, or a failure', () => {
    expect(leadEmailError(err('Zoho GET Leads/1/Emails -> 404: {"code":"INVALID_URL_PATTERN"}'))).toBe('gone')
    expect(leadEmailError(err('Zoho GET Leads/1/Emails -> 400: {"code":"INVALID_DATA","message":"the id given seems to be invalid"}'))).toBe('gone')
    expect(leadEmailError(err('Zoho GET Leads/1/Emails -> 401: {"code":"INVALID_TOKEN"}'))).toBe('stop')
    expect(leadEmailError(err('Zoho GET Leads/1/Emails -> 429: too many requests'))).toBe('stop')
    expect(leadEmailError(err('Zoho GET Leads/1/Emails -> 500: oops'))).toBe('fail')
    expect(leadEmailError(err('network down'))).toBe('fail')
  })
  it('summarizes failed leads in one line', () => {
    expect(leadFailureSummary([])).toBeNull()
    expect(leadFailureSummary([err('Zoho GET -> 500: a'), err('b')])).toBe('email (2 leads failed: Zoho GET -> 500: a)')
    expect(leadFailureSummary([err('x')])).toBe('email (1 lead failed: x)')
  })
  it('says "appears off" only when a lead was read and none had email', () => {
    const now = new Date('2026-12-10T20:00:00Z')
    expect(emailLogLine({ succeeded: 3, emailCount: 0, lastLoggedAt: null, now })).toEqual([0, 'Zoho email sync appears off'])
    // already said today
    expect(emailLogLine({ succeeded: 3, emailCount: 0, lastLoggedAt: '2026-12-10T14:00:00Z', now })).toBeNull()
    // every lead errored: that's a failure, not "off"
    expect(emailLogLine({ succeeded: 0, emailCount: 0, lastLoggedAt: null, now })).toBeNull()
    expect(emailLogLine({ succeeded: 2, emailCount: 5, lastLoggedAt: null, now })).toEqual([5, 'email:5'])
  })
  it('the run fails when the core fetchers all failed, whatever the email pass did', () => {
    expect(activityRunFailed({ coreOk: 0 })).toBe(true)
    expect(activityRunFailed({ coreOk: 1 })).toBe(false)
  })
})

it('a stopped or partly failed pass never reads as "appears off"', () => {
  const now = new Date('2026-12-10T20:00:00Z')
  expect(emailLogLine({ succeeded: 3, emailCount: 0, lastLoggedAt: null, now, stopped: true })).toBeNull()
  expect(emailLogLine({ succeeded: 3, emailCount: 0, lastLoggedAt: null, now, failed: 1 })).toBeNull()
  // emails found still log, even if the pass stopped later
  expect(emailLogLine({ succeeded: 3, emailCount: 2, lastLoggedAt: null, now, stopped: true })).toEqual([2, 'email:2'])
})
