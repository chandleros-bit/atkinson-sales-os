// @vitest-environment jsdom
// Drag between stages on the Bayway board: a drop writes the column's FUB tag
// through crm-action set_stage, the shared Application/Estimate Sent column
// asks which tag, a failed move snaps back, and MPG stays read-only.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const invoke = vi.fn()
const DATA = { rows: [], ratings: [], touches: [], touchesError: null, loans: [] }

function query(table) {
  const q = {}
  let key = null
  for (const m of ['select', 'order', 'range', 'lte', 'limit', 'gte', 'or', 'in']) q[m] = () => q
  q.eq = (col, v) => {
    if (col === 'key') key = v
    return q
  }
  // The write-back flag rows have data; the forecast and Arive settings rows
  // come back empty.
  q.maybeSingle = async () => ({
    data: table === 'settings' && key !== 'forecast' && key !== 'arive' ? { value: { bay: true, mpg: !!DATA.mpgWritable } } : null,
    error: null,
  })
  // The touch columns (v_contact_touches) and the Arive loans have their own
  // fixtures; every other v_* view returns the board rows.
  q.then = (resolve) =>
    resolve(
      table === 'v_contact_touches' && DATA.touchesError
        ? { data: null, error: DATA.touchesError }
        : {
            data:
              table === 'lead_ratings' ? DATA.ratings
              : table === 'v_contact_touches' ? DATA.touches || []
              : table === 'loans' ? DATA.loans || []
              : table.startsWith('v_') && table !== 'v_tasks' ? DATA.rows
              : [],
            error: null,
          },
    )
  return q
}

vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: { from: (t) => query(t), functions: { invoke: (...a) => invoke(...a) } },
}))

const { default: Pipeline } = await import('./Pipeline')
const { default: Toaster } = await import('../components/Toaster')
const { resetWritebackFlags } = await import('../lib/writeback')
const { __resetRatingsForTest } = await import('../lib/useLeadRatings')
const { __resetForecastForTest } = await import('../lib/useForecastInputs')

const card = (id, name, stage) => ({ id, business_id: 'bay', name, phone: '1', email: null, last_touch_at: null, stage, crm_profile_url: '#' })

async function mount(biz = 'bay') {
  const host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => {
    createRoot(host).render(
      React.createElement(MemoryRouter, null, React.createElement(Pipeline, { biz }), React.createElement(Toaster)),
    )
  })
  await act(async () => {})
  return host
}

const fire = async (el, type) =>
  act(async () => {
    el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }))
  })
const column = (stage) => document.querySelector(`[data-stage="${stage}"]`)
const cardEl = (id) => document.querySelector(`[data-card-id="${id}"]`)
const nurtureButton = () => [...document.querySelectorAll('button')].find((b) => /^(Nurture \(|Back to the board)/.test(b.textContent))
const cardsIn = (stage) => [...column(stage).querySelectorAll('[data-card-id]')].map((e) => e.getAttribute('data-card-id'))

async function dragTo(id, stage) {
  await fire(cardEl(id), 'dragstart')
  await fire(column(stage), 'dragover')
  await fire(column(stage), 'drop')
}

beforeEach(() => {
  document.body.innerHTML = ''
  invoke.mockReset()
  resetWritebackFlags()
  __resetRatingsForTest()
  __resetForecastForTest()
  DATA.ratings = []
  DATA.touches = []
  DATA.touchesError = null
  DATA.loans = []
  DATA.mpgWritable = false
  // The board tests below open on the Board view; the views block resets this.
  localStorage.setItem('pipeline-view', 'board')
  DATA.rows = [card('a', 'Ana Lead', 'New Lead'), card('b', 'Ben Working', 'Contacted/Working')]
})

describe('Pipeline views', () => {
  const rowIds = () => [...document.querySelectorAll('[data-row-id]')].map((e) => e.getAttribute('data-row-id'))
  const viewButton = (label) => [...document.querySelectorAll('[aria-label="View"] button')].find((b) => b.textContent.trim() === label)

  beforeEach(() => {
    localStorage.removeItem('pipeline-view')
    DATA.rows = [
      { ...card('a', 'Ana Lead', 'New Lead'), email: 'ana@x.co' },
      { ...card('b', 'Ben Working', 'Contacted/Working'), open_task_count: 1, oldest_open_due_at: ago(3) },
      { ...card('c', 'Cy Applied', 'Application Received'), docs_tracked: true, docs_outstanding_count: 2, docs_outstanding: ['W2', 'Paystubs'], docs_oldest_requested_at: ago(9) },
    ]
  })

  it('opens on List: KPI cards, then one row per lead, most urgent first', async () => {
    await mount()
    expect(document.querySelector('[data-view="list"]')).not.toBeNull()
    expect(document.querySelector('[data-kpi="active"]').textContent).toContain('3')
    expect(document.querySelector('[data-kpi="received"]').textContent).toContain('1 with docs aging')
    expect(rowIds()[0]).toBe('b')
    const cy = document.querySelector('[data-row-id="c"]')
    expect(cy.textContent).toContain('2 missing · 9d')
    expect(cy.querySelector('[data-stage-step]').getAttribute('data-stage-step')).toBe('5')
  })

  it('search narrows every view; the cards still count the whole board', async () => {
    await mount()
    const input = document.querySelector('[aria-label="Search this pipeline"]')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'ana@')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    expect(rowIds()).toEqual(['a'])
    expect(document.querySelector('[data-kpi="active"]').textContent).toContain('3')
  })

  it('shows each lead source as a pill in List, By stage and Board', async () => {
    DATA.rows = [
      { ...card('a', 'Ana Lead', 'New Lead'), lead_source: 'LendingFlow' },
      { ...card('b', 'Ben Working', 'Contacted/Working'), lead_source: '<unspecified>' },
    ]
    await mount()
    const pills = () => [...document.querySelectorAll('[data-lead-source]')].map((e) => e.textContent)
    expect(document.querySelector('[data-row-id="a"] [data-lead-source]').textContent).toBe('LendingFlow')
    expect(document.querySelector('[data-row-id="b"] [data-lead-source]')).toBeNull()
    expect(pills()).toEqual(['LendingFlow'])
    await act(async () => viewButton('By stage').click())
    expect(document.querySelector('[data-row-id="a"] [data-lead-source]').textContent).toBe('LendingFlow')
    await act(async () => viewButton('Board').click())
    expect(cardEl('a').querySelector('[data-lead-source]').textContent).toBe('LendingFlow')
    expect(cardEl('b').querySelector('[data-lead-source]')).toBeNull()
  })

  it('By stage groups the rows under their stage; the choice is remembered', async () => {
    await mount()
    await act(async () => viewButton('By stage').click())
    expect([...document.querySelectorAll('[data-group]')].map((e) => e.getAttribute('data-group'))).toEqual([
      'New Lead', 'Contacted/Working', 'Application Received',
    ])
    expect(localStorage.getItem('pipeline-view')).toBe('grouped')
    await act(async () => viewButton('Board').click())
    expect(column('New Lead')).not.toBeNull()
  })
})

