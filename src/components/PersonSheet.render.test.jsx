// @vitest-environment jsdom
// The contact card from a name anywhere: PersonLink opens it through the
// host, it shows the lead form's first note and every note (newest first,
// author and time), and it asks crm-action (read-only) for the CRM's notes.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const invoke = vi.fn()
const DATA = { company: null, biz: 'bay', notes: [], firstNote: null, activity: [], board: null, signal: null, signals: [], touch: null, touchError: null, priority: null, tasks: [], onBoard: false, docs: [] }

function query(table) {
  const q = {}
  let typed = false
  for (const m of ['select', 'eq', 'order', 'range', 'gte', 'or', 'limit', 'is']) q[m] = () => q
  q.in = (col) => {
    if (col === 'type') typed = true
    return q
  }
  q.maybeSingle = async () => {
    if (table === 'v_people') {
      return { data: { id: 'c1', business_id: DATA.biz, name: 'Cj Blackman', company: DATA.company, phone: '8325550100', email: null, stage: 'Application Received', on_board: DATA.onBoard, crm_profile_url: '#' }, error: null }
    }
    if (table === 'contacts') {
      return {
        data: { first_note: DATA.firstNote, owner: 'Chandler Atkinson', tags: ['DSCR'], external_id: '2972', addresses: [{ street: '3042 Oak Forest Dr', city: 'Houston', state: 'TX', code: '77018' }] },
        error: null,
      }
    }
    if (table === 'borrower_doc_tracking') return { data: DATA.docs.length ? { id: 7, notes: null } : null, error: null }
    if (table === 'settings') return { data: { value: { bay: true, mpg: true } }, error: null }
    if (table === 'v_active_pipeline') return { data: DATA.board, error: null }
    if (table === 'v_lead_signals') return { data: DATA.signal, error: null }
    if (table === 'v_contact_touches') return { data: DATA.touchError ? null : DATA.touch, error: DATA.touchError }
    if (table === 'v_priority_leads') return { data: DATA.priority, error: null }
    return { data: null, error: null }
  }
  q.then = (resolve) =>
    resolve({ data: table === 'activities' ? (typed ? DATA.activity : DATA.notes) : table === 'v_tasks' ? DATA.tasks : table === 'v_lead_signals' ? DATA.signals : table === 'borrower_docs' ? DATA.docs : [], error: null })
  return q
}

vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: { from: (t) => query(t), rpc: async () => ({ data: [], error: null }), functions: { invoke: (...a) => invoke(...a) } },
}))

const visitProps = []
vi.mock('./LogVisitDialog', () => ({
  default: (props) => {
    visitProps.push(props)
    return React.createElement('div', { 'data-visit-dialog': true })
  },
}))

const { PersonSheetHost } = await import('./PersonSheet')
const { default: PersonLink } = await import('./PersonLink')

beforeEach(() => {
  document.body.innerHTML = ''
  invoke.mockReset()
  invoke.mockResolvedValue({ data: { status: 'ok', notes: 2 }, error: null })
  DATA.biz = 'bay'
  DATA.company = null
  visitProps.length = 0
  DATA.onBoard = false
  DATA.board = null
  DATA.signal = null
  DATA.signals = []
  DATA.touch = null
  DATA.touchError = null
  DATA.priority = null
  DATA.tasks = []
  DATA.activity = []
  DATA.docs = []
  DATA.firstNote = 'Credit: 660-699 / loan type: DSCR Purchase / state: North Carolina / loan amount: $200K - $500K'
  DATA.notes = [
    { id: 'n1', occurred_at: '2026-10-20T15:00:00Z', notes: 'x', raw: { body: 'Asked for <b>bank statements</b>', isHtml: true, createdBy: 'Chandler Atkinson' } },
    { id: 'n2', occurred_at: '2026-10-22T15:00:00Z', notes: 'Sent terms, waiting on reply', raw: { body: 'Sent terms, waiting on reply', createdBy: 'Chandler Atkinson' } },
    { id: 'n0', occurred_at: '2026-10-01T15:00:00Z', notes: DATA.firstNote, raw: { body: DATA.firstNote, createdBy: 'LendingFlow' } },
  ]
})

async function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => {
    createRoot(host).render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(PersonLink, { id: 'c1', url: '#' }, 'Cj Blackman'),
        React.createElement(PersonSheetHost),
      ),
    )
  })
  return host
}

