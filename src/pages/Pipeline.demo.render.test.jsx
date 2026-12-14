// @vitest-environment jsdom
// Demo mode (no Supabase): the board follows the live board's rules where
// they apply without data: Bayway's group headers, Nurture off the board.
import { describe, it, expect, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

function query() {
  const q = {}
  for (const m of ['select', 'order', 'range', 'lte', 'limit', 'gte', 'or', 'in', 'eq']) q[m] = () => q
  q.maybeSingle = async () => ({ data: null, error: null })
  q.then = (resolve) => resolve({ data: [], error: null })
  return q
}

vi.mock('../lib/supabase', () => ({
  isDemoMode: true,
  supabase: { from: () => query(), functions: { invoke: vi.fn() } },
}))

vi.mock('../lib/demoData', async (orig) => {
  const real = await orig()
  return {
    ...real,
    demoBayPipeline: () => [
      ...real.demoBayPipeline(),
      { id: 'dn', business_id: 'bay', stage: 'Nurture / Credit Repair', name: 'Park Me', phone: '(713) 555-0100', email: null, last_touch_at: null, crm_profile_url: '#' },
    ],
  }
})

const { default: Pipeline } = await import('./Pipeline')

async function mount(biz) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => {
    createRoot(host).render(React.createElement(MemoryRouter, null, React.createElement(Pipeline, { biz })))
  })
  await act(async () => {})
}

describe('Pipeline demo mode', () => {
  it('shows the Lead / In process group headers on the Bayway board, with no Nurture column', async () => {
    await mount('bay')
    const heads = [...document.querySelectorAll('[data-board-group]')].map((e) => e.getAttribute('data-board-group'))
    expect(heads).toEqual(['lead', 'process'])
    expect(document.querySelector('[data-stage="Nurture / Credit Repair"]')).toBeNull()
    expect(document.body.textContent).not.toContain('Park Me')
    expect(document.body.textContent).not.toContain('Nurture')
  })
})