describe('Pipeline drag between stages', () => {
  it('shows every Bayway column, empty ones as drop zones', async () => {
    await mount()
    // Nurture / Credit Repair is a list, not a column; the Arive Closing
    // columns come last.
    expect([...document.querySelectorAll('[data-stage]')].map((e) => e.getAttribute('data-stage'))).toEqual([
      'New Lead', 'Attempted', 'Contacted/Working', 'Application/Estimate Sent', 'Application Received', 'Pre-Approved', 'Disclosed',
      'Processing', 'Clear to Close', 'Funded this month',
    ])
    expect(column('Attempted').textContent).toContain('Drop a lead here')
    expect(cardEl('a').getAttribute('draggable')).toBe('true')
  })

  it('moves a card and writes the column tag to FUB', async () => {
    let resolve
    invoke.mockImplementation(() => new Promise((r) => { resolve = r }))
    await mount()
    await dragTo('a', 'Attempted')
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'set_stage', contact_id: 'a', payload: { target: 'attempted' } })
    // Shown in the new column while the write is in flight.
    expect(cardsIn('Attempted')).toEqual(['a'])
    expect(cardEl('a').textContent).toContain('Moving…')
    DATA.rows = [card('a', 'Ana Lead', 'Attempted'), card('b', 'Ben Working', 'Contacted/Working')]
    await act(async () => resolve({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null }))
    await act(async () => {})
    expect(cardsIn('Attempted')).toEqual(['a'])
    expect(document.body.textContent).toContain('Ana Lead moved to Attempted in FollowUpBoss')
  })

  it('asks Estimate Sent or Application Sent for the shared column', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null })
    await mount()
    await dragTo('a', 'Application/Estimate Sent')
    expect(invoke).not.toHaveBeenCalled()
    const pick = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Application Sent')
    await act(async () => pick.click())
    expect(invoke.mock.calls[0][1].body.payload).toEqual({ target: 'application_sent' })
  })

  it('snaps the card back and explains when FUB refuses', async () => {
    invoke.mockResolvedValue({ data: { status: 'refused', error: 'This lead is Pre-Qualified in FUB' }, error: null })
    await mount()
    await dragTo('b', 'New Lead')
    await act(async () => {})
    expect(cardsIn('Contacted/Working')).toEqual(['b'])
    expect(document.body.textContent).toContain('This lead is Pre-Qualified in FUB')
  })

  it('ignores a drop on the card\'s own column', async () => {
    await mount()
    await dragTo('a', 'New Lead')
    expect(invoke).not.toHaveBeenCalled()
  })

  it('offers a follow-up after a move that leaves nothing scheduled', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null })
    DATA.rows = [{ ...card('a', 'Ana Lead', 'Attempted'), open_task_count: 0 }]
    await mount()
    await dragTo('a', 'Contacted/Working')
    await act(async () => {})
    expect(document.querySelector('[role="dialog"][aria-label="Next step for Ana?"]')).not.toBe(null)
  })

  it('offers no follow-up for a move onto the call cadence', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null })
    DATA.rows = [{ ...card('a', 'Ana Lead', 'New Lead'), open_task_count: 0 }]
    await mount()
    await dragTo('a', 'Attempted')
    await act(async () => {})
    expect(invoke).toHaveBeenCalled()
    expect(document.querySelector('[role="dialog"]')).toBe(null)
  })

  it('keeps the follow-up offer open when Move stage redraws the card in its new column', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null })
    DATA.rows = [{ ...card('a', 'Ana Lead', 'Attempted'), open_task_count: 0 }]
    await mount()
    await act(async () => cardEl('a').querySelector('[aria-label="Move stage"]').click())
    const working = [...document.querySelectorAll('[role="dialog"] button[aria-pressed]')].find((b) => b.textContent.trim() === 'Contacted/Working')
    // The reload after the move finds the lead in its new column.
    DATA.rows = [{ ...card('a', 'Ana Lead', 'Contacted/Working'), open_task_count: 0 }]
    await act(async () => working.click())
    await act(async () => {})
    expect(cardsIn('Contacted/Working')).toEqual(['a'])
    expect(document.querySelector('[role="dialog"][aria-label="Next step for Ana?"]')).not.toBe(null)
  })

  it('keeps the MPG board read-only', async () => {
    DATA.rows = [{ id: 'm', name: 'Ana', company: 'Deli', stage: 'Open', last_touch_at: null, crm_profile_url: '#' }]
    await mount('mpg')
    expect(cardEl('m').getAttribute('draggable')).toBe('false')
    expect(document.body.textContent).not.toContain('Drop a lead here')
  })
})