describe('contact card', () => {
  it('opens from a name with the lead form note and every note, newest first', async () => {
    const host = await mount()
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    await act(async () => host.querySelector('[data-person-link]').click())
    await act(async () => {})
    await act(async () => {})
    const dialog = document.querySelector('[role="dialog"][aria-label="Cj Blackman"]')
    expect(dialog).not.toBe(null)
    expect(dialog.textContent).toContain('(832) 555-0100')
    expect(dialog.querySelector('[data-first-note]').textContent).toContain('Loan type DSCR Purchase')
    const notes = [...dialog.querySelectorAll('[data-note]')].map((n) => n.textContent)
    expect(notes).toHaveLength(2) // the lead form note is pinned, not repeated
    expect(notes[0]).toContain('Sent terms, waiting on reply')
    expect(notes[0]).toContain('Chandler Atkinson')
    expect(notes[1]).toContain('Asked for bank statements')
    expect(dialog.textContent).toContain('Open in FollowUpBoss')
  })

  it('reads the full note list from the CRM when it opens (read-only)', async () => {
    const host = await mount()
    await act(async () => host.querySelector('[data-person-link]').click())
    await act(async () => {})
    expect(invoke).toHaveBeenCalledWith('crm-action', { body: expect.objectContaining({ action: 'contact_notes', contact_id: 'c1' }) })
  })

  it("says so when the CRM can't be read and keeps the dashboard's notes", async () => {
    invoke.mockResolvedValue({ data: { status: 'error', error: 'NOT_SUPPORTED' }, error: null })
    const host = await mount()
    await act(async () => host.querySelector('[data-person-link]').click())
    await act(async () => {})
    await act(async () => {})
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog.textContent).toContain("Couldn't read every note from FollowUpBoss (NOT_SUPPORTED)")
    expect(dialog.querySelectorAll('[data-note]')).toHaveLength(2)
  })
})

