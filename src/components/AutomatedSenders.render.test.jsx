// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const upserts = []
let failNext = false
let loadFails = false
let gate = null
vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => (loadFails ? { data: null, error: { message: 'offline' } } : { data: { value: { addresses: ['@titleco.com'] } }, error: null }) }) }),
      upsert: async (row) => {
        upserts.push(row)
        if (gate) await gate
        const fail = failNext
        failNext = false
        return { error: fail ? { message: 'denied' } : null }
      },
    }),
  },
}))
const { default: AutomatedSenders } = await import('./AutomatedSenders')

let host
const mount = async () => {
  document.body.innerHTML = ''
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<AutomatedSenders />))
  await act(async () => {})
}
beforeEach(async () => {
  loadFails = false
  document.body.innerHTML = ''
  upserts.length = 0
  failNext = false
  gate = null
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<AutomatedSenders />))
  await act(async () => {})
})
const set = async (el, v) => {
  const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  await act(async () => {
    s.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const click = (t) => act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === t).click())

describe('AutomatedSenders', () => {
  it('lists the saved addresses and adds one', async () => {
    expect(host.textContent).toContain('@titleco.com')
    await set(host.querySelector('input[aria-label="Address or @domain"]'), 'Desk@UWM.com')
    await click('Add address')
    expect(upserts[0]).toEqual({ key: 'automated_senders', value: { addresses: ['@titleco.com', 'desk@uwm.com'] } })
  })
  it('does not save over a list that failed to load', async () => {
    loadFails = true
    await mount()
    expect(host.textContent).toContain('Could not load the saved list')
    await set(host.querySelector('input[aria-label="Address or @domain"]'), 'desk@uwm.com')
    await click('Add address')
    expect(upserts).toHaveLength(0)
  })
  it('removes one', async () => {
    await act(async () => host.querySelector('[aria-label="Remove @titleco.com"]').click())
    expect(upserts[0].value.addresses).toEqual([])
  })
  it('a failed save keeps the list and says so', async () => {
    failNext = true
    await set(host.querySelector('input[aria-label="Address or @domain"]'), 'desk@uwm.com')
    await click('Add address')
    expect(host.textContent).toContain('Not saved: denied')
    expect(host.textContent).not.toContain('desk@uwm.com')
  })
  it('refuses something that is not an address or @domain', async () => {
    await set(host.querySelector('input[aria-label="Address or @domain"]'), 'lender')
    await click('Add address')
    expect(upserts).toHaveLength(0)
    expect(host.textContent).toContain('Use a full address or @domain')
  })
  it('says a repeated address is already listed, keeps the draft, and saves nothing', async () => {
    await set(host.querySelector('input[aria-label="Address or @domain"]'), 'Desk@UWM.com')
    await click('Add address')
    expect(upserts).toHaveLength(1)
    await set(host.querySelector('input[aria-label="Address or @domain"]'), '@TitleCo.com')
    await click('Add address')
    expect(upserts).toHaveLength(1)
    expect(host.textContent).toContain('Already listed')
    expect(host.querySelector('input[aria-label="Address or @domain"]').value).toBe('@TitleCo.com')
  })
  it('accepts an @domain and rejects odd local parts and double dots', async () => {
    await set(host.querySelector('input[aria-label="Address or @domain"]'), '@lender.example.com')
    await click('Add address')
    expect(upserts[0].value.addresses).toContain('@lender.example.com')
    for (const bad of ['a<b@x.com', 'a,b@x.com', 'a@x..com', '@x..com']) {
      await set(host.querySelector('input[aria-label="Address or @domain"]'), bad)
      await click('Add address')
    }
    expect(upserts).toHaveLength(1)
    expect(host.textContent).toContain('Use a full address or @domain')
  })
  it('keeps the draft when a save fails, and locks the buttons while one is pending', async () => {
    failNext = true
    await set(host.querySelector('input[aria-label="Address or @domain"]'), 'desk@uwm.com')
    await click('Add address')
    expect(host.querySelector('input[aria-label="Address or @domain"]').value).toBe('desk@uwm.com')
    let release
    gate = new Promise((r) => (release = r))
    await click('Add address')
    expect([...host.querySelectorAll('button')].every((b) => b.disabled)).toBe(true)
    await click('Add address')
    expect(upserts).toHaveLength(2)
    await act(async () => release())
    expect(host.textContent).toContain('desk@uwm.com')
    expect([...host.querySelectorAll('button')].some((b) => b.disabled)).toBe(false)
  })
})
