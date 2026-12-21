// @vitest-environment jsdom
// Parking a lead: Credit Repair asks for a check-on date (60 days by default),
// Waiting asks for a date and why.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const writes = []
vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (t) => ({
      upsert: async (row) => { writes.push({ t, row }); return { error: null } },
      insert: async (row) => { writes.push({ t, row }); return { error: null } },
    }),
  },
}))
vi.mock('../lib/usePriorityQueue', () => ({ refreshPriorityQueue: async () => {} }))
vi.mock('./ui/Modal', () => ({ default: ({ children }) => <div role="dialog">{children}</div> }))
const toasts = []
vi.mock('./Toaster', () => ({ showToast: (t) => toasts.push(t) }))

const { default: ParkSheet } = await import('./ParkSheet')
const { checkOnIn } = await import('../lib/leadDetails')

let host
let closed
async function render(mode) {
  closed = false
  document.body.innerHTML = ''
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<ParkSheet row={{ id: 'c1', name: 'Pat Example' }} mode={mode} onClose={() => { closed = true }} />))
}
const button = (text) => [...host.querySelectorAll('button')].find((b) => b.textContent === text)
const type = async (el, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})

beforeEach(() => {
  writes.length = 0
  toasts.length = 0
})

describe('ParkSheet', () => {
  it('Credit Repair saves a check-on date 60 days out with the note', async () => {
    await render('credit_repair')
    expect(host.querySelector('input[aria-label="Check-on date"]').value).toBe(checkOnIn(60))
    await type(host.querySelector('input[aria-label="Note"]'), 'paying down cards')
    await act(async () => button('Set check-on').click())
    expect(writes).toEqual([{ t: 'lead_details', row: expect.objectContaining({ contact_id: 'c1', credit_repair_check_on: checkOnIn(60), credit_repair_note: 'paying down cards' }) }])
    expect(toasts[0].text).toMatch(/^Check on Pat /)
    expect(closed).toBe(true)
  })
  it('the 90-day button moves the date; Skip saves nothing', async () => {
    await render('credit_repair')
    await act(async () => button('90 days').click())
    expect(host.querySelector('input[aria-label="Check-on date"]').value).toBe(checkOnIn(90))
    await act(async () => button('Skip').click())
    expect(writes).toEqual([])
    expect(closed).toBe(true)
  })
  it('Waiting needs a reason, then saves a snooze', async () => {
    await render('waiting')
    await act(async () => button('Save').click())
    expect(host.querySelector('[role="alert"]').textContent).toBe('Say why they are waiting')
    await type(host.querySelector('input[aria-label="Reason"]'), 'lease ends in March')
    await act(async () => button('Save').click())
    expect(writes).toEqual([{ t: 'lead_snoozes', row: { contact_id: 'c1', until_date: checkOnIn(14), reason: 'lease ends in March' } }])
  })
})