describe('contact card: Log visit', () => {
  async function open(biz) {
    DATA.biz = biz
    const host = await mount()
    await act(async () => host.querySelector('[data-person-link]').click())
    await act(async () => {})
    await act(async () => {})
    return document.querySelector('[role="dialog"]')
  }
  const visitBtn = (d) => [...d.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Log visit')

  it('shows Log visit for an MPG person', async () => {
    const dialog = await open('mpg')
    expect(visitBtn(dialog)).toBeTruthy()
  })

  it('passes the person as the preset (no company: name is the person)', async () => {
    const dialog = await open('mpg')
    await act(async () => visitBtn(dialog).click())
    expect(document.querySelector('[data-visit-dialog]')).not.toBe(null)
    expect(visitProps.at(-1).preset).toMatchObject({ type: 'contact', id: 'c1', name: 'Cj Blackman', contactName: null, phone: '8325550100', email: null })
  })

  it('passes the company as the name and the person as the contact', async () => {
    DATA.company = 'Acme Plumbing'
    const dialog = await open('mpg')
    await act(async () => visitBtn(dialog).click())
    expect(visitProps.at(-1).preset).toMatchObject({ name: 'Acme Plumbing', contactName: 'Cj Blackman' })
  })

  it('does not show Log visit for a Bayway person', async () => {
    const dialog = await open('bay')
    expect(visitBtn(dialog)).toBeFalsy()
  })
})

describe('contact card tabs', () => {
  async function open() {
    const host = await mount()
    await act(async () => host.querySelector('[data-person-link]').click())
    await act(async () => {})
    await act(async () => {})
    return document.querySelector('[role="dialog"]')
  }
  const tab = (dialog, label) => [...dialog.querySelectorAll('[role="tab"]')].find((b) => b.textContent.startsWith(label))
  const pick = (dialog, label) => act(async () => tab(dialog, label).click())

  beforeEach(() => {
    DATA.onBoard = true
    DATA.board = {
      id: 'c1', stage: 'Application Received', stage_since: null, open_task_count: 1, oldest_open_due_at: '2026-01-02T15:00:00Z',
      docs_tracked: true, docs_outstanding: ['W2', 'Bank statements'], docs_oldest_requested_at: '2026-01-01T15:00:00Z', doc_notes: null,
    }
    DATA.signal = { lead_source: 'LendingFlow', crm_created_at: '2026-10-01T15:00:00Z', last_outbound_call_at: null }
    DATA.priority = { score: 88.2, tier: 'hot', ai_note: null }
    DATA.tasks = [{ id: 't1', title: 'Call about W2', due_at: '2026-01-02T15:00:00Z' }]
    DATA.docs = [
      { id: 1, doc_type: 'W2', status: 'needed', first_requested_at: '2026-01-01T15:00:00Z', received_at: null, received_by_name: null },
      { id: 2, doc_type: 'Bank statements', status: 'needed', first_requested_at: '2026-01-02T15:00:00Z', received_at: null, received_by_name: null },
    ]
    DATA.activity = [{ id: 'a1', type: 'call', occurred_at: '2026-10-22T16:00:00Z', notes: 'Left VM', direction: 'outbound' }]
  })

  it('opens on Notes, with the stage step, health pills and priority score above the tabs', async () => {
    const dialog = await open()
    expect([...dialog.querySelectorAll('[role="tab"]')].map((t) => t.textContent)).toEqual(['Notes2', 'Activity', 'Tasks1', 'Loan', 'Details'])
    expect(tab(dialog, 'Notes').getAttribute('aria-selected')).toBe('true')
    expect(dialog.querySelector('[data-stage-step]').getAttribute('data-stage-step')).toBe('5')
    expect(dialog.querySelector('[data-health="overdue"]')).not.toBe(null)
    expect(dialog.querySelector('[data-priority]').textContent).toBe('Priority score 88 · Engagement: high')
  })

  it('measures quiet from the real touches (v_contact_touches), not just the stage date', async () => {
    const day = 86400000
    const ago = (n) => new Date(Date.now() - n * day).toISOString()
    DATA.board = { ...DATA.board, stage: 'Contacted/Working', stage_since: ago(9), open_task_count: 1, oldest_open_due_at: ago(-3) }
    // Not in v_lead_signals (a snoozed lead, say): the touch row still counts.
    DATA.signals = []
    DATA.touch = { id: 'c1', business_id: 'bay', last_outbound_at: ago(1), last_inbound_at: null, crm_last_activity_at: null }
    let dialog = await open()
    expect(dialog.querySelector('[data-health]')).not.toBe(null)
    expect(dialog.querySelector('[data-health="quiet"]')).toBe(null)
    document.body.innerHTML = ''
    DATA.touch = { ...DATA.touch, last_outbound_at: ago(9) }
    dialog = await open()
    expect(dialog.querySelector('[data-health="quiet"]').textContent).toBe('Quiet 9d / limit 5')
  })

  it("doesn't call a lead quiet when its touches couldn't be read", async () => {
    const day = 86400000
    const ago = (n) => new Date(Date.now() - n * day).toISOString()
    DATA.board = { ...DATA.board, stage: 'Contacted/Working', stage_since: ago(9), open_task_count: 1, oldest_open_due_at: ago(-3) }
    DATA.touchError = { message: 'relation "public.v_contact_touches" does not exist' }
    const dialog = await open()
    expect(dialog.querySelector('[data-health]')).not.toBe(null)
    expect(dialog.querySelector('[data-health="quiet"]')).toBe(null)
  })

  it('Activity lists calls, texts, emails and appointments', async () => {
    const dialog = await open()
    await pick(dialog, 'Activity')
    const rows = dialog.querySelectorAll('[data-card-activity]')
    expect(rows).toHaveLength(1)
    expect(rows[0].textContent).toContain('Left VM')
    expect(rows[0].textContent).toContain('outbound')
  })

  it('Loan shows the lead form scenario and the docs checklist', async () => {
    const dialog = await open()
    await pick(dialog, 'Loan')
    expect([...dialog.querySelectorAll('[data-loan-fact]')].map((d) => d.textContent)).toEqual(['660-699', 'DSCR Purchase', 'North Carolina', '$200K - $500K'])
    await act(async () => {})
    expect([...dialog.querySelectorAll('[data-doc]')].map((d) => d.getAttribute('data-doc'))).toEqual(['W2', 'Bank statements'])
    const look = dialog.querySelector('a[data-lookup-property]')
    expect(look.getAttribute('href')).toBe('/reference?tab=links&address=3042%20Oak%20Forest%20Dr%2C%20Houston%2C%20TX%2077018')
  })

  it('Tasks lists open tasks with complete and push, plus Add a follow-up', async () => {
    const dialog = await open()
    await pick(dialog, 'Tasks')
    const rows = dialog.querySelectorAll('[data-peek-task]')
    expect(rows).toHaveLength(1)
    expect(rows[0].textContent).toContain('Call about W2')
    expect(rows[0].querySelector('[aria-label="Complete task"]')).not.toBe(null)
    expect(rows[0].querySelector('[aria-label="Push task"]')).not.toBe(null)
    const panel = dialog.querySelector('[aria-label="Tasks"]')
    expect(panel.querySelector('[aria-label="Schedule follow-up"]')).not.toBe(null)
    expect(panel.textContent).toContain('Add a follow-up')
  })

  it('Details shows source, owner and tags', async () => {
    const dialog = await open()
    await pick(dialog, 'Details')
    expect(dialog.querySelector('[data-detail="Lead source"]').textContent).toBe('LendingFlow')
    expect(dialog.querySelector('[data-detail="Owner"]').textContent).toBe('Chandler Atkinson')
    expect(dialog.querySelector('[data-detail="Tags"]').textContent).toBe('DSCR')
    expect(dialog.querySelector('[aria-label="Details"]').textContent).not.toContain('Call about W2')
  })
})