describe('Pipeline drop zones', () => {
  const zone = () => document.querySelector('[data-zone="credit_repair"]')

  it('shows Nurture and Credit Repair zones only while a card is dragged', async () => {
    await mount()
    expect(document.querySelector('[data-drop-zones]')).toBe(null)
    await fire(cardEl('a'), 'dragstart')
    expect(document.querySelector('[data-zone="nurture"]').textContent).toBe('Drop here: Nurture')
    expect(zone().textContent).toBe('Drop here: Credit Repair')
    await fire(cardEl('a'), 'dragend')
    expect(document.querySelector('[data-drop-zones]')).toBe(null)
  })

  it('parks the dragged lead in Nurture without asking for a next step', async () => {
    let resolve
    invoke.mockImplementation(() => new Promise((r) => { resolve = r }))
    DATA.rows = [{ ...card('a', 'Ana Lead', 'New Lead'), open_task_count: 0 }]
    await mount()
    await fire(cardEl('a'), 'dragstart')
    await fire(zone(), 'dragover')
    await fire(zone(), 'drop')
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'set_stage', contact_id: 'a', payload: { target: 'credit_repair' } })
    // Nurture is a list, not a column: the lead leaves the board at once.
    expect(cardEl('a')).toBe(null)
    expect(column('Nurture / Credit Repair')).toBe(null)
    expect(document.querySelector('[data-drop-zones]')).toBe(null)
    DATA.rows = [{ ...card('a', 'Ana Lead', 'Nurture / Credit Repair'), open_task_count: 0 }]
    await act(async () => resolve({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null }))
    await act(async () => {})
    expect(document.body.textContent).toContain('Ana Lead tagged Credit Repair in FollowUpBoss')
    // No next-step prompt; the optional check-on sheet (Release 1 #10) instead.
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1)
    expect(document.body.textContent).toContain('When should you check back?')
    expect(document.querySelector('input[aria-label="Check-on date"]')).not.toBeNull()
  })

  it('tags Nurture from its own zone; the lead leaves the board while the write is in flight', async () => {
    invoke.mockImplementation(() => new Promise(() => {})) // still in flight
    DATA.rows = [{ ...card('a', 'Ana Lead', 'New Lead'), open_task_count: 0 }]
    await mount()
    await fire(cardEl('a'), 'dragstart')
    const nurture = document.querySelector('[data-zone="nurture"]')
    await fire(nurture, 'dragover')
    await fire(nurture, 'drop')
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'set_stage', contact_id: 'a', payload: { target: 'nurture' } })
    // No Nurture column opens for it, so no "Other" header either.
    expect(column('Nurture / Credit Repair')).toBe(null)
    expect(document.querySelector('[data-board-group="other"]')).toBe(null)
    expect(cardEl('a')).toBe(null)
    expect(nurtureButton().textContent).toBe('Nurture (1)')
  })

  it('takes a dropped MPG lead off the board for Nurture too', async () => {
    resetWritebackFlags()
    invoke.mockImplementation(() => new Promise(() => {}))
    // Both books writable for this one.
    DATA.mpgWritable = true
    DATA.rows = [{ id: 'm', name: 'Ana', company: 'Deli', stage: 'Open', last_touch_at: null, crm_profile_url: '#' }]
    await mount('mpg')
    await fire(cardEl('m'), 'dragstart')
    const nurture = document.querySelector('[data-zone="nurture"]')
    await fire(nurture, 'dragover')
    await fire(nurture, 'drop')
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'set_stage', contact_id: 'm', payload: { target: 'nurture' } })
    expect(column('Nurture')).toBe(null)
    expect(cardEl('m')).toBe(null)
  })

  it('has no Nurture column to drop on: the Nurture zone tags without asking', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null })
    DATA.rows = [{ ...card('a', 'Ana Lead', 'New Lead'), open_task_count: 0 }]
    await mount()
    expect(column('Nurture / Credit Repair')).toBe(null)
    await fire(cardEl('a'), 'dragstart')
    const nurture = document.querySelector('[data-zone="nurture"]')
    await fire(nurture, 'dragover')
    await fire(nurture, 'drop')
    // Nurture and Credit Repair are two zones, so there is nothing to ask.
    expect(document.body.textContent).not.toContain('Nurture or Credit Repair?')
    expect(invoke.mock.calls[0][1].body.payload).toEqual({ target: 'nurture' })
  })

  it('marks a lead Lost with a reason, warns it is one-way, and drops it from the board', async () => {
    invoke.mockResolvedValueOnce({
      data: { status: 'ok', results: [{ step: 'set_stage', ok: true, previous_target: 'attempted' }, { step: 'add_note', ok: true }] },
      error: null,
    })
    DATA.rows = [{ ...card('a', 'Ana Lead', 'Attempted'), open_task_count: 0 }]
    await mount()
    await fire(cardEl('a'), 'dragstart')
    const lost = document.querySelector('[data-zone="lost"]')
    expect(document.querySelector('[data-zone="credit_repair"]')).not.toBe(null)
    await fire(lost, 'dragover')
    await fire(lost, 'drop')
    expect(invoke).not.toHaveBeenCalled()
    expect(document.querySelector('[role="dialog"]').textContent).toContain('Only the FUB account owner can move it back')
    const why = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent === 'Went elsewhere')
    DATA.rows = []
    await act(async () => why.click())
    await act(async () => {})
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'set_stage', contact_id: 'a', payload: { target: 'lost', reason: 'Went elsewhere' } })
    expect(cardEl('a')).toBe(null)
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    expect(document.body.textContent).toContain('Ana Lead marked Lost in FollowUpBoss')
    // FUB's Lost Leads plan moves the person stage, which the dashboard can't
    // reverse, so there is no Undo.
    expect([...document.querySelectorAll('[role="status"] button')].some((b) => b.textContent === 'Undo')).toBe(false)
  })

  it('offers no zone for a lead already in Nurture', async () => {
    DATA.rows = [card('n', 'Nell Parked', 'Nurture / Credit Repair')]
    await mount()
    await act(async () => nurtureButton().click())
    await fire(cardEl('n'), 'dragstart')
    expect(document.querySelector('[data-zone="credit_repair"]')).toBe(null)
    expect(document.querySelector('[data-zone="lost"]')).not.toBe(null)
  })
})

