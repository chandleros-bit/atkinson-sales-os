import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { fubAdapter, zohoAdapter } from './crm.ts'

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: () => null },
  text: async () => JSON.stringify(body),
  json: async () => body,
})

const realFetch = globalThis.fetch
const ENV = {
  FUB_API_KEY: 'k', FUB_USER_ID: '12',
  ZOHO_CLIENT_ID: 'a', ZOHO_CLIENT_SECRET: 'b', ZOHO_REFRESH_TOKEN: 'c',
}
const env = (extra = {}) => (k) => ({ ...ENV, ...extra })[k]

beforeEach(() => {
  globalThis.Deno = { env: { get: (k) => ENV[k] } }
})
afterEach(() => {
  globalThis.fetch = realFetch
  delete globalThis.Deno
})

describe('fubAdapter', () => {
  it('logs a call and returns FUB\'s id', async () => {
    globalThis.fetch = vi.fn(async () => response(201, { id: 48213 }))
    const out = await fubAdapter(env()).send.logCall({ externalId: '4821', phone: '5', outcome: 'Busy', durationMin: 1 })
    expect(out).toEqual({ id: 48213 })
    const [url, init] = globalThis.fetch.mock.calls[0]
    expect(url).toBe('https://api.followupboss.com/v1/calls')
    expect(JSON.parse(init.body)).toMatchObject({ personId: 4821, isIncoming: false, duration: 60 })
  })

  it('pushes by PUT dueDate by default', async () => {
    globalThis.fetch = vi.fn(async () => response(200, {}))
    expect(await fubAdapter(env()).send.pushTask({ externalId: '9001', dueDate: '2026-10-21' })).toEqual({ id: '9001' })
    const [url, init] = globalThis.fetch.mock.calls[0]
    expect([String(url), init.method, JSON.parse(init.body)]).toEqual(['https://api.followupboss.com/v1/tasks/9001', 'PUT', { dueDate: '2026-10-21' }])
  })

  it('reschedules by complete + recreate when FUB_PUSH_MODE says so', async () => {
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce(response(200, {}))
      .mockResolvedValueOnce(response(201, { id: 9300 }))
    const out = await fubAdapter(env({ FUB_PUSH_MODE: 'complete_and_recreate' })).send.pushTask({
      externalId: '9001', dueDate: '2026-10-21', contactExternalId: '4821', title: 'Call Jo', type: 'Weird type',
    })
    expect(out).toEqual({ id: 9300, also: ['9001'], rescheduled: true })
    expect(JSON.parse(globalThis.fetch.mock.calls[0][1].body)).toEqual({ isCompleted: true })
    expect(JSON.parse(globalThis.fetch.mock.calls[1][1].body)).toMatchObject({ personId: 4821, assignedUserId: 12, type: 'Follow Up', dueDate: '2026-10-21' })
  })
})

describe('fubAdapter setStage', () => {
  it('marks Lost by swapping tags, and reports the column the lead left', async () => {
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce(response(200, { id: 3486, stage: 'Lead', tags: ['DSCR', 'attempted'] }))
      .mockResolvedValueOnce(response(200, {}))
    const out = await fubAdapter(env()).send.setStage({ externalId: '3486', target: 'lost' })
    expect(out).toEqual({ id: '3486', tags: ['DSCR', 'Lost'], previous: 'attempted' })
    const [url, init] = globalThis.fetch.mock.calls[1]
    expect([String(url), init.method, JSON.parse(init.body)]).toEqual(['https://api.followupboss.com/v1/people/3486', 'PUT', { tags: ['DSCR', 'Lost'] }])
  })
})

describe('fubAdapter setTemperature', () => {
  it('reads the person, swaps the temperature tag and PUTs the full list', async () => {
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce(response(200, { id: 3486, stage: 'Lead', tags: ['DSCR', 'Attempted', 'Cold'] }))
      .mockResolvedValueOnce(response(200, {}))
    const out = await fubAdapter(env()).send.setTemperature({ externalId: '3486', temperature: 'hot' })
    expect(out.id).toBe('3486')
    const [getUrl] = globalThis.fetch.mock.calls[0]
    expect(String(getUrl)).toBe('https://api.followupboss.com/v1/people/3486')
    const [url, init] = globalThis.fetch.mock.calls[1]
    const sent = JSON.parse(init.body)
    expect([String(url), init.method]).toEqual(['https://api.followupboss.com/v1/people/3486', 'PUT'])
    expect(sent.tags).toEqual(expect.arrayContaining(['DSCR', 'Attempted', 'Hot']))
    expect(sent.tags).not.toContain('Cold')
    expect(out.tags).toEqual(sent.tags)
  })
})

