// @vitest-environment jsdom
// Log activity: pick a kind, see its points, pick who, save to activity_logs.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const inserts = []
vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: { from: (t) => ({ insert: async (row) => { inserts.push({ t, row }); return { error: null } } }) },
}))
vi.mock('../lib/useSearch', () => ({
  useSearch: (q) => ({ loading: false, people: q ? [{ id: 'c1', name: 'Pat Example', business_id: 'bay' }, { id: 'c2', name: 'Pat Merchant', business_id: 'mpg' }] : [] }),
}))
vi.mock('./ui/Modal', () => ({ default: ({ children }) => <div>{children}</div> }))
const toasts = []
vi.mock('./Toaster', () => ({ showToast: (t) => toasts.push(t) }))

const { default: LogActivityDialog } = await import('./LogActivityDialog')

let host
let closed
beforeEach(async () => {
  inserts.length = 0
  toasts.length = 0
  closed = false
  document.body.innerHTML = ''
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<LogActivityDialog onClose={() => { closed = true }} />))
})

const type = async (el, value) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})
const button = (text) => [...host.querySelectorAll('button')].find((b) => b.textContent === text)

describe('LogActivityDialog', () => {
  it('logs a face-to-face meeting with a Bayway person', async () => {
    expect(button('Log it').disabled).toBe(true)
    await act(async () => host.querySelector('[data-kind="face_to_face"]').click())
    expect(host.querySelector('[data-points-preview]').textContent).toBe('+12 pts')

    await act(async () => button('Log it').click())
    expect(host.querySelector('[role="alert"]').textContent).toBe('Pick who it was with')

    await type(host.querySelector('input[aria-label="Who"]'), 'pat')
    expect(host.querySelector('[data-person-pick="c2"]')).toBeNull()
    await act(async () => host.querySelector('[data-person-pick="c1"]').click())
    await act(async () => button('Log it').click())
    expect(inserts).toHaveLength(1)
    expect(inserts[0]).toMatchObject({ t: 'activity_logs', row: { kind: 'face_to_face', contact_id: 'c1', business_id: 'bay' } })
    expect(toasts[0].text).toBe('Logged · +12 pts')
    expect(closed).toBe(true)
  })

  it('logs a workout with no person and shows its points by length', async () => {
    await act(async () => host.querySelector('[data-kind="workout"]').click())
    expect(host.querySelector('input[aria-label="Who"]')).toBeNull()
    const len = [...host.querySelectorAll('select')][1]
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(len, '60')
      len.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(host.querySelector('[data-points-preview]').textContent).toBe('+8 pts')
    await act(async () => button('Log it').click())
    expect(inserts[0].row).toMatchObject({ kind: 'workout', duration_band: 60, workout_type: 'Running', contact_id: null })
  })
})
