// @vitest-environment jsdom
// Opportunities: today's pick shows its call-prep note, reason chips and the
// estimate label, and its outcome buttons; the name opens the contact card.
import { describe, it, expect, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const opened = []
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date())
const PICK = {
  id: 'p1', pick_date: today, contact_id: 'c1', rank: 1, score: 60, kind: 'review',
  reason_codes: ['RATE_GAP_HIGH', 'EQUITY_100K'], status: 'pending', outcome_note: null,
  ai_note: { headline: 'Rate looks high and equity has grown', why_now: ['Their rate looks well above today.'], known: ['Owned about 4 years'], unknown: ['Current plans'], opener: "Hey Maria, it's Chandler.", channel: 'call - warm', do_not_say: ['Any rate'], fub_task: 'CA: Mortgage review follow-up' },
  contacts: { id: 'c1', name: 'Maria Lopez', raw: { firstName: 'Maria' } },
}
const DATA = {
  opportunity_picks: [PICK],
  opportunity_estimates: [{ contact_id: 'c1', est_rate: 7.125, est_value: 450000, est_balance: 280833, est_equity: 169167, years_owned: 4.2, computed_at: '2026-11-18T11:00:00Z' }],
  past_client_property: [{ contact_id: 'c1', address: '12211 HURST CT', city: 'CYPRESS', source: 'hcad' }],
}

// settings.refi as stored; null = not set yet.
const SETTINGS = { refi: null }
const saved = []

function query(table) {
  const q = {}
  for (const m of ['select', 'eq', 'order', 'range', 'limit', 'gte', 'in', 'not']) q[m] = () => q
  q.maybeSingle = async () => ({ data: table === 'settings' && SETTINGS.refi ? { value: SETTINGS.refi } : null, error: null })
  q.upsert = async (row) => { saved.push(row); return { error: null } }
  q.then = (resolve) => resolve({ data: DATA[table] || [], error: null, count: 0 })
  return q
}

vi.mock('../lib/supabase', () => ({ isDemoMode: false, supabase: { from: (t) => query(t) } }))
vi.mock('../components/PersonSheet', () => ({ openPerson: (id) => opened.push(id) }))

const { default: Opportunities } = await import('./Opportunities')

describe('Opportunities', () => {
  it("shows today's pick with its note, chips, estimate label and outcome buttons", async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    await act(async () => createRoot(host).render(React.createElement(MemoryRouter, null, React.createElement(Opportunities))))
    await act(async () => {})
    await act(async () => {})
    const card = host.querySelector('[data-pick="p1"]')
    expect(card).not.toBeNull()
    expect(card.textContent).toContain('Rate looks high and equity has grown')
    expect(card.textContent).toContain('Rate gap 1+ pt')
    expect(card.textContent).toContain('Estimate · Harris County')
    expect([...card.querySelectorAll('button')].map((b) => b.textContent)).toEqual(
      expect.arrayContaining(['Connected', 'No answer', 'Skip', 'Not a fit']),
    )
    const link = card.querySelector('[data-person-link]')
    expect(link.textContent).toBe('Maria Lopez')
    await act(async () => link.click())
    expect(opened).toEqual(['c1'])
    // No par rate yet: the strip says so and no refi box shows.
    expect(host.querySelector('[data-par-status]').textContent).toContain('No par rate yet')
    expect(card.querySelector('[data-refi]')).toBeNull()
  })

  it('saves a par rate and comp, then shows refi math on the pick', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    await act(async () => createRoot(host).render(React.createElement(MemoryRouter, null, React.createElement(Opportunities))))
    await act(async () => {})
    await act(async () => {})
    const set = (el, v) => {
      const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
      el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
    }
    const strip = host.querySelector('[data-par-strip]')
    await act(async () => set(strip.querySelector('[aria-label="Conventional par rate"]'), '6.25'))
    await act(async () => set(strip.querySelector('[aria-label="Comp"]'), '2'))
    await act(async () => strip.querySelector('button[type="submit"]').click())
    expect(saved.at(-1)).toEqual({ key: 'refi', value: { rules: { comp_pct: 2 }, par: { on: today, rates: { conventional: 6.25 } } } })
    expect(host.querySelector('[data-par-status]').textContent).toContain('Set today')
    const box = host.querySelector('[data-pick="p1"] [data-refi]')
    expect(box).not.toBeNull()
    expect(box.getAttribute('data-refi')).toBe('green')
    expect(box.textContent).toContain('7.125% → 6.25%')
    expect(box.textContent).toContain('Comp at 2%')
    expect(box.textContent).toContain('never quote it')
  })
})