describe('fubAdapter addTag', () => {
  it('keeps every other tag and adds ours', async () => {
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce(response(200, { id: 3486, tags: ['DSCR', 'Disclosed'] }))
      .mockResolvedValueOnce(response(200, {}))
    await fubAdapter(env()).send.addTag({ externalId: '3486', tag: 'CA Just Closed' })
    const [url, init] = globalThis.fetch.mock.calls[1]
    expect([String(url), init.method, JSON.parse(init.body)]).toEqual(['https://api.followupboss.com/v1/people/3486', 'PUT', { tags: ['DSCR', 'Disclosed', 'CA Just Closed'] }])
  })

  it('writes nothing when the person has it, whatever the casing', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(response(200, { id: 3486, tags: ['ca just closed'] }))
    expect(await fubAdapter(env()).send.addTag({ externalId: '3486', tag: 'CA Just Closed' })).toEqual({ id: '3486', existing: true })
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('fubAdapter createContact', () => {
  const now = new Date().toISOString()
  const old = '2024-01-01T00:00:00Z'

  it('sends a lead event and reassigns a brand-new lead to Chandler', async () => {
    globalThis.fetch = vi.fn()
      .mockResolvedValueOnce(response(200, { id: 6001, created: now, assignedUserId: 3 }))
      .mockResolvedValueOnce(response(200, {}))
    const out = await fubAdapter(env()).send.createContact({ firstName: 'Sam', lastName: 'Lee', phone: '713', email: '' })
    expect(out).toEqual({ id: 6001, existing: false })
    const [url, init] = globalThis.fetch.mock.calls[0]
    expect([String(url), init.method]).toEqual(['https://api.followupboss.com/v1/events', 'POST'])
    expect(JSON.parse(init.body)).toMatchObject({ type: 'Registration', source: 'Atkinson Sales OS', person: { firstName: 'Sam', phones: [{ value: '713' }] } })
    const [url2, init2] = globalThis.fetch.mock.calls[1]
    expect([String(url2), init2.method, JSON.parse(init2.body)]).toEqual(['https://api.followupboss.com/v1/people/6001', 'PUT', { assignedUserId: 12 }])
  })

  it('leaves a lead already assigned to Chandler alone', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(response(200, { id: 6002, created: now, assignedUserId: 12 }))
    expect(await fubAdapter(env()).send.createContact({ firstName: 'Sam', email: 's@example.com' })).toEqual({ id: 6002, existing: false })
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('never takes over someone else\'s existing lead', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(response(200, { id: 77, created: old, assignedUserId: 3, name: 'Sam Lee' }))
    await expect(fubAdapter(env()).send.createContact({ firstName: 'Sam', phone: '713' })).rejects.toThrow('Already in FollowUpBoss as Sam Lee, assigned to another agent')
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it('reports an existing lead of Chandler\'s as existing', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(response(200, { id: 78, created: old, assignedUserId: 12 }))
    expect(await fubAdapter(env()).send.createContact({ firstName: 'Sam', phone: '713' })).toEqual({ id: 78, existing: true })
  })

  it('treats an empty answer as FUB ignoring the lead', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({ ok: true, status: 204, headers: { get: () => null }, text: async () => '' })
    await expect(fubAdapter(env()).send.createContact({ firstName: 'Sam', phone: '713' })).rejects.toThrow(/ignored the lead/)
  })
})

describe('zohoAdapter', () => {
  const token = response(200, { access_token: 'tok' })

  it('fetches one access token for several calls', async () => {
    globalThis.fetch = vi.fn(async (url) =>
      String(url).includes('/oauth/') ? token : response(201, { data: [{ status: 'success', details: { id: 'Z1' } }] }),
    )
    const z = zohoAdapter(env())
    await z.send.createTask({ externalId: 'L5', title: 'T', dueDate: '2026-10-20' })
    await z.send.completeTask({ externalId: 'Z1' })
    expect(globalThis.fetch.mock.calls.filter(([u]) => String(u).includes('/oauth/'))).toHaveLength(1)
  })

  it('builds the note mirror from what it sent when Notes can\'t be read', async () => {
    globalThis.fetch = vi.fn(async (url) => {
      if (String(url).includes('/oauth/')) return token
      return response(400, { code: 'NOT_SUPPORTED' })
    })
    const rec = await zohoAdapter(env()).read.note('N1', { externalId: 'L5', body: 'Sent rates' })
    expect(rec).toMatchObject({ id: 'N1', Note_Content: 'Sent rates', Parent_Id: { id: 'L5' }, $se_module: 'Leads' })
  })

  describe('promotion', () => {
    const zohoFetch = (apiResponse) =>
      vi.fn(async (url) => (String(url).includes('/oauth/') ? token : apiResponse))
    const apiCall = () => globalThis.fetch.mock.calls.find(([u]) => !String(u).includes('/oauth/'))

    it('findLeads POSTs the COQL query and returns only real matches', async () => {
      globalThis.fetch = zohoFetch(response(200, { data: [
        { id: 'L1', Company: 'Acme Cafe', First_Name: 'Jo', Last_Name: 'Re', Phone: '(555) 123-4567', Lead_Status: 'Open' },
        { id: 'L2', Company: 'Other', Phone: '555-000-4567' },
      ] }))
      const out = await zohoAdapter(env()).send.findLeads({ phoneKey: '5551234567', company: 'Acme Cafe' })
      const [url, init] = apiCall()
      expect([String(url), init.method]).toEqual(['https://www.zohoapis.com/crm/v2/coql', 'POST'])
      const q = JSON.parse(init.body).select_query
      expect(q).toContain("Phone like '%4567'")
      expect(q).toContain("Company = 'Acme Cafe'")
      expect(out).toEqual([{ id: 'L1', company: 'Acme Cafe', name: 'Jo Re', phone: '(555) 123-4567', status: 'Open' }])
    })

    it('findLeads returns [] on a 204 with no body', async () => {
      globalThis.fetch = zohoFetch({ ok: true, status: 204, headers: { get: () => null }, text: async () => '', json: async () => { throw new Error('no body') } })
      expect(await zohoAdapter(env()).send.findLeads({ phoneKey: '5551234567', company: 'Acme' })).toEqual([])
    })

    it('findLeads makes no request without a phone or company', async () => {
      globalThis.fetch = zohoFetch(response(200, {}))
      expect(await zohoAdapter(env()).send.findLeads({ phoneKey: null, company: '' })).toEqual([])
      expect(globalThis.fetch).not.toHaveBeenCalled()
    })

    it('createLead POSTs the promoted-lead body and returns the new id', async () => {
      globalThis.fetch = zohoFetch(response(201, { data: [{ status: 'success', details: { id: 'Z99' } }] }))
      const out = await zohoAdapter(env()).send.createLead({ business: 'Acme Cafe', contactName: 'Jo Re', phone: '5551234567' })
      expect(out).toEqual({ id: 'Z99' })
      const [url, init] = apiCall()
      expect([String(url), init.method]).toEqual(['https://www.zohoapis.com/crm/v2/Leads', 'POST'])
      expect(JSON.parse(init.body).data[0]).toMatchObject({ Company: 'Acme Cafe', Last_Name: 'Re', Lead_Status: 'Open', Lead_Source: 'Chandler', MPG_REP: 'Chandler' })
    })

    it('setLeadOpen PUTs only Lead_Status Open to the lead', async () => {
      globalThis.fetch = zohoFetch(response(200, { data: [{ status: 'success', details: { id: 'L7' } }] }))
      expect(await zohoAdapter(env()).send.setLeadOpen({ externalId: 'L7' })).toEqual({ id: 'L7' })
      const [url, init] = apiCall()
      expect([String(url), init.method, JSON.parse(init.body)]).toEqual([
        'https://www.zohoapis.com/crm/v2/Leads/L7', 'PUT', { data: [{ Lead_Status: 'Open' }] },
      ])
    })

    it('setFields PUTs the fields to the lead', async () => {
      globalThis.fetch = zohoFetch(response(200, { data: [{ status: 'success', details: { id: 'L7' } }] }))
      expect(await zohoAdapter(env()).send.setFields({ externalId: 'L7', fields: { Software: ' Toast ', Monthly_Volume_1: 42000 } })).toEqual({ id: 'L7' })
      const [url, init] = apiCall()
      expect([String(url), init.method, JSON.parse(init.body)]).toEqual([
        'https://www.zohoapis.com/crm/v2/Leads/L7', 'PUT', { data: [{ Software: 'Toast', Monthly_Volume_1: 42000 }] },
      ])
    })

    it('setFields rejects a 200 response with a record-level error', async () => {
      globalThis.fetch = zohoFetch(response(200, { data: [{ status: 'error', code: 'INVALID_DATA', message: 'invalid data', details: { api_name: 'Software' } }] }))
      await expect(zohoAdapter(env()).send.setFields({ externalId: 'L7', fields: { Software: 'x' } })).rejects.toThrow(/INVALID_DATA/)
    })

    it('findLeads throws on a 2xx COQL error body', async () => {
      globalThis.fetch = zohoFetch(response(200, { code: 'INVALID_QUERY', message: 'bad', status: 'error' }))
      await expect(zohoAdapter(env()).send.findLeads({ phoneKey: '5551234567', company: 'Acme' })).rejects.toThrow(/Zoho COQL -> INVALID_QUERY: bad/)
    })

    it('findLeads throws on a code/message body without status', async () => {
      globalThis.fetch = zohoFetch(response(200, { code: 'X', message: 'oops' }))
      await expect(zohoAdapter(env()).send.findLeads({ phoneKey: '5551234567', company: 'Acme' })).rejects.toThrow(/Zoho COQL -> X: oops/)
    })

    it('findLeads throws on an HTTP error', async () => {
      globalThis.fetch = zohoFetch(response(400, { code: 'SYNTAX_ERROR' }))
      await expect(zohoAdapter(env()).send.findLeads({ phoneKey: '5551234567', company: 'Acme' })).rejects.toThrow()
    })

    it('reads a lead from Leads/<id>', async () => {
      globalThis.fetch = zohoFetch(response(200, { data: [{ id: 'L1' }] }))
      expect(await zohoAdapter(env()).read.lead('L1')).toEqual({ id: 'L1' })
      expect(String(apiCall()[0])).toMatch(/Leads\/L1$/)
    })
  })
})

describe('summarizeSmartLists', () => {
  it('counts each list and tallies stages and tags without names', async () => {
    const { summarizeSmartLists } = await import('./crm.ts')
    const get = async (path, params) => {
      if (path === '/smartLists') return { smartlists: [{ id: 11, name: '01 - New Leads - Untouched', filters: { stage: 'Lead' } }] }
      if (params.smartListId == null) return { _metadata: { total: 1218 }, people: [] }
      return {
        _metadata: { total: 3 },
        people: [
          { id: 1, name: 'A', stage: 'Lead', tags: ['HOT', 'Stage: Attempted'], assignedUserId: 6 },
          { id: 2, name: 'B', stage: 'Lead', tags: ['HOT'], assignedUserId: 2 },
          { id: 3, name: 'C', stage: 'Nurture', tags: [], assignedUserId: 6 },
        ],
      }
    }
    const out = await summarizeSmartLists(get, '6')
    expect(out.all_people_total).toBe(1218)
    expect(out.lists[0]).toEqual({
      id: 11, name: '01 - New Leads - Untouched', total: 3, sampled: 3, mine_in_sample: 2,
      stages: { Lead: 2, Nurture: 1 }, tags: { HOT: 2, 'Stage: Attempted': 1 },
      definition_keys: ['filters'], definition: { stage: 'Lead' },
    })
    expect(JSON.stringify(out)).not.toContain('"A"')
  })
})
