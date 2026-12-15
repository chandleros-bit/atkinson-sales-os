// @vitest-environment jsdom
// The Workbench against a fake Supabase: both lanes, the header counts, Done
// on an estimate (moves the FUB stage) and on an MPG Zoho task (completes it),
// Open into the person sheet, the Tasks tabs (quick look, work item), the Calls | Work switch on a phone, and the
// work_items writes: Update (status, waiting on, check back, notes), Mark
// reviewed, + Work item and the Waiting on others bar.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'
import React from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const invoke = vi.fn()
const iso = (daysAgo, hh = 12) => {
  const d = new Date()
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hh, 0, 0, 0)
  return d.toISOString()
}
const DATA = { signals: [], pipeline: [], tasks: [], people: {}, workItems: [], contacts: [], searchPeople: [] }
const writes = []

function query(table) {
  const q = {}
  let id = null
  for (const m of ['select', 'in', 'order', 'range', 'gte', 'or', 'limit', 'gt', 'lte', 'is', 'delete']) q[m] = () => q
  // The day's order (workbench_days) only exists in the tests that turn it on.
  let before = false
  q.lt = () => {
    before = true
    return q
  }
  q.eq = (c, v) => {
    if (c === 'id') id = v
    return q
  }
  for (const op of ['insert', 'upsert', 'update']) {
    q[op] = (body, opts) => {
      writes.push({ table, op, body, opts })
      return q
    }
  }
  q.maybeSingle = async () => {
    if (table === 'settings') return { data: { value: { bay: true, mpg: true, daily_cap: 15 } }, error: null }
    if (table === 'v_people') return { data: DATA.people[id] ?? null, error: null }
    // Borrower docs: contact -> tracking -> docs (useBorrowerDocs).
    if (table === 'contacts' && DATA.docs) return { data: { external_id: '9' }, error: null }
    if (table === 'borrower_doc_tracking' && DATA.docs) return { data: { id: 'track1', notes: null }, error: null }
    if (table === 'workbench_days') {
      // Off: reads like the table isn't there yet, so the lists stay live.
      if (!DATA.dayOn) return { data: null, error: { code: '42P01', message: 'relation "workbench_days" does not exist' } }
      return { data: before ? null : DATA.day, error: null }
    }
    return { data: null, error: null }
  }
  // DATA.gate holds work_items reads open, to see the page while it loads.
  q.then = (resolve) => (table === 'work_items' && DATA.gate ? DATA.gate.then(() => answer(resolve)) : answer(resolve))
  const answer = (resolve) =>
    resolve({
      data:
        table === 'v_lead_signals' ? DATA.signals
          : table === 'v_active_pipeline' ? DATA.pipeline
            : table === 'v_tasks' ? DATA.tasks
              : table === 'work_items' ? DATA.workItems
                : table === 'contacts' ? DATA.contacts
                  : table === 'borrower_docs' ? DATA.docs || []
                  : [],
      error: null,
    })
  return q
}

vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (t) => query(t),
    rpc: vi.fn(async (fn) => ({ data: fn === 'search_people' ? DATA.searchPeople : fn === 'workbench_hard_dates' ? DATA.hard : [], error: null })),
    functions: { invoke: (...a) => invoke(...a) },
  },
}))
vi.mock('../context/BusinessContext', () => ({ useBusiness: () => ({ biz: 'all', matches: () => true }) }))
// A lead opens in the record page: the lanes hand its id to openPerson (RecordHost).
const opened = []
vi.mock('../lib/openPerson', () => ({ openPerson: (id) => opened.push(id), onOpenPerson: () => () => {} }))
// The login's role: the owner unless a test signs in as the assistant.
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ role: globalThis.__role || 'owner' }) }))

// Stands in for the browser's speech recognition: say() delivers a final result.
class FakeSpeech {
  start() {
    FakeSpeech.last = this
  }
  stop() {
    this.onend?.()
  }
  abort() {}
  say(text) {
    this.onresult?.({ results: [Object.assign([{ transcript: text }], { isFinal: true })] })
  }
}

