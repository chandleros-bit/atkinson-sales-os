// @vitest-environment jsdom
// Partners: syncs on load, lists partners furthest stage first with stage
// counts, filters by stage, and saves a stage change to partner_profiles.
import { describe, it, expect, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const calls = { rpc: [], update: [], upsert: [] }
const ROWS = [
  { id: 'a', contact_id: 'c1', fub_id: '11', name: 'Laura Hughes', brokerage: 'Compass', partner_type: 'realtor', partner_stage: 'dream_20', source: 'fub', last_touch_at: new Date().toISOString(), next_touch_due: null, loans_sent: 2, loans_funded: 1 },
  { id: 'b', contact_id: null, fub_id: null, name: 'Sam Lee', brokerage: 'KW', partner_type: 'realtor', partner_stage: 'prospect', source: 'arive', last_touch_at: null, next_touch_due: null, loans_sent: 1, loans_funded: 0 },
]
const LOANS = [
  { id: 'L1', business_id: 'bay', borrower_name: 'Pat Example', contact_id: null, stage: 'Disclosed', stage_group: 'processing', application_on: '2026-12-01', amount: 250000, scenario_auto: false, scenario_override: null, buyer_agent_name: 'Sam Lee', buyer_agent_email: null, buyer_agent_phone: null, seller_agent_name: null, seller_agent_email: null, seller_agent_phone: null },
]
const DATA = { v_partners: ROWS, loans: LOANS, loan_parties: [], loan_milestones: [], tasks: [] }
const updateError = { value: null }

function query(table) {
  const q = {}
  let updating = false
  for (const m of ['select', 'eq', 'order', 'limit', 'gte', 'in', 'not', 'range']) q[m] = () => q
  q.maybeSingle = async () => ({ data: null, error: null })
  q.update = (patch) => {
    updating = true
    calls.update.push({ table, patch })
    return q
  }
  q.upsert = (row, opts) => {
    calls.upsert.push({ table, row, opts })
    return q
  }
  q.then = (resolve) => resolve(updating && updateError.value ? { data: null, error: updateError.value } : { data: DATA[table] ?? null, error: null })
  return q
}

vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: { from: (t) => query(t), rpc: async (name) => { calls.rpc.push(name); return { data: 0, error: null } } },
}))
const toasts = []
vi.mock('../components/Toaster', () => ({ showToast: (t) => toasts.push(t) }))
vi.mock('../components/PersonSheet', () => ({ openPerson: () => {} }))

const { default: Partners } = await import('./Partners')