// Today's local date, YYYY-MM-DD (the Closing columns' month is local).
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Noon local N days ago, so whole-day maths can't flip at midnight or DST.
const ago = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  d.setHours(12, 0, 0, 0)
  return d.toISOString()
}

describe('Pipeline paging', () => {
  const many = (n, stage = 'Attempted') => Array.from({ length: n }, (_, i) => card(`p${i + 1}`, `Lead ${i + 1}`, stage))
  const rowIds = () => [...document.querySelectorAll('[data-row-id]')].map((e) => e.getAttribute('data-row-id'))
  const btn = (root, text) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === text)

  it('List shows 25 leads a page with Prev / Next', async () => {
    localStorage.setItem('pipeline-view', 'list')
    DATA.rows = many(30)
    await mount()
    expect(rowIds()).toHaveLength(25)
    const pager = document.querySelector('[data-pager]')
    expect(pager.textContent).toContain('1–25 of 30')
    expect(btn(pager, 'Prev').disabled).toBe(true)
    await act(async () => btn(pager, 'Next').click())
    expect(rowIds()).toHaveLength(5)
    expect(document.querySelector('[data-pager]').textContent).toContain('26–30 of 30')
  })

  it('Board columns share the page width and show 25 cards, then Show more', async () => {
    DATA.rows = many(60)
    await mount()
    // Only the open group's columns share the width: Lead's four.
    const grid = document.querySelector('[data-board-group][data-open="true"] .grid')
    expect(grid.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))')
    expect(cardsIn('Attempted')).toHaveLength(25)
    await act(async () => btn(column('Attempted'), 'Show 25 more · 35 left').click())
    expect(cardsIn('Attempted')).toHaveLength(50)
    await act(async () => btn(column('Attempted'), 'Show 10 more · 10 left').click())
    expect(cardsIn('Attempted')).toHaveLength(60)
    expect(btn(column('Attempted'), 'Show 10 more · 10 left')).toBeUndefined()
  })

  it('By stage pages each stage 25 at a time', async () => {
    localStorage.setItem('pipeline-view', 'grouped')
    DATA.rows = [...many(27), card('n', 'New One', 'New Lead')]
    await mount()
    const group = document.querySelector('[data-group="Attempted"]')
    expect(group.querySelectorAll('[data-row-id]')).toHaveLength(25)
    expect(document.querySelector('[data-group="New Lead"] [data-pager]')).toBeNull()
    await act(async () => btn(group.querySelector('[data-pager]'), 'Next').click())
    expect(group.querySelectorAll('[data-row-id]')).toHaveLength(2)
  })
})