let mobile = false
beforeEach(() => {
  document.body.innerHTML = ''
  opened.length = 0
  invoke.mockReset()
  // Opening a lead card reads its CRM notes; answer that read instead of resolving undefined.
  invoke.mockResolvedValue({ data: { status: 'ok', results: [] }, error: null })
  writes.length = 0
  DATA.workItems = []
  DATA.contacts = []
  DATA.searchPeople = []
  DATA.dayOn = false
  DATA.day = null
  DATA.docs = null
  DATA.hard = []
  DATA.gate = null
  globalThis.__role = 'owner'
  window.webkitSpeechRecognition = FakeSpeech
  FakeSpeech.last = null
  window.matchMedia = (q) => ({ matches: mobile && q.includes('max-width'), addEventListener() {}, removeEventListener() {} })
  DATA.signals = [
    {
      id: 'c1', business_id: 'bay', name: 'Ana Inbound', company: null, phone: '7135550142', crm_profile_url: '#',
      stage: 'Attempted', stage_since: null, is_hot: false, is_active: true, is_partner: false, score: null,
      crm_created_at: iso(400), crm_last_activity_at: null, last_outbound_at: iso(3), last_outbound_call_at: iso(3),
      last_inbound_at: iso(0, 9), open_task_count: 0, oldest_open_due_at: null, snooze_count_60d: 0,
    },
  ]
  DATA.pipeline = [
    { id: 'e1', name: 'Gil Estimate', stage: 'Contacted/Working', stage_since: iso(8), open_task_count: 0, oldest_open_due_at: null, docs_outstanding_count: 0 },
    { id: 'a1', name: 'Ivy Application', stage: 'Application Received', stage_since: iso(2), open_task_count: 0, oldest_open_due_at: null, docs_outstanding_count: 2 },
  ]
  DATA.tasks = [{ id: 't1', title: '3 Statements FU', due_at: iso(5), contact_id: 'm1', contact_name: 'David', company: 'Lending Flow', business_id: 'mpg' }]
  DATA.people = {
    e1: { id: 'e1', business_id: 'bay', name: 'Gil Estimate', company: null, phone: '7135550100', email: null, stage: 'Contacted/Working', on_board: true, crm_profile_url: '#' },
  }
})

const { default: Workbench } = await import('./Workbench')
const { default: Toaster } = await import('../components/Toaster')
const { refreshPriorityQueue } = await import('../lib/usePriorityQueue')
const { resetWritebackFlags } = await import('../lib/writeback')

async function render() {
  resetWritebackFlags()
  await refreshPriorityQueue()
  const host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => {
    createRoot(host).render(
      React.createElement(MemoryRouter, null, React.createElement(Workbench), React.createElement(Toaster)),
    )
  })
  await act(async () => {})
  await act(async () => {})
  return host
}

