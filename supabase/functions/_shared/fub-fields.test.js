import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { PEOPLE_FIELDS, fetchPeople, fetchPersonById } from './fub.ts'

describe('FUB people fields', () => {
  const realFetch = globalThis.fetch
  const urls = []
  beforeEach(() => {
    urls.length = 0
    globalThis.Deno = { env: { get: (k) => ({ FUB_API_KEY: 'key123' })[k] } }
    globalThis.fetch = vi.fn(async (url) => {
      urls.push(new URL(String(url)))
      return { ok: true, json: async () => ({ people: [] }), text: async () => '' }
    })
  })
  afterEach(() => {
    globalThis.fetch = realFetch
    delete globalThis.Deno
  })

  it('asks FUB for custom fields on people', () => {
    expect(PEOPLE_FIELDS).toBe('allFields')
  })
  it('fetchPeople sends fields=allFields, full and incremental', async () => {
    await fetchPeople(null)
    await fetchPeople('2026-12-01T00:00:00Z')
    expect(urls).toHaveLength(2)
    for (const u of urls) expect(u.searchParams.get('fields')).toBe('allFields')
  })
  it('fetchPersonById sends fields only when asked', async () => {
    await fetchPersonById(5, { fields: PEOPLE_FIELDS })
    await fetchPersonById(5)
    expect(urls[0].pathname).toBe('/v1/people/5')
    expect(urls[0].searchParams.get('fields')).toBe('allFields')
    expect(urls[1].searchParams.has('fields')).toBe(false)
  })
})
