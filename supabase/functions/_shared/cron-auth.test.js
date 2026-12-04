import { describe, it, expect, vi } from 'vitest'
import { safeEqual, denyUnlessCron } from './cron-auth.ts'

const url = 'https://example.supabase.co/functions/v1/zoho-sync'
const SECRET = 'cron-secret-for-tests-0123456789'
const env = (vars) => (k) => vars[k]
const req = (headers = {}) => new Request(url, { method: 'POST', headers })

// A fake service client: getUser resolves the bearer to a user id, and
// user_roles answers with the role table given.
function fakeDb({ users = {}, roles = {} } = {}) {
  return {
    auth: {
      getUser: vi.fn(async (token) =>
        users[token] ? { data: { user: { id: users[token] } }, error: null } : { data: null, error: new Error('bad jwt') },
      ),
    },
    from: vi.fn(() => {
      let id
      const q = {
        select: () => q,
        eq: (_col, v) => {
          id = v
          return q
        },
        maybeSingle: async () => ({ data: roles[id] ? { role: roles[id] } : null, error: null }),
      }
      return q
    }),
  }
}

describe('safeEqual', () => {
  it('matches equal strings only', () => {
    expect(safeEqual('abc', 'abc')).toBe(true)
    expect(safeEqual('abc', 'abd')).toBe(false)
    expect(safeEqual('abc', 'abcd')).toBe(false)
    expect(safeEqual('', '')).toBe(false)
    expect(safeEqual(null, 'abc')).toBe(false)
  })
})

describe('denyUnlessCron', () => {
  it('lets pg_cron through with the right x-cron-secret', async () => {
    const res = await denyUnlessCron(req({ 'x-cron-secret': SECRET }), { env: env({ CRON_SECRET: SECRET }) })
    expect(res).toBeNull()
  })

  it('refuses a call with no secret, even with the public anon key as bearer', async () => {
    const res = await denyUnlessCron(req({ Authorization: 'Bearer anon.jwt.here' }), { env: env({ CRON_SECRET: SECRET }) })
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ ok: false, error: 'unauthorized' })
  })

  it('accepts the previous secret during a rotation, and only while it is set', async () => {
    const vars = { CRON_SECRET: 'new-secret-0123456789', CRON_SECRET_PREVIOUS: SECRET }
    expect(await denyUnlessCron(req({ 'x-cron-secret': SECRET }), { env: env(vars) })).toBeNull()
    expect(await denyUnlessCron(req({ 'x-cron-secret': 'new-secret-0123456789' }), { env: env(vars) })).toBeNull()
    expect((await denyUnlessCron(req({ 'x-cron-secret': SECRET }), { env: env({ CRON_SECRET: 'new-secret-0123456789' }) })).status).toBe(401)
  })

  it('refuses a wrong secret', async () => {
    const res = await denyUnlessCron(req({ 'x-cron-secret': 'nope' }), { env: env({ CRON_SECRET: SECRET }) })
    expect(res.status).toBe(401)
  })

  it('fails closed when CRON_SECRET is not set, even if the caller sends an empty header', async () => {
    expect((await denyUnlessCron(req({ 'x-cron-secret': '' }), { env: env({}) })).status).toBe(401)
    expect((await denyUnlessCron(req({ 'x-cron-secret': 'undefined' }), { env: env({}) })).status).toBe(401)
  })

  it('ignores a signed-in user unless the function allows the owner', async () => {
    const db = fakeDb({ users: { tok: 'u1' }, roles: { u1: 'owner' } })
    const res = await denyUnlessCron(req({ Authorization: 'Bearer tok' }), { env: env({ CRON_SECRET: SECRET }), db })
    expect(res.status).toBe(401)
    expect(db.auth.getUser).not.toHaveBeenCalled()
  })

  it('lets the owner run it from the browser when allowOwner is set', async () => {
    const db = fakeDb({ users: { tok: 'u1' }, roles: { u1: 'owner' } })
    const res = await denyUnlessCron(req({ Authorization: 'Bearer tok' }), { env: env({ CRON_SECRET: SECRET }), db, allowOwner: true })
    expect(res).toBeNull()
  })

  it('still works for the owner when CRON_SECRET is not set', async () => {
    const db = fakeDb({ users: { tok: 'u1' }, roles: { u1: 'owner' } })
    expect(await denyUnlessCron(req({ Authorization: 'Bearer tok' }), { env: env({}), db, allowOwner: true })).toBeNull()
  })

  it('refuses the assistant, a user with no role, and a bad token', async () => {
    const db = fakeDb({ users: { a: 'u2', n: 'u3' }, roles: { u2: 'assistant' } })
    const opts = { env: env({ CRON_SECRET: SECRET }), db, allowOwner: true }
    expect((await denyUnlessCron(req({ Authorization: 'Bearer a' }), opts)).status).toBe(403)
    expect((await denyUnlessCron(req({ Authorization: 'Bearer n' }), opts)).status).toBe(403)
    expect((await denyUnlessCron(req({ Authorization: 'Bearer bad' }), opts)).status).toBe(401)
    expect((await denyUnlessCron(req(), opts)).status).toBe(401)
  })
})