const type = async (label, value) =>
  act(async () => {
    const el = document.querySelector(`[aria-label="${label}"]`)
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
const dialog = () => document.querySelector('[role="dialog"]')
const button = (root, text) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const workItem = (title) => [...document.querySelectorAll('[data-work-item]')].find((e) => e.textContent.includes(title))

describe('Workbench', () => {
  it('shows the three work lists with counts', async () => {
    mobile = false
    const host = await render()
    expect(host.querySelector('header h1').textContent).toBe('Workbench')
    expect([...host.querySelectorAll('[data-list]')].map((e) => e.dataset.list)).toEqual(['calls', 'files', 'partners'])
    expect(host.querySelector('[aria-label="Calls"]').textContent).toContain('Ana Inbound')
    const files = host.querySelector('[aria-label="Files"]')
    expect(files.querySelector('h2').textContent).toContain('Files · 3')
    expect(files.textContent).toContain('Estimates to Work')
    expect(files.textContent).toContain('Applications to Review')
    expect(files.textContent).toContain('Statement/Proposal Review')
    expect(workItem('Gil Estimate').textContent).toContain('Working 8 days')
    expect(workItem('Ivy Application').textContent).toContain('2 docs missing')
    expect(workItem('3 Statements FU').textContent).toContain('Lending Flow · David')
    expect(host.querySelector('[data-today-count="files"]').textContent).toContain('0 / 3')
    // The gap card links to the forecast in Reports.
    expect(host.querySelector('[data-gap]').getAttribute('href')).toBe('/reports/month#forecast')
  })

  it('shows grey cards until the lists first arrive, and keeps the lists on screen through a reload', async () => {
    mobile = false
    let release
    DATA.gate = new Promise((r) => (release = r))
    const host = await render()
    const loading = host.querySelector('[data-loading]')
    expect(loading.getAttribute('role')).toBe('status')
    expect(loading.textContent).toBe('Loading your lists…')
    expect(host.querySelector('[data-list]')).toBe(null)
    // The header and its buttons don't wait.
    expect(host.querySelector('header h1').textContent).toBe('Workbench')

    await act(async () => release())
    await act(async () => {})
    expect(host.querySelector('[data-loading]')).toBe(null)
    expect(host.querySelector('[aria-label="Files"]').textContent).toContain('Gil Estimate')

    // A snooze reloads the files; the lists stay put while it does. (The
    // hooks don't flip loading back on today; the latch keeps it so if one does.)
    DATA.gate = new Promise(() => {})
    await act(async () => button(host, 'Start first file').click())
    await act(async () => host.querySelector('[data-next-snooze]').click())
    expect(host.querySelector('[data-loading]')).toBe(null)
    expect(host.querySelectorAll('[data-list]').length).toBe(3)
  })

  it('shows Next up: the first call, then the next list when J passes it over', async () => {
    mobile = false
    const host = await render()
    const card = () => host.querySelector('[aria-label="Next up"]')
    expect(card().textContent).toContain('Next up · Calls')
    expect(card().textContent).toContain('Ana Inbound')
    expect(card().textContent).toContain('Called you')
    expect(card().querySelector('a[href^="tel:"]').textContent).toContain('Call Ana')
    // J passes it over; Calls is then empty, so Next up moves to Files.
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' })))
    expect(card().textContent).toContain('Next up · Files')
    expect(card().textContent).toContain('Gil Estimate')
    // Z brings it back.
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' })))
    expect(card().textContent).toContain('Ana Inbound')
  })

  it('snoozes a file to tomorrow from Next up, and undoes it', async () => {
    mobile = false
    const host = await render()
    await act(async () => button(host, 'Start first file').click())
    const card = host.querySelector('[aria-label="Next up"]')
    expect(card.textContent).toContain('Gil Estimate')
    await act(async () => card.querySelector('[data-next-snooze]').click())
    expect(writes[0]).toMatchObject({ table: 'work_items', op: 'upsert', body: { source_key: 'estimate:e1', status: 'waiting' } })
    expect(writes[0].body.check_back_on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    await act(async () => host.querySelector('[data-next-undo]').click())
    expect(writes.at(-1)).toMatchObject({ table: 'work_items', op: 'upsert', body: { source_key: 'estimate:e1', status: 'open' } })
  })

  it("opens the Log call sheet from Next up's Done", async () => {
    mobile = false
    const host = await render()
    await act(async () => host.querySelector('[data-next-done]').click())
    await act(async () => {})
    expect(dialog()?.textContent || '').toContain('Ana Inbound')
  })

  it("holds the day's order: a file that arrived later waits in New since until pulled in", async () => {
    mobile = false
    DATA.dayOn = true
    DATA.day = {
      day: 'today',
      set_at: new Date().toISOString(),
      lists: { calls: ['contact:c1'], files: ['mpg_task:t1', 'estimate:e1'], partners: [] },
      pulled_in: [],
    }
    const host = await render()
    expect(host.querySelector('[data-order-set]').textContent).toContain('order set at')
    const files = host.querySelector('[aria-label="Files"]')
    expect(files.querySelector('h2').textContent).toContain('Files · 2')
    // Saved order: the MPG task first, then the estimate; the new application isn't drawn.
    const rows = [...files.querySelectorAll('[data-work-item]')].map((e) => e.getAttribute('data-work-item'))
    expect(rows.sort()).toEqual(['estimate:e1', 'mpg_task:t1'])
    // Next up follows the saved order across groups: the MPG task comes first.
    await act(async () => button(host, 'Start first file').click())
    expect(host.querySelector('[aria-label="Next up"]').textContent).toContain('3 Statements FU')
    const strip = host.querySelector('[data-new-since]')
    expect(strip.textContent).toContain('New since')
    expect(strip.textContent).toContain('Ivy Application')
    await act(async () => button(strip, 'Pull in').click())
    expect(writes.at(-1)).toMatchObject({ table: 'workbench_days', op: 'update', body: { pulled_in: ['application:a1'] } })
    expect(host.querySelector('[data-new-since]')).toBeNull()
    expect(files.querySelector('h2').textContent).toContain('Files · 3')
  })

  it("saves the day's order on the first load after 6 AM", async () => {
    mobile = false
    DATA.dayOn = true
    DATA.day = null
    const { isOrderTime } = await import('../lib/dayOrder')
    await render()
    await act(async () => {})
    const save = writes.find((w) => w.table === 'workbench_days' && w.op === 'upsert')
    if (!isOrderTime()) return expect(save).toBeUndefined()
    expect(save.opts).toMatchObject({ onConflict: 'user_id,day', ignoreDuplicates: true })
    expect(save.body.lists.files.sort()).toEqual(['application:a1', 'estimate:e1', 'mpg_task:t1'])
    expect(save.body.lists.calls).toEqual(['contact:c1'])
  })

  it('opens an application with its missing docs, a drafted reminder and the review steps', async () => {
    mobile = false
    DATA.docs = [
      { id: 'd1', doc_type: '2025 W-2s', status: 'needed', first_requested_at: iso(6) },
      { id: 'd2', doc_type: 'October bank statement', status: 'needed', first_requested_at: iso(6) },
      { id: 'd3', doc_type: 'Pay stubs', status: 'received', received_at: iso(1) },
    ]
    DATA.people.a1 = { id: 'a1', name: 'Ivy Application', phone: '7135550101', email: 'ivy@x.com', crm_profile_url: 'https://fub.example/9' }
    await render()
    await act(async () => button(workItem('Ivy Application'), 'Open').click())
    await act(async () => {})
    await act(async () => {})
    const sheet = dialog()
    expect(sheet.querySelector('[data-file-sheet="application:a1"]')).not.toBeNull()
    const docs = sheet.querySelector('[data-missing-docs]')
    expect(docs.textContent).toContain('Missing documents · 2')
    expect(docs.textContent).toContain('2025 W-2s')
    expect(docs.textContent).not.toContain('Pay stubs')
    const text = [...docs.querySelectorAll('a')].find((a) => a.getAttribute('href').startsWith('sms:'))
    expect(text.textContent).toBe('Text a reminder for all 2')
    expect(decodeURIComponent(text.getAttribute('href'))).toContain('2025 W-2s and October bank statement')
    expect([...sheet.querySelectorAll('a')].find((a) => a.textContent === 'Open in FUB').getAttribute('href')).toBe('https://fub.example/9')
    // Review steps save on the work item as they're checked.
    const steps = sheet.querySelector('[data-review-steps]')
    expect(steps.textContent).toContain('Review · 0 of 5')
    await act(async () => steps.querySelector('input[type="checkbox"]').click())
    expect(steps.textContent).toContain('Review · 1 of 5')
    expect(writes.at(-1)).toMatchObject({ table: 'work_items', op: 'upsert', body: { source_key: 'application:a1', checklist: { credit: true } } })
  })

  it('finishes a file and opens the next with Done and next file', async () => {
    mobile = false
    await render()
    await act(async () => button(document.body, 'Start first file').click())
    expect(dialog().querySelector('[data-file-sheet="estimate:e1"]')).not.toBeNull()
    // Done needs a choice first.
    expect(button(dialog(), 'Done and next file').disabled).toBe(true)
    await act(async () => button(dialog(), 'Application sent').click())
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null })
    await act(async () => button(dialog(), 'Done and next file').click())
    await act(async () => {})
    expect(invoke.mock.calls.at(-1)[1].body).toMatchObject({ action: 'set_stage', contact_id: 'e1', payload: { target: 'application_sent' } })
    expect(dialog().querySelector('[data-file-sheet="application:a1"]')).not.toBeNull()
  })

  it("gives the assistant hard dates as tasks and one Files list, with no calls or dollars", async () => {
    mobile = false
    globalThis.__role = 'assistant'
    const close = new Date()
    close.setDate(close.getDate() + 10)
    const key = `${close.getFullYear()}-${String(close.getMonth() + 1).padStart(2, '0')}-${String(close.getDate()).padStart(2, '0')}`
    DATA.hard = [{ id: 'L1', contact_id: 'e1', borrower_name: 'Marcus Lee', stage: 'Loan Setup', stage_group: 'processing', firm_closing_on: key, lock_expires_on: null }]
    const host = await render()
    expect(host.querySelector('[data-assistant-view]').textContent).toContain('Assistant view')
    expect(host.querySelector('[aria-label="Calls"]')).toBeNull()
    expect(host.querySelector('[aria-label="Partners"]')).toBeNull()
    expect(host.querySelector('[aria-label="Next up"]')).toBeNull()
    expect(host.querySelector('[data-gap]')).toBeNull()
    expect(host.querySelector('[data-slipping]')).toBeNull()
    expect(host.querySelector('[aria-label="Hard dates"]').textContent).toContain('Marcus Lee · prepare the closing disclosure packet')
    // One Files list: the MPG task due 5 days ago first, then the oldest files.
    const files = host.querySelector('[aria-label="Files"]')
    const rows = [...files.querySelectorAll('[data-work-item]')].map((e) => e.getAttribute('data-work-item'))
    expect(rows).toEqual(['mpg_task:t1', 'estimate:e1', 'application:a1'])
    expect(files.textContent).not.toContain('Estimates to Work')
    expect(files.textContent).not.toMatch(/\$\d/)
  })

  it('wraps up the day: counts, what rolls to tomorrow, and Close the day saves it', async () => {
    mobile = false
    DATA.dayOn = true
    DATA.day = {
      day: 'today',
      set_at: new Date().toISOString(),
      lists: { calls: ['contact:c1'], files: ['mpg_task:t1', 'estimate:e1', 'application:a1'], partners: [] },
      pulled_in: [],
      wrap: { morning: { gap: 2640 } },
    }
    const host = await render()
    await act(async () => host.querySelector('[data-wrap-open]').click())
    const sheet = dialog()
    expect(sheet.querySelector('[data-wrap]')).not.toBeNull()
    expect(sheet.querySelector('[data-wrap-count="files"]').textContent).toContain('0 / 3')
    expect(sheet.querySelector('[data-wrap-count="files"]').textContent).toContain('3 rolled')
    const rolled = sheet.querySelector('[aria-label="Rolled to tomorrow"]').textContent
    expect(rolled).toContain('Ana Inbound')
    expect(rolled).toContain('Gil Estimate')
    expect(sheet.querySelector('[aria-label="Tomorrow"]').textContent).toContain('first up: Ana Inbound')
    await act(async () => button(sheet, 'Close the day').click())
    const save = writes.find((w) => w.table === 'workbench_days' && w.op === 'update')
    expect(save.body.closed_at).toMatch(/^\d{4}-/)
    expect(save.body.wrap.morning).toEqual({ gap: 2640 })
    expect(save.body.wrap.closed.rolled.map((r) => r.key)).toContain('estimate:e1')
    expect(host.querySelector('[data-wrap-open]').textContent).toBe('Day closed')
  })

  it('collapses the alerts and slipping groups into one Slipping strip', async () => {
    mobile = false
    const host = await render()
    const strip = host.querySelector('[data-slipping]')
    expect(strip.tagName).toBe('DETAILS')
    expect(strip.open).toBe(false)
    expect(strip.querySelector('summary').textContent).toMatch(/Slipping · \d+/)
  })

  it('orders Calls: they reached out first, then overdue and the lead cadence; the theme sits by its kind', async () => {
    mobile = false
    const host = await render()
    const calls = host.querySelector('[aria-label="Calls"]')
    const titles = [...calls.querySelectorAll('h3')].map((h) => h.textContent)
    expect(titles[0]).toContain('They reached out')
    expect(titles.findIndex((t) => t === 'Lead cadence')).toBeGreaterThan(0)
    expect(calls.textContent).not.toContain('More from Up Next')
    // Monday and Friday's realtor themes sit in Partners; the borrower days lead Calls.
    const day = new Date().getDay()
    const themeIn = (sel) => !!host.querySelector(sel).querySelector('[aria-label="Theme of the day"]')
    if (day === 1 || day === 5) expect(themeIn('[aria-label="Partners"]')).toBe(true)
    else expect(themeIn('[aria-label="Calls"]')).toBe(true)
  })

  it('shows the alerts rail: what is slipping, with names', async () => {
    mobile = false
    DATA.pipeline[1].docs_oldest_requested_at = iso(10)
    DATA.signals.push({ ...DATA.signals[0], id: 'a1', name: 'Ivy Application', stage: 'Application Received', last_inbound_at: null, last_outbound_at: iso(9), last_outbound_call_at: iso(9) })
    const host = await render()
    const rail = host.querySelector('[aria-label="Alerts"]')
    const card = (id) => rail.querySelector(`[data-alert="${id}"]`)
    expect([...rail.querySelectorAll('[data-alert]')].map((e) => e.getAttribute('data-alert'))).toEqual(['quiet_apps', 'docs_aging', 'statements_late'])
    expect(card('quiet_apps').textContent).toContain('Ivy Application')
    expect(card('docs_aging').querySelector('[data-alert-count]').textContent).toBe('1')
    expect(card('statements_late').textContent).toContain('Lending Flow')
  })

  it('previews three people per alert, with why, and shows the rest on demand', async () => {
    mobile = false
    for (const n of ['Q1', 'Q2', 'Q3', 'Q4']) {
      DATA.signals.push({ ...DATA.signals[0], id: n, name: n, stage: 'Application Received', last_inbound_at: null, last_outbound_at: null, last_outbound_call_at: null })
    }
    const host = await render()
    const card = host.querySelector('[data-alert="quiet_apps"]')
    const names = () => [...card.querySelectorAll('li [data-person-link]')].map((e) => e.textContent)
    expect(names()).toEqual(['Q1', 'Q2', 'Q3'])
    expect(card.querySelector('li').textContent).toContain('No touch yet')
    await act(async () => button(card, 'Show 1 more').click())
    expect(names()).toEqual(['Q1', 'Q2', 'Q3', 'Q4'])
    await act(async () => button(card, 'Show less').click())
    expect(names()).toHaveLength(3)
  })

  it("lists the lead's open tasks in the quick look's Tasks tab", async () => {
    mobile = false
    const host = await render()
    const row = host.querySelector('[data-dense-row]')
    await act(async () => row.querySelector('[aria-haspopup="dialog"]').click())
    await act(async () => {})
    const peek = document.querySelector('[data-lead-peek]')
    const tab = [...peek.querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith('Tasks'))
    expect(tab.textContent).toBe('Tasks1')
    await act(async () => tab.click())
    const task = peek.querySelector('[data-peek-task]')
    expect(task.textContent).toContain('3 Statements FU')
    expect(task.textContent).toContain('overdue')
    expect(peek.querySelector('[role="tabpanel"]').textContent).toContain('Add a follow-up')
  })

  it('shows no rail when nothing is slipping', async () => {
    mobile = false
    DATA.tasks = []
    const host = await render()
    expect(host.querySelector('[aria-label="Alerts"]')).toBeNull()
  })

  it('marks an estimate sent, which moves the FUB stage', async () => {
    mobile = false
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null })
    await render()
    await act(async () => button(workItem('Gil Estimate'), 'Done').click())
    await act(async () => button(document.querySelector('[role="dialog"]'), 'Estimate sent').click())
    await act(async () => {})
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'set_stage', contact_id: 'e1', payload: { target: 'estimate_sent' } })
    expect(document.body.textContent).toContain('Gil Estimate moved to Estimate sent in FollowUpBoss')
    // ...and records it as done today for the Work progress bar.
    expect(writes[0]).toMatchObject({ table: 'work_items', op: 'upsert', body: { source_key: 'estimate:e1', status: 'done' } })
  })

  it('suggests Estimate sent first for a DSCR lead, and shows rough times', async () => {
    mobile = false
    DATA.contacts = [{ id: 'e1', tags: ['Active', 'DSCR'] }]
    await render()
    expect(workItem('Gil Estimate').textContent).toContain('~25m')
    expect(workItem('Ivy Application').textContent).toContain('~20m')
    await act(async () => button(workItem('Gil Estimate'), 'Done').click())
    const dialog = document.querySelector('[role="dialog"]')
    const choices = [...dialog.querySelectorAll('button')].map((b) => b.textContent.trim()).filter((t) => t.endsWith('sent'))
    expect(choices).toEqual(['Estimate sent', 'Application sent'])
    expect(dialog.textContent).toContain('Suggested: DSCR lead')
  })

  it('suggests Application sent first for a buyer', async () => {
    mobile = false
    DATA.contacts = [{ id: 'e1', tags: ['Active'] }]
    await render()
    await act(async () => button(workItem('Gil Estimate'), 'Done').click())
    const dialog = document.querySelector('[role="dialog"]')
    const choices = [...dialog.querySelectorAll('button')].map((b) => b.textContent.trim()).filter((t) => t.endsWith('sent'))
    expect(choices).toEqual(['Application sent', 'Estimate sent'])
    expect(dialog.textContent).toContain('Suggested: buyer who needs a pre-approval')
  })

  it('completes an MPG Zoho task', async () => {
    mobile = false
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'complete_task', ok: true }] }, error: null })
    await render()
    await act(async () => button(workItem('3 Statements FU'), 'Done').click())
    await act(async () => {})
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'complete_task', task_id: 't1' })
  })

  it('opens the lead from a work item', async () => {
    mobile = false
    await render()
    await act(async () => button(workItem('Gil Estimate'), 'Gil Estimate').click())
    await act(async () => {})
    expect(opened).toEqual(['e1'])
    // Applications get Mark reviewed, never a CRM Done.
    expect(button(workItem('Ivy Application'), 'Done')).toBe(undefined)
    expect(button(workItem('Ivy Application'), 'Mark reviewed')).not.toBe(undefined)
  })

  it('stacks the lists on a phone, with no lane tabs', async () => {
    mobile = true
    const host = await render()
    expect(host.querySelector('[aria-label="Calls"]')).not.toBe(null)
    expect(host.querySelector('[aria-label="Files"]')).not.toBe(null)
    expect(host.querySelector('[role="tablist"][aria-label="Lane"]')).toBe(null)
  })

  it("shows today's Files done in the side panel", async () => {
    mobile = false
    DATA.workItems = [{ id: 'w9', kind: 'custom', business_id: 'bay', title: 'Old one', status: 'done', done_at: new Date().toISOString(), created_at: iso(1) }]
    const host = await render()
    expect(host.querySelector('[data-today-count="files"]').textContent).toContain('1 / 4')
  })

  it('parks an estimate as waiting on the lender with a check-back day and a note', async () => {
    mobile = false
    await render()
    await act(async () => button(workItem('Gil Estimate'), 'Open').click())
    await act(async () => button(dialog(), 'Waiting on…').click())
    await act(async () => button(dialog(), 'Lender').click())
    await act(async () => button(dialog(), 'Next Monday').click())
    await type('Work notes', 'Rate sheet asked for')
    await act(async () => button(dialog(), 'Save').click())
    expect(writes).toHaveLength(1)
    expect(writes[0]).toMatchObject({
      table: 'work_items',
      op: 'upsert',
      opts: { onConflict: 'user_id,source_key' },
      body: { source_key: 'estimate:e1', kind: 'estimate', business_id: 'bay', contact_id: 'e1', status: 'waiting', waiting_on: 'Lender', notes: 'Rate sheet asked for' },
    })
    expect(writes[0].body.check_back_on).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it("lists the lead's open tasks in the work item's Tasks tab", async () => {
    mobile = false
    await render()
    await act(async () => button(workItem('Gil Estimate'), 'Open').click())
    await act(async () => {})
    const tab = [...dialog().querySelectorAll('[role="tab"]')].find((t) => t.textContent.startsWith('Tasks'))
    expect(tab.textContent).toBe('Tasks1')
    await act(async () => tab.click())
    const task = dialog().querySelector('[data-peek-task]')
    expect(task.textContent).toContain('3 Statements FU')
    expect(task.textContent).toContain('overdue')
    expect(dialog().querySelector('[role="tabpanel"]').textContent).toContain('Add a follow-up')
    expect(dialog().querySelector('[aria-label="Work notes"]').closest('.hidden')).not.toBeNull()
  })

  it('marks an application reviewed for 3 days', async () => {
    mobile = false
    await render()
    await act(async () => button(workItem('Ivy Application'), 'Mark reviewed').click())
    expect(writes[0]).toMatchObject({ op: 'upsert', body: { source_key: 'application:a1', kind: 'application', status: 'done' } })
    expect(document.body.textContent).toContain('Ivy Application reviewed. Back in 3 days, or sooner if docs change.')
  })

  it('adds a custom work item', async () => {
    mobile = false
    const host = await render()
    await act(async () => button(host, '+ Work item').click())
    await type('Work item title', 'ZZ Call the appraiser')
    await act(async () => button(dialog(), 'MPG').click())
    await act(async () => button(dialog(), 'Add').click())
    expect(writes[0]).toMatchObject({ table: 'work_items', op: 'insert', body: { kind: 'custom', business_id: 'mpg', title: 'ZZ Call the appraiser', contact_id: null } })
  })

  it('keeps waiting items in a collapsed bar until opened', async () => {
    mobile = false
    const later = new Date()
    later.setDate(later.getDate() + 3)
    DATA.workItems = [{ id: 'w1', source_key: 'estimate:e1', kind: 'estimate', business_id: 'bay', status: 'waiting', waiting_on: 'Borrower', check_back_on: later.toISOString().slice(0, 10) }]
    const host = await render()
    expect(workItem('Gil Estimate')).toBe(undefined)
    const bar = host.querySelector('[aria-label="Files"] button[aria-expanded]')
    expect(bar.textContent).toContain('Waiting on others · 1')
    await act(async () => bar.click())
    expect(workItem('Gil Estimate').textContent).toContain('Waiting on Borrower')
  })

  it('sends a Review complete outcome to FUB and takes the file off review', async () => {
    mobile = false
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }] }, error: null })
    await render()
    await act(async () => button(workItem('Gil Estimate'), 'Open').click())
    // An estimate's choices are what was sent; review outcomes are applications only.
    expect(button(dialog(), 'Pre-approved')).toBe(undefined)
    expect(button(dialog(), 'Estimate sent')).not.toBe(undefined)
    await act(async () => dialog().querySelector('[aria-label="Close"]').click())
    await act(async () => button(workItem('Ivy Application'), 'Open').click())
    await act(async () => button(dialog(), 'Pre-approved').click())
    expect(dialog().textContent).toContain('Moves Ivy Application to Pre-Approved in FollowUpBoss')
    await type('Work notes', 'Sent PA letter')
    await act(async () => button(dialog(), 'Done').click())
    await act(async () => {})
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'set_stage', contact_id: 'a1', payload: { target: 'pre_approved' } })
    expect(document.body.textContent).toContain('Ivy Application moved to Pre-Approved in FollowUpBoss')
    expect(writes.at(-1)).toMatchObject({ op: 'upsert', body: { source_key: 'application:a1', status: 'done', notes: 'Sent PA letter' } })
  })

  it('asks why before trashing a file, then marks it Lost in FUB', async () => {
    mobile = false
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'set_stage', ok: true }, { step: 'add_note', ok: true }] }, error: null })
    await render()
    await act(async () => button(workItem('Ivy Application'), 'Open').click())
    await act(async () => button(dialog(), 'Trash').click())
    expect(dialog().textContent).toContain('Only the FUB account owner can move it back')
    await act(async () => button(dialog(), 'Done').click())
    expect(invoke).not.toHaveBeenCalled()
    expect(dialog().textContent).toContain('Pick why it goes to the trash.')
    await act(async () => button(dialog(), 'Not qualified').click())
    await act(async () => button(dialog(), 'Done').click())
    await act(async () => {})
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'set_stage', contact_id: 'a1', payload: { target: 'lost', reason: 'Not qualified' } })
    expect(document.body.textContent).toContain('Ivy Application marked Lost in FollowUpBoss')
  })
  it('turns a spoken task into a dated Workbench item for the right book', async () => {
    mobile = false
    DATA.searchPeople = [{ id: 'v1', business_id: 'mpg', name: 'Vinay Patel', company: 'Patel Freight' }]
    const host = await render()
    await act(async () => host.querySelector('[aria-label="Say a task"]').click())
    expect(dialog().textContent).toContain('Listening…')
    await act(async () => FakeSpeech.last.say('MPG send Vinay picture of shipping receipt for reimbursement, today'))
    await act(async () => {})
    expect(dialog().textContent).toContain('Heard: “MPG send Vinay picture of shipping receipt for reimbursement, today”')
    expect(document.querySelector('[aria-label="Work item title"]').value).toBe('Send Vinay picture of shipping receipt for reimbursement')
    expect(button(dialog(), 'MPG').getAttribute('aria-pressed')).toBe('true')
    expect(button(dialog(), 'Today').getAttribute('aria-pressed')).toBe('true')
    // The spoken name is offered as a lead link; this one stays a Workbench item.
    expect(button(dialog(), 'Link to Patel Freight · Vinay Patel?')).not.toBe(undefined)
    await act(async () => button(dialog(), 'Add').click())
    const today = new Date()
    const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    expect(writes[0]).toMatchObject({
      table: 'work_items',
      op: 'insert',
      body: { kind: 'custom', business_id: 'mpg', title: 'Send Vinay picture of shipping receipt for reimbursement', due_on: key, contact_id: null },
    })
  })

  it('can save a spoken task as a CRM task once a lead is linked', async () => {
    mobile = false
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'create_task', ok: true }] }, error: null })
    DATA.searchPeople = [{ id: 'v1', business_id: 'mpg', name: 'Vinay Patel', company: 'Patel Freight' }]
    const host = await render()
    await act(async () => host.querySelector('[aria-label="Say a task"]').click())
    await act(async () => FakeSpeech.last.say('MPG send Vinay the receipt tomorrow'))
    await act(async () => {})
    await act(async () => button(dialog(), 'Link to Patel Freight · Vinay Patel?').click())
    await act(async () => button(dialog(), 'Zoho task').click())
    await act(async () => button(dialog(), 'Add').click())
    await act(async () => {})
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'create_task', contact_id: 'v1', payload: { title: 'Send Vinay the receipt' } })
    expect(invoke.mock.calls[0][1].body.payload.due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(writes).toHaveLength(0)
    expect(document.body.textContent).toContain('Task added in Zoho: Send Vinay the receipt')
  })
})