describe('Partners', () => {
  it('lists partners, filters by stage and saves a stage change', async () => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    await act(async () => createRoot(host).render(React.createElement(MemoryRouter, null, React.createElement(Partners))))
    await act(async () => {})
    await act(async () => {})
    expect(calls.rpc).toEqual(['sync_partner_profiles'])

    const names = () => [...host.querySelectorAll('tr[data-partner]')].map((r) => r.querySelector('td').textContent)
    expect(names()[0]).toContain('Laura Hughes')
    expect(names()[1]).toContain('Sam Lee')
    expect(host.querySelector('tr[data-partner="a"]').textContent).toContain('2 · 1 funded')
    expect(host.querySelector('tr[data-partner="b"] [data-touch]').textContent).toBe('Never')
    expect(host.querySelector('[data-stage-filter="dream_20"]').textContent).toContain('1')

    await act(async () => host.querySelector('[data-stage-filter="prospect"]').click())
    expect(names()).toHaveLength(1)
    expect(names()[0]).toContain('Sam Lee')

    const select = host.querySelector('tr[data-partner="b"] select[aria-label="Stage"]')
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set
      setter.call(select, 'invited')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {})
    expect(calls.update).toHaveLength(1)
    expect(calls.update[0].table).toBe('partner_profiles')
    expect(calls.update[0].patch.partner_stage).toBe('invited')
    expect(calls.update[0].patch.stage_since).toBeTruthy()
  })

  it('reviews new agents from loans and saves who sent a loan', async () => {
    calls.update.length = 0
    calls.upsert.length = 0
    const host = document.createElement('div')
    document.body.appendChild(host)
    await act(async () => createRoot(host).render(React.createElement(MemoryRouter, null, React.createElement(Partners))))
    await act(async () => {})
    await act(async () => {})

    const tab = (k) => host.querySelector(`[data-view="${k}"]`)
    expect(tab('new').textContent).toContain('(1)')
    expect(tab('who').textContent).toContain('(1)')

    await act(async () => tab('new').click())
    const row = host.querySelector('tr[data-new-agent="b"]')
    expect(row.textContent).toContain('Sam Lee')
    expect(row.textContent).toContain('1 · $250K')
    await act(async () => row.querySelector('[data-keep]').click())
    await act(async () => {})
    expect(calls.update.at(-1)).toMatchObject({ table: 'partner_profiles', patch: { hidden: false } })
    expect(calls.update.at(-1).patch.reviewed_at).toBeTruthy()
    expect(tab('new').textContent).toContain('(0)')

    await act(async () => tab('who').click())
    const input = host.querySelector('tr[data-who-loan="L1"] input')
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      setter.call(input, 'laura')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => host.querySelector('[data-pick="a"]').click())
    await act(async () => {})
    expect(calls.upsert).toHaveLength(1)
    expect(calls.upsert[0]).toMatchObject({ table: 'loan_parties', row: { loan_id: 'L1', role: 'referral_partner', partner_id: 'a', name: 'Laura Hughes' }, opts: { onConflict: 'loan_id,role' } })
    expect(tab('who').textContent).toContain('(0)')
    expect(host.textContent).toContain('Every loan has a source.')
  })

  it('shows starred, needs-attention and rising partners, and saves a star', async () => {
    calls.update.length = 0
    const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
    DATA.loans = [{ ...LOANS[0], application_on: day(5) }]
    DATA.tasks = [{ id: 't1', contact_id: 'c1', due_at: `${day(4)}T00:00:00Z`, is_completed: false }]
    const host = document.createElement('div')
    document.body.appendChild(host)
    await act(async () => createRoot(host).render(React.createElement(MemoryRouter, null, React.createElement(Partners))))
    await act(async () => {})
    await act(async () => {})

    const chip = (k) => host.querySelector(`[data-partner-view="${k}"]`)
    const ids = () => [...host.querySelectorAll('tr[data-partner]')].map((r) => r.dataset.partner)
    expect(['starred', 'attention', 'rising'].map((k) => chip(k).textContent)).toEqual(['Starred 0', 'Needs attention 1', 'Rising 1'])

    await act(async () => chip('attention').click())
    expect(ids()).toEqual(['a'])
    expect(host.querySelector('[data-attention]').textContent).toBe('Task overdue')
    await act(async () => chip('rising').click())
    expect(ids()).toEqual(['b'])
    expect(host.querySelector('tr[data-partner="b"] [data-leads]').textContent).toBe('1')
    await act(async () => chip('starred').click())
    expect(host.textContent).toContain('No starred partners yet.')
    await act(async () => chip('starred').click())
    expect(ids()).toEqual(['a', 'b'])

    const star = () => host.querySelector('tr[data-partner="b"] [data-star]')
    updateError.value = { code: 'PGRST204', message: "Could not find the 'is_starred' column" }
    await act(async () => star().click())
    await act(async () => {})
    expect(toasts.at(-1).text).toContain('0102')
    expect(star().getAttribute('aria-pressed')).toBe('false')

    updateError.value = null
    await act(async () => star().click())
    await act(async () => {})
    expect(calls.update.at(-1)).toMatchObject({ table: 'partner_profiles', patch: { is_starred: true } })
    expect(star().getAttribute('aria-pressed')).toBe('true')
    expect(chip('starred').textContent).toBe('Starred 1')
  })
})