describe('Pipeline card health', () => {
  it('shows the next step, stuck days and a column summary, worst first', async () => {
    DATA.rows = [
      { ...card('b', 'Ben Quiet', 'Contacted/Working'), open_task_count: 0, oldest_open_due_at: null, stage_since: ago(9), last_outbound_at: ago(1) },
      { ...card('a', 'Ana Late', 'Contacted/Working'), open_task_count: 1, oldest_open_due_at: ago(3), stage_since: ago(1) },
    ]
    await mount()
    expect(cardEl('a').querySelector('[data-health="overdue"]').textContent).toContain('Follow-up 3 days overdue')
    expect(cardEl('b').querySelector('[data-health="none"]').textContent).toContain('No next step')
    expect(cardEl('b').querySelector('[data-health="stuck"]').textContent).toBe('9d in Contacted/Working')
    expect(cardEl('a').querySelector('[data-health="stuck"]')).toBeNull()
    // Stuck is amber, not red: only a quiet card gets the red rail.
    expect(cardEl('b').querySelector('[data-health="stuck"]').style.color).not.toBe('var(--neg-ink)')
    expect(cardEl('b').querySelector('span[class*="w-[3px]"]').style.background).not.toContain('neg-ink')
    expect(column('Contacted/Working').querySelector('[data-col-count]').textContent).toBe('2')
    expect(column('Contacted/Working').textContent).toContain('1 overdue')
    expect(column('Contacted/Working').textContent).not.toContain('quiet')
    expect(cardsIn('Contacted/Working')).toEqual(['a', 'b'])
  })

  it('shows an Attempted lead with no task as on the call cadence, never stuck', async () => {
    DATA.rows = [{ ...card('t', 'Tia Trying', 'Attempted'), open_task_count: 0, oldest_open_due_at: null, stage_since: ago(20) }]
    await mount()
    expect(cardEl('t').querySelector('[data-health="cadence"]').textContent).toBe('Call cadence')
    expect(cardEl('t').querySelector('[data-health="none"]')).toBeNull()
    expect(cardEl('t').querySelector('[data-health="stuck"]')).toBeNull()
    expect(column('Attempted').textContent).not.toContain('stuck')
  })

  it('tints the pills and steps each Bayway column toward Application Received', async () => {
    DATA.rows = [
      { ...card('a', 'Ana Late', 'Attempted'), open_task_count: 1, oldest_open_due_at: ago(3), stage_since: ago(1) },
      { ...card('n', 'Ned Nurture', 'Nurture / Credit Repair') },
    ]
    await mount()
    expect(cardEl('a').querySelector('[data-health="overdue"]').style.color).toBe('var(--neg-ink)')
    expect(column('Attempted').querySelector('[data-stage-step]').getAttribute('data-stage-step')).toBe('2')
    expect(column('Application Received').querySelector('[data-stage-step]').getAttribute('data-stage-step')).toBe('5')
    expect(column('Nurture / Credit Repair')).toBeNull()
    await act(async () => nurtureButton().click())
    expect(column('Nurture / Credit Repair').querySelector('[data-stage-step]')).toBeNull()
    // No sync rows in the mock: the header dot says so and links to Sync Status.
    const dot = document.querySelector('[data-sync-state]')
    expect(dot.getAttribute('data-sync-state')).toBe('unknown')
    expect(dot.getAttribute('href')).toBe('/sync')
  })

  it('leaves the MPG columns without a step bar', async () => {
    DATA.rows = [{ ...card('m', 'Mo Merchant', 'Contacted'), business_id: 'mpg' }]
    await mount('mpg')
    expect(column('Contacted').querySelector('[data-stage-step]')).toBeNull()
  })
})

describe('Pipeline speed-to-lead', () => {
  it('times a new, uncalled lead and marks it late after 5 minutes', async () => {
    DATA.rows = [
      { ...card('n', 'Nia New', 'New Lead'), crm_created_at: new Date(Date.now() - 10 * 60_000).toISOString(), last_outbound_call_at: null },
      { ...card('c', 'Cal Called', 'New Lead'), crm_created_at: new Date(Date.now() - 10 * 60_000).toISOString(), last_outbound_call_at: new Date().toISOString() },
    ]
    await mount()
    const timer = cardEl('n').querySelector('[data-health="speed"]')
    expect(timer.textContent).toContain('10m · not called')
    expect(timer.getAttribute('data-late')).toBe('true')
    expect(cardEl('c').querySelector('[data-health="speed"]')).toBeNull()
    expect(cardEl('c').querySelector('[data-health="cadence"]')).not.toBeNull()
  })
})

describe('Pipeline on a phone', () => {
  it('shows one stage at a time, picked from the stage chips', async () => {
    window.matchMedia = (q) => ({ matches: q.includes('max-width'), addEventListener() {}, removeEventListener() {} })
    try {
      await mount()
      const tabs = [...document.querySelectorAll('[role="tablist"][aria-label="Stage"] [role="tab"]')]
      expect(tabs.map((t) => t.textContent)).toEqual([
        'New Lead1', 'Attempted0', 'Contacted/Working1', 'Application/Estimate Sent0', 'Application Received0', 'Pre-Approved0', 'Disclosed0',
        'Processing0', 'Clear to Close0', 'Funded this month0',
      ])
      expect([...document.querySelectorAll('[data-stage]')].map((e) => e.getAttribute('data-stage'))).toEqual(['New Lead'])
      await act(async () => tabs[2].click())
      expect([...document.querySelectorAll('[data-stage]')].map((e) => e.getAttribute('data-stage'))).toEqual(['Contacted/Working'])
      expect(cardsIn('Contacted/Working')).toEqual(['b'])
    } finally {
      delete window.matchMedia
    }
  })
})

