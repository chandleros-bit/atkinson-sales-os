// @vitest-environment jsdom
// Settings: quiet limits per stage, both books; saves into priority_rules
// without touching its other keys; Reset puts the defaults back.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const upserts = []
let gate = null
const SAVED0 = { quiet_days: 7, stuck_days: 14, quiet_days_by_stage: { 'Pre-Approved': 8, Open: 3 } }
let saved = SAVED0
vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value: saved }, error: null }) }) }),
      upsert: async (row) => {
        upserts.push(row)
        if (gate) await gate
        return { error: null }
      },
    }),
  },
}))
vi.mock('../lib/usePriorityQueue', () => ({ refreshPriorityQueue: () => Promise.resolve() }))
const { default: QuietLimits } = await import('./QuietLimits')

let host
async function render() {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<QuietLimits />))
  await act(async () => {})
}
const input = (stage) => host.querySelector(`input[data-stage="${stage}"]`)
async function type(el, v) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  await act(async () => {
    set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const click = async (text) => act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === text).click())

beforeEach(() => {
  document.body.innerHTML = ''
  upserts.length = 0
  saved = SAVED0
  gate = null
})

describe('QuietLimits', () => {
  it('shows saved values and defaults for every stage', async () => {
    await render()
    expect(input('Pre-Approved').value).toBe('8')
    expect(input('New Lead').value).toBe('1')
    expect(input('Approved').value).toBe('7')
  })
  it('saves the edited map and keeps the other rules', async () => {
    await render()
    await type(input('Pre-Approved'), '10')
    await click('Save limits')
    const value = upserts[0].value
    expect(value.stuck_days).toBe(14)
    expect(value.quiet_days_by_stage['Pre-Approved']).toBe(10)
    expect(value.quiet_days_by_stage['New Lead']).toBe(1)
  })
  it('a blank box means never quiet', async () => {
    await render()
    await type(input('Disclosed'), '')
    await click('Save limits')
    expect(upserts[0].value.quiet_days_by_stage.Disclosed).toBeNull()
  })
  it('blocks saving a non-numeric box and says so', async () => {
    await render()
    await type(input('Open'), 'abc')
    await click('Save limits')
    expect(upserts.length).toBe(0)
    expect(host.textContent).toContain('Not saved: Open needs a number of days or a blank')
    await type(input('Open'), '4')
    await click('Save limits')
    expect(upserts[0].value.quiet_days_by_stage.Open).toBe(4)
  })
  it('keeps a key saved elsewhere since the card loaded', async () => {
    await render()
    saved = { ...SAVED0, daily_cap: 99 } // another save lands after load (new object, not a mutation)
    await type(input('Pre-Approved'), '10')
    await click('Save limits')
    expect(upserts[0].value.daily_cap).toBe(99)
    expect(upserts[0].value.quiet_days_by_stage['Pre-Approved']).toBe(10)
  })
  it('shows the unit, clears the status on edit and Reset, and disables Save while saving', async () => {
    await render()
    expect(host.textContent).toContain('days')
    expect(input('Open').getAttribute('aria-label')).toBe('Open: days without a touch')
    await type(input('Open'), 'abc')
    await click('Save limits')
    expect(host.textContent).toContain('Not saved')
    await type(input('Open'), '4')
    expect(host.textContent).not.toContain('Not saved')
    await type(input('Open'), 'x')
    await click('Save limits')
    await click('Reset to defaults')
    expect(host.textContent).not.toContain('Not saved')
    let release
    gate = new Promise((r) => (release = r))
    const saveBtn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Save limits')
    await act(async () => saveBtn.click())
    expect(saveBtn.disabled).toBe(true)
    await act(async () => release())
    expect(saveBtn.disabled).toBe(false)
  })
  it('Reset to defaults restores the approved numbers', async () => {
    await render()
    await type(input('Pre-Approved'), '30')
    await click('Reset to defaults')
    expect(input('Pre-Approved').value).toBe('8')
  })
})
