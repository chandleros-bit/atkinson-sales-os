// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let SRC
vi.mock('../lib/callBlocksData', () => ({ loadBlockSources: vi.fn(async () => SRC), saveCallBlock: vi.fn(async () => {}) }))
vi.mock('../lib/useLeadRatings', () => ({ useLeadRatings: () => new Map() }))
vi.mock('./Toaster', () => ({ showToast: vi.fn() }))
vi.mock('./QuickActions', () => ({
  Sheet: ({ children }) => <div>{children}</div>,
  Chip: ({ active, onClick, children }) => <button type="button" aria-pressed={active} onClick={onClick}>{children}</button>,
  SubmitButton: ({ onClick, disabled, children }) => <button type="button" data-save disabled={disabled} onClick={onClick}>{children}</button>,
  inputCls: '', quickActionTone: () => ({}),
}))
const { saveCallBlock } = await import('../lib/callBlocksData')
const { default: CallBlockSheet } = await import('./CallBlockSheet')

let host
let root
const day = (n) => { const d = new Date(Date.now() + n * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const render = async (props = {}) => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root.render(<CallBlockSheet dayKey={day(3)} onClose={props.onClose || (() => {})} {...props} />))
}
const btn = (label) => [...host.querySelectorAll('button')].find((b) => b.textContent === label || b.getAttribute('aria-label') === label)
const click = (el) => act(async () => el.click())
const people = () => [...host.querySelectorAll('[data-block-person]')].map((e) => e.getAttribute('data-block-person'))
const type = (el, v) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) })
const only = async (label) => {
  for (const b of host.querySelectorAll('[aria-label="Focus"] button')) if ((b.getAttribute('aria-pressed') === 'true') !== (b.textContent === label)) await click(b)
}

beforeEach(() => {
  vi.clearAllMocks()
  const partners = Array.from({ length: 20 }, (_, n) => ({ contact_id: `p${n}`, name: `Partner ${String(n).padStart(2, '0')}`, phone: '7135550100', partner_stage: 'prospect' }))
  SRC = { people: [{ id: 'x', name: 'Extra Person', phone: '7135550199' }, { id: 'n', name: 'Extra Nophone', phone: null }], dialRows: [], partners, picks: [], occasions: {}, snoozes: [], skips: new Set(), badNumbers: new Set(), waiting: new Set(), busy: new Set() }
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

describe('CallBlockSheet', () => {
  it('previews a full block, and saves exactly the edited list in order', async () => {
    const onClose = vi.fn()
    await render({ onClose })
    await only('Referral partners')
    expect(host.querySelector('[data-mix]').textContent).toBe('15 people · 15 referral partners')
    await click(btn('30 min'))
    expect(people()).toHaveLength(7)
    await click(btn('Remove: Partner 00'))
    await click(btn('Move down: Partner 01'))
    expect(people().slice(0, 2)).toEqual(['p2', 'p1'])
    await type(host.querySelector('[type=search]'), 'extra')
    expect(btn('Extra Nophone')).toBeUndefined()
    await click(btn('Extra Person'))
    expect(people()).toContain('x')
    expect(people()).not.toContain('p0')
    const shown = people()
    await click(host.querySelector('[data-save]'))
    expect(saveCallBlock).toHaveBeenCalledTimes(1)
    const sent = saveCallBlock.mock.calls[0][0]
    expect(sent).toMatchObject({ durationMin: 30, areas: ['referral_partners'], pushGoogle: true })
    expect(sent.list.map((i) => i.contactId)).toEqual(shown)
    expect(onClose).toHaveBeenCalled()
  })

  it('says so when nobody is due, and cannot be saved empty', async () => {
    await render()
    await only('Leads')
    expect(host.textContent).toContain('Nobody in these areas is due')
    expect(host.querySelector('[data-save]').disabled).toBe(true)
  })

  it('keeps the saved list when editing until the length or focus changes', async () => {
    const block = { id: 'b', starts_at: new Date(Date.now() + 86_400_000).toISOString(), duration_min: 60, focus_areas: ['referral_partners'], push_google: false, items: [{ contact_id: 'z', focus_area: null, position: 1, status: 'queued', contact: { name: 'Zed Saved' } }] }
    await render({ block })
    expect(people()).toEqual(['z'])
    await click(btn('30 min'))
    expect(people()).toHaveLength(7)
  })

  it('shows a failed save and stays open', async () => {
    saveCallBlock.mockRejectedValueOnce(new Error('Call blocks need a database update first (migration 0104).'))
    const onClose = vi.fn()
    await render({ onClose })
    await only('Referral partners')
    await click(host.querySelector('[data-save]'))
    expect(host.querySelector('[role=alert]').textContent).toContain('migration 0104')
    expect(onClose).not.toHaveBeenCalled()
  })
})