describe('Pipeline temperature', () => {
  it('shows the temperature pill and filters by it', async () => {
    DATA.rows = [
      { ...card('h', 'Hal Hot', 'Contacted/Working') },
      { ...card('u', 'Uma Unrated', 'Contacted/Working') },
    ]
    DATA.ratings = [{ contact_id: 'h', business_id: 'bay', temperature: 'hot', est_amount: null, close_month: null, contact: { name: 'Hal Hot', score: 0, tier: 'warm' } }]
    await mount()
    expect(cardEl('h').querySelector('[data-health="temp"]').textContent).toBe('Hot')
    const select = document.querySelector('select[aria-label="Temperature"]')
    await act(async () => {
      select.value = 'hot'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(cardEl('u')).toBeNull()
  })
})

describe('Pipeline quiet limits, Closing columns and the Nurture list', () => {
  const stages = () => [...document.querySelectorAll('[data-stage]')].map((e) => e.getAttribute('data-stage'))
  const heads = () => [...document.querySelectorAll('[data-board-group]')]

  it('tints a quiet card and says how long it has been quiet', async () => {
    DATA.rows = [{ id: 'q1', business_id: 'bay', name: 'Quiet Q', stage: 'Application Received', phone: '7135550142', last_touch_at: ago(9), open_task_count: 1, oldest_open_due_at: ago(-2) }]
    // The board row has no touch columns: they come from v_contact_touches.
    DATA.touches = [{ id: 'q1', business_id: 'bay', last_outbound_at: ago(9) }]
    await mount()
    const el = cardEl('q1')
    expect(el.getAttribute('data-quiet')).toBe('true')
    expect(el.textContent).toContain('Quiet 9d / limit 5')
    expect(column('Application Received').textContent).toContain('1 quiet')
  })

  it('leaves the card untinted, and the board up, when the touch read fails', async () => {
    // In Application Received for 9 days: quiet by the stage date alone, but
    // without the touch columns quiet is unknown, not "never touched".
    DATA.rows = [{ ...card('q1', 'Quiet Q', 'Application Received'), stage_since: ago(9), open_task_count: 1, oldest_open_due_at: ago(-2) }]
    DATA.touchesError = { message: 'relation "v_contact_touches" does not exist' }
    await mount()
    const el = cardEl('q1')
    expect(el).not.toBeNull()
    expect(el.getAttribute('data-quiet')).toBeNull()
    expect(el.textContent).not.toContain('Quiet 9d')
    expect(column('Application Received').textContent).not.toContain('quiet')
    expect(document.body.textContent).not.toContain('v_contact_touches')
  })

  it('makes the phone number a tel: link', async () => {
    DATA.rows = [{ id: 't1', business_id: 'bay', name: 'Tap Me', stage: 'New Lead', phone: '(713) 555-0142' }]
    await mount()
    const link = cardEl('t1').querySelector('a[href="tel:7135550142"]')
    expect(link).not.toBeNull()
    expect(link.textContent).toBe('(713) 555-0142')
  })

  it('makes the phone a tel: link in List and By stage too', async () => {
    DATA.rows = [{ id: 't1', business_id: 'bay', name: 'Tap Me', stage: 'New Lead', phone: '(713) 555-0142' }]
    await mount()
    const viewButton = (label) => [...document.querySelectorAll('[aria-label="View"] button')].find((b) => b.textContent.trim() === label)
    for (const view of ['List', 'By stage']) {
      await act(async () => viewButton(view).click())
      const link = document.querySelector('[data-row-id="t1"] a[href="tel:7135550142"]')
      expect(link, view).not.toBeNull()
      expect(link.getAttribute('aria-label')).toBe('Call Tap Me')
      expect(link.textContent).toBe('(713) 555-0142')
    }
  })

  it('adds the Arive Closing columns under group headers, one card per borrower', async () => {
    const funded = today()
    DATA.rows = [{ ...card('c1', 'Marcus Ramirez', 'Disclosed') }]
    DATA.loans = [
      { id: 'L1', business_id: 'bay', borrower_name: 'Marcus Ramirez', contact_id: 'c1', amount: 384000, stage: 'Submitted to UW', stage_group: 'processing' },
      { id: 'L2', business_id: 'bay', borrower_name: 'Demo Refi', amount: 310000, stage: 'Loan Funded', stage_group: 'funded', funded_on: funded },
    ]
    await mount()
    expect(heads().map((h) => h.getAttribute('data-board-group'))).toEqual(['lead', 'process', 'closing'])
    expect(column('Processing').querySelector('[data-card-id="loan:L1"]')).not.toBeNull()
    expect(column('Funded this month').querySelector('[data-card-id="loan:L2"]')).not.toBeNull()
    // Marcus shows once, in Processing, not also in Disclosed.
    expect(cardEl('c1')).toBeNull()
    const closing = document.querySelector('[data-board-group="closing"]')
    expect(closing.textContent).toContain('2')
    expect(closing.textContent).toContain('$694K')
    // Contact cards carry no amount: Lead and In process show counts only.
    expect(document.querySelector('[data-board-group="process"]').textContent).not.toContain('$')
    // Read-only: Arive is the source of truth.
    expect(cardEl('loan:L1').getAttribute('draggable')).toBeNull()
    expect(cardEl('loan:L1').textContent).toContain('$384K')
  })

  it('refuses drops on the Closing columns', async () => {
    DATA.rows = [card('a', 'Ana Lead', 'New Lead')]
    await mount()
    await fire(cardEl('a'), 'dragstart')
    // An empty Sales OS column takes the drop; an empty Closing column doesn't.
    expect(column('Attempted').textContent).toContain('Drop a lead here')
    expect(column('Clear to Close').textContent).toContain('Empty')
    expect(column('Clear to Close').textContent).not.toContain('Drop a lead here')
    await fire(column('Clear to Close'), 'dragover')
    await fire(column('Clear to Close'), 'drop')
    expect(invoke).not.toHaveBeenCalled()
    expect(document.querySelector('[role="dialog"]')).toBe(null)
    expect(cardsIn('New Lead')).toEqual(['a'])
  })

  it('never tints a funded loan, however long since the last touch', async () => {
    DATA.rows = [card('c1', 'Fran Funded', 'Disclosed')]
    DATA.touches = [{ id: 'c1', business_id: 'bay', last_outbound_at: ago(20) }]
    DATA.loans = [{ id: 'L1', business_id: 'bay', borrower_name: 'Fran Funded', contact_id: 'c1', amount: 250000, stage: 'Loan Funded', stage_group: 'funded', funded_on: today() }]
    await mount()
    expect(cardEl('loan:L1').getAttribute('data-quiet')).toBeNull()
    expect(column('Funded this month').textContent).not.toContain('quiet')
  })

  it('tints a loan whose borrower is off the board from the touch rows', async () => {
    // The borrower is in Nurture (not a board row here), but v_contact_touches
    // still has them.
    DATA.rows = [card('a', 'Ana Lead', 'New Lead')]
    DATA.touches = [{ id: 'c9', business_id: 'bay', last_outbound_at: ago(9) }]
    DATA.loans = [{ id: 'L1', business_id: 'bay', borrower_name: 'Off Board', contact_id: 'c9', amount: 100000, stage: 'Submitted to UW', stage_group: 'processing' }]
    await mount()
    expect(cardEl('loan:L1').getAttribute('data-quiet')).toBe('true')
  })

  it('counts quiet, never overdue, on a Closing column', async () => {
    // The borrower's task is overdue, but a loan card shows no next step.
    DATA.rows = [{ ...card('c1', 'Owen Overdue', 'Disclosed'), open_task_count: 1, oldest_open_due_at: ago(3) }]
    DATA.touches = [{ id: 'c1', business_id: 'bay', last_outbound_at: ago(9) }]
    DATA.loans = [{ id: 'L1', business_id: 'bay', borrower_name: 'Owen Overdue', contact_id: 'c1', amount: 100000, stage: 'Submitted to UW', stage_group: 'processing' }]
    await mount()
    expect(column('Processing').textContent).toContain('1 quiet')
    expect(column('Processing').textContent).not.toContain('overdue')
  })

  it('finds a loan card by its borrower\'s email and phone', async () => {
    DATA.rows = [{ ...card('c1', 'Marc Ramirez', 'Disclosed'), email: 'marc@x.co', phone: '7135550199' }, card('a', 'Ana Lead', 'New Lead')]
    DATA.loans = [{ id: 'L1', business_id: 'bay', borrower_name: 'Marcus Ramirez', contact_id: 'c1', amount: 100000, stage: 'Submitted to UW', stage_group: 'processing' }]
    await mount()
    const input = document.querySelector('[aria-label="Search this pipeline"]')
    const search = async (v) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
    await search('marc@')
    expect(cardEl('loan:L1')).not.toBeNull()
    await search('555-0199')
    expect(cardEl('loan:L1')).not.toBeNull()
    await search('Marcus')
    expect(cardEl('loan:L1')).not.toBeNull()
    await search('Ana')
    expect(cardEl('loan:L1')).toBeNull()
  })

  it('says so when the Nurture list is empty', async () => {
    DATA.rows = [card('n1', 'Nora Nurture', 'Nurture / Credit Repair')]
    DATA.ratings = [{ contact_id: 'n1', business_id: 'bay', temperature: 'cold', est_amount: null, close_month: null, contact: { name: 'Nora Nurture', score: 0, tier: 'warm' } }]
    await mount()
    await act(async () => nurtureButton().click())
    const select = document.querySelector('select[aria-label="Temperature"]')
    await act(async () => {
      select.value = 'hot'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(document.body.textContent).toContain('No Nurture leads.')
    expect(document.body.textContent).not.toContain('No leads with that temperature.')
  })

  it('labels the Nurture toggle by its state and the phone link by who it calls', async () => {
    DATA.rows = [{ ...card('t1', 'Tap Me', 'New Lead'), phone: '7135550142' }, card('n1', 'Nora Nurture', 'Nurture / Credit Repair')]
    await mount()
    expect(nurtureButton().hasAttribute('aria-pressed')).toBe(false)
    expect(cardEl('t1').querySelector('a[href^="tel:"]').getAttribute('aria-label')).toBe('Call Tap Me')
  })

  it('tints a loan card from its borrower\'s touches', async () => {
    DATA.rows = [card('c1', 'Quiet Borrower', 'Disclosed'), card('c2', 'Called Borrower', 'Disclosed')]
    DATA.touches = [
      { id: 'c1', business_id: 'bay', last_outbound_at: ago(9) },
      { id: 'c2', business_id: 'bay', last_outbound_at: ago(1) },
    ]
    DATA.loans = [
      { id: 'L1', business_id: 'bay', borrower_name: 'Quiet Borrower', contact_id: 'c1', amount: 300000, stage: 'Submitted to UW', stage_group: 'processing' },
      { id: 'L2', business_id: 'bay', borrower_name: 'Called Borrower', contact_id: 'c2', amount: 200000, stage: 'Submitted to UW', stage_group: 'processing' },
    ]
    await mount()
    expect(cardEl('loan:L1').getAttribute('data-quiet')).toBe('true')
    expect(cardEl('loan:L1').textContent).toContain('Quiet 9d / limit 5')
    expect(cardEl('loan:L2').getAttribute('data-quiet')).toBeNull()
    expect(column('Processing').textContent).toContain('1 quiet')
  })

  it('keeps each group header over its own columns, Lost included', async () => {
    DATA.rows = [card('a', 'Ana Lead', 'New Lead'), card('x', 'Xena Gone', 'Lost')]
    DATA.loans = [{ id: 'L1', business_id: 'bay', borrower_name: 'Loan One', amount: 100000, stage: 'Clear to Close', stage_group: 'closing' }]
    await mount()
    expect(heads().map((h) => h.getAttribute('data-board-group'))).toEqual(['lead', 'process', 'closing', 'other'])
    // Each header spans its own columns, in the board's column order.
    const spans = heads().map((h) => Number(h.getAttribute('data-span')))
    const cols = stages()
    let at = 0
    const under = {}
    heads().forEach((h, i) => {
      under[h.getAttribute('data-board-group')] = cols.slice(at, at + spans[i])
      at += spans[i]
    })
    expect(at).toBe(cols.length)
    expect(under.closing).toEqual(['Processing', 'Clear to Close', 'Funded this month'])
    expect(under.other).toEqual(['Lost'])
    expect(under.process).toEqual(['Application Received', 'Pre-Approved', 'Disclosed'])
  })

  it('opens one group at a time; the others fold to rails that remember the pick', async () => {
    localStorage.removeItem('pipeline-board-group')
    DATA.rows = [
      { ...card('a', 'Ana Lead', 'New Lead'), open_task_count: 1, oldest_open_due_at: ago(3) },
      card('d', 'Dee Disclosed', 'Disclosed'),
    ]
    await mount()
    const group = (k) => document.querySelector(`[data-board-group="${k}"]`)
    expect(heads().map((h) => h.getAttribute('data-open'))).toEqual(['true', 'false', 'false'])
    // Folded columns stay in the page, hidden.
    expect(column('Disclosed').closest('[hidden]')).not.toBeNull()
    expect(column('New Lead').closest('[hidden]')).toBeNull()
    const rail = group('process').querySelector('button[aria-label^="Open In process"]')
    expect(rail.getAttribute('aria-label')).toBe('Open In process: 1 card')
    await act(async () => rail.click())
    expect(group('process').getAttribute('data-open')).toBe('true')
    expect(group('lead').getAttribute('data-open')).toBe('false')
    // Lead's rail flags the overdue card.
    expect(group('lead').querySelector('button').getAttribute('aria-label')).toBe('Open Lead: 1 card, 1 needs you')
    expect(localStorage.getItem('pipeline-board-group')).toBe('process')
    localStorage.removeItem('pipeline-board-group')
  })

  it('shows each column its health mix', async () => {
    DATA.rows = [
      { ...card('a', 'Ana Late', 'Contacted/Working'), open_task_count: 1, oldest_open_due_at: ago(3) },
      card('b', 'Ben Nothing', 'Contacted/Working'),
      { ...card('c', 'Cy Booked', 'Contacted/Working'), open_task_count: 1, oldest_open_due_at: ago(-2) },
    ]
    await mount()
    const bar = column('Contacted/Working').querySelector('[data-health-mix]')
    expect(bar.getAttribute('data-health-mix')).toBe('1/1/1')
    expect(bar.getAttribute('aria-label')).toBe('1 needs you · 1 with nothing booked or stuck · 1 on track')
  })

  it('keeps Nurture off the board, behind its own button', async () => {
    DATA.rows = [
      card('n1', 'Nora Nurture', 'Nurture / Credit Repair'),
      card('a1', 'Alan Active', 'Attempted'),
    ]
    await mount()
    expect(cardEl('n1')).toBeNull()
    expect(nurtureButton().textContent).toBe('Nurture (1)')
    await act(async () => nurtureButton().click())
    expect(cardEl('n1')).not.toBeNull()
    expect(cardEl('a1')).toBeNull()
    // Just the list: no group headers, no Closing columns.
    expect(heads()).toEqual([])
    expect(stages()).toEqual(['Nurture / Credit Repair'])
    expect(nurtureButton().textContent).toBe('Back to the board')
    await act(async () => nurtureButton().click())
    expect(cardEl('n1')).toBeNull()
    expect(cardEl('a1')).not.toBeNull()
  })

  it('keeps Nurture out of the List view too', async () => {
    localStorage.setItem('pipeline-view', 'list')
    DATA.rows = [card('n1', 'Nora Nurture', 'Nurture / Credit Repair'), card('a1', 'Alan Active', 'Attempted')]
    await mount()
    const ids = () => [...document.querySelectorAll('[data-row-id]')].map((e) => e.getAttribute('data-row-id'))
    expect(ids()).toEqual(['a1'])
    await act(async () => nurtureButton().click())
    expect(ids()).toEqual(['n1'])
  })

  it('shows the Closing columns and quiet tint on a phone', async () => {
    window.matchMedia = (q) => ({ matches: q.includes('max-width'), addEventListener() {}, removeEventListener() {} })
    try {
      DATA.rows = [card('c1', 'Quiet Borrower', 'Disclosed'), card('n1', 'Nora Nurture', 'Nurture / Credit Repair')]
      DATA.touches = [{ id: 'c1', business_id: 'bay', last_outbound_at: ago(9) }]
      DATA.loans = [{ id: 'L1', business_id: 'bay', borrower_name: 'Quiet Borrower', contact_id: 'c1', amount: 300000, stage: 'Submitted to UW', stage_group: 'processing' }]
      await mount()
      const tabs = [...document.querySelectorAll('[role="tablist"][aria-label="Stage"] [role="tab"]')]
      expect(tabs.map((t) => t.textContent)).not.toContain('Nurture / Credit Repair1')
      await act(async () => tabs.find((t) => t.textContent.startsWith('Processing')).click())
      expect(cardEl('loan:L1').getAttribute('data-quiet')).toBe('true')
    } finally {
      delete window.matchMedia
    }
  })
})
