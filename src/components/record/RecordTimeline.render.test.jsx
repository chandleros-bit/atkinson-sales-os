// @vitest-environment jsdom
// The record page's timeline and command box. The command box must never write
// a stage itself: "move to <stage>" goes through crm-action set_stage.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const sent = []
let reply = { status: 'ok', results: [{ step: 'add_note', ok: true }] }
let gate = null
vi.mock('../../lib/writeback', () => ({
  invokeCrmAction: async (r) => {
    sent.push(r)
    if (gate) await gate
    return reply
  },
}))
const events = []
let insertResult = { data: {}, error: null }
vi.mock('../../lib/contactEvents', async (orig) => ({
  ...(await orig()),
  insertContactEvent: async (row) => {
    events.push(row)
    return insertResult
  },
  moveFollowUpEvent: async (row, opts) => {
    events.push({ moved: row, opts })
    return moveResult
  },
  notifyContactEventsChanged: () => events.push('notified'),
}))
let moveResult = { data: {}, error: null, moved: true }
// Any direct write to contacts would reach this and fail the test.
vi.mock('../../lib/supabase', () => ({
  isDemoMode: false,
  supabase: { from: () => { throw new Error('direct table write') }, functions: { invoke: () => { throw new Error('direct invoke') } } },
}))
let speech = { listening: false, interim: '', error: null, start: vi.fn(), stop: vi.fn() }
let supported = true
vi.mock('../../lib/useSpeech', () => ({ useSpeech: () => speech, speechSupported: () => supported }))
vi.mock('../ContactTasks', () => ({ default: (p) => React.createElement('div', { 'data-tasks-stub': p.tasks.tasks.length, 'data-loading': String(p.tasks.loading) }) }))
vi.mock('../DocsChecklist', () => ({ default: (p) => React.createElement('button', { 'data-docs-stub': true, type: 'button', onClick: p.onChange }, 'Mark received') }))

const { Timeline, CommandBox } = await import('./RecordTimeline')

let host
async function render(el) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(el))
  return host
}
const h = React.createElement
const type = async (el, value) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const btn = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const input = () => document.querySelector('input[aria-label="Add a note or a command"]')

beforeEach(() => {
  document.body.innerHTML = ''
  sent.length = 0
  events.length = 0
  gate = null
  insertResult = { data: {}, error: null }
  moveResult = { data: {}, error: null, moved: true }
  reply = { status: 'ok', results: [{ step: 'add_note', ok: true }] }
  speech = { listening: false, interim: '', error: null, start: vi.fn(), stop: vi.fn() }
  supported = true
})

const rec = (over = {}) => ({
  person: { id: 'c1', name: 'Cj Blackman' },
  reload: () => {},
  failed: [],
  tasks: [{ id: 't1', title: 'Call', due_at: null }],
  activity: [
    { id: 'a1', type: 'text', direction: 'outbound', notes: 'Hi Cj', occurred_at: '2026-12-10T15:00:00Z' },
    { id: 'a2', type: 'text', direction: 'inbound', notes: 'Hello back', occurred_at: '2026-12-10T16:00:00Z' },
    { id: 'a3', type: 'call', direction: 'outbound', notes: 'Talked rates', occurred_at: '2026-12-09T15:00:00Z' },
    { id: 'a4', type: 'note', notes: 'Wants 15 year', occurred_at: '2026-12-08T15:00:00Z' },
  ],
  stageEvents: [{ id: 's1', at: '2026-12-07T15:00:00Z', from_stage: 'Lead', to_stage: 'Processing' }],
  ...over,
})

describe('Timeline', () => {
  it('shows texts as in/out bubbles and calls and notes as rows; sync events hide until asked', async () => {
    const el = await render(h(Timeline, { rec: rec(), biz: 'bay' }))
    const bubbles = [...el.querySelectorAll('[data-item="bubble"]')]
    expect(bubbles.map((b) => b.getAttribute('data-dir')).sort()).toEqual(['in', 'out'])
    expect(el.querySelectorAll('[data-item="row"]').length).toBe(2)
    expect(el.querySelector('[data-item="sync"]')).toBe(null)
    await act(async () => el.querySelector('input[type="checkbox"]').click())
    expect(el.querySelector('[data-item="sync"]').textContent).toContain('Moved from Lead to Processing')
  })

  it('Notes tab shows only notes', async () => {
    const el = await render(h(Timeline, { rec: rec(), biz: 'bay' }))
    await act(async () => btn('Notes').click())
    expect(el.querySelectorAll('[data-item]').length).toBe(1)
    expect(el.textContent).toContain('Wants 15 year')
  })

  it('Tasks tab hands the open tasks to the Tasks list; Files is the docs checklist for Bayway and a pointer for MPG', async () => {
    let el = await render(h(Timeline, { rec: rec(), biz: 'bay' }))
    await act(async () => btn('Tasks').click())
    expect(el.querySelector('[data-tasks-stub]').getAttribute('data-tasks-stub')).toBe('1')
    await act(async () => btn('Files').click())
    expect(el.querySelector('[data-docs-stub]')).not.toBe(null)
    document.body.innerHTML = ''
    el = await render(h(Timeline, { rec: rec(), biz: 'mpg' }))
    await act(async () => btn('Files').click())
    expect(el.querySelector('[data-docs-stub]')).toBe(null)
    expect(el.textContent).toContain('Zoho')
  })

  it('says so when the activity or task read failed, instead of "Nothing logged yet"', async () => {
    const el = await render(h(Timeline, { rec: rec({ activity: [], failed: ['activity', 'tasks'] }), biz: 'bay' }))
    expect(el.textContent).toContain("Couldn't load")
    expect(el.textContent).not.toContain('Nothing logged yet')
    await act(async () => btn('Tasks').click())
    expect(el.querySelector('[data-tasks-stub]')).toBe(null)
    expect(el.textContent).toContain("Couldn't load")
  })
})

const box = (over = {}) => h(CommandBox, { rec: rec(), biz: 'bay', nextTask: { id: 't1', title: 'Call' }, targets: [{ key: 'processing', label: 'Processing' }], limited: false, ...over })
const enter = async () => act(async () => input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))

describe('CommandBox', () => {
  it('plain text is saved as a note and the box clears', async () => {
    await render(box())
    await type(input(), 'Wants a 15 year')
    await enter()
    expect(sent.length).toBe(1)
    expect(sent[0]).toMatchObject({ action: 'add_note', contact_id: 'c1', payload: { body: 'Wants a 15 year' } })
    expect(input().value).toBe('')
  })

  it('a server refusal shows as written and keeps the text', async () => {
    reply = { status: 'refused', error: 'Writes are paused for this book' }
    await render(box())
    await type(input(), 'Wants a 15 year')
    await enter()
    expect(document.body.textContent).toContain('Writes are paused for this book')
    expect(input().value).toBe('Wants a 15 year')
  })

  it('a second Enter while the first is saving does not send twice', async () => {
    let release
    gate = new Promise((r) => (release = r))
    await render(box())
    await type(input(), 'Wants a 15 year')
    await enter()
    await enter()
    await act(async () => click('Send'))
    expect(sent.length).toBe(1)
    await act(async () => release())
    expect(sent.length).toBe(1)
    expect(input().value).toBe('')
  })

  it('"move to Processing" previews, then goes through crm-action set_stage (no direct write)', async () => {
    reply = { status: 'ok', results: [{ step: 'set_stage', ok: true }] }
    await render(box())
    await type(input(), 'move to Processing')
    await enter()
    expect(sent.length).toBe(0)
    expect(document.querySelector('[data-command-preview]').textContent).toContain('Move to Processing')
    await act(async () => btn('Confirm').click())
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ action: 'set_stage', contact_id: 'c1', payload: { target: 'processing' } })
    expect(document.querySelector('[data-command-preview]')).toBe(null)
    expect(input().value).toBe('')
  })

  it('a stage refusal from the server shows verbatim and keeps the command to retry or cancel', async () => {
    const msg = "This lead's FUB stage is Active Client, so it isn't on the board. Set it to Lead in FUB first."
    reply = { status: 'refused', error: msg }
    await render(box())
    await type(input(), 'move to Processing')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(document.body.textContent).toContain(msg)
    expect(input().value).toBe('move to Processing')
    expect(document.querySelector('[data-command-preview]')).not.toBe(null)
  })

  it('Confirm cannot be double-clicked into two writes', async () => {
    let release
    gate = new Promise((r) => (release = r))
    reply = { status: 'ok', results: [{ step: 'set_stage', ok: true }] }
    await render(box())
    await type(input(), 'move to Processing')
    await enter()
    const confirm = btn('Confirm')
    await act(async () => {
      confirm.click()
      confirm.click()
    })
    expect(sent.length).toBe(1)
    await act(async () => release())
  })

  it('the assistant (limited) saves "move to Processing" as a plain note, never a stage move', async () => {
    await render(box({ limited: true }))
    await type(input(), 'move to Processing')
    await enter()
    expect(sent).toHaveLength(1)
    expect(sent[0].action).toBe('add_note')
  })

  it('a task is previewed, then created; a timed one also lands on the calendar', async () => {
    reply = { status: 'ok', results: [{ step: 'create_task', ok: true }] }
    await render(box())
    await type(input(), 'task: call him tomorrow at 10am')
    await enter()
    expect(document.querySelector('[data-command-preview]').textContent).toContain('Add task')
    await act(async () => btn('Confirm').click())
    expect(sent[0]).toMatchObject({ action: 'create_task', contact_id: 'c1' })
    expect(events[0]).toMatchObject({ kind: 'follow_up', contact_id: 'c1', business_id: 'bay' })
    expect(events).toContain('notified')
  })

  it('a time that has passed is "Not saved" and nothing is sent', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 14, 12, 0, 0))
    try {
      await render(box())
      await type(input(), 'task: call him today at 9am')
      await enter()
      await act(async () => btn('Confirm').click())
      expect(document.body.textContent).toContain('Not saved:')
      expect(sent.length).toBe(0)
      expect(events.length).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('says so when the task saved but the calendar entry did not', async () => {
    reply = { status: 'ok', results: [{ step: 'create_task', ok: true }] }
    insertResult = { data: null, error: { message: 'row-level security' } }
    await render(box())
    await type(input(), 'task: call him tomorrow at 10am')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(document.body.textContent).toMatch(/not on the calendar/i)
    expect(document.body.textContent).toContain('row-level security')
    expect(input().value).toBe('')
    expect(document.querySelector('[data-command-preview]')).toBe(null)
  })

  it('an ambiguous command can be saved as a note instead', async () => {
    await render(box())
    await type(input(), 'Call him Friday about the appraisal')
    await enter()
    await act(async () => btn('Save as note instead').click())
    expect(sent[0]).toMatchObject({ action: 'add_note', payload: { body: 'Call him Friday about the appraisal' } })
  })

  it('editing the text drops the preview; Escape cancels it; dictation shows its error', async () => {
    speech = { ...speech, error: 'Microphone access is blocked.' }
    await render(box())
    await type(input(), 'move to Processing')
    await enter()
    expect(document.querySelector('[data-command-preview]')).not.toBe(null)
    await type(input(), 'move to Processing now')
    expect(document.querySelector('[data-command-preview]')).toBe(null)
    expect(document.body.textContent).toContain('Microphone access is blocked.')
    await type(input(), 'move to Processing')
    await enter()
    expect(document.querySelector('[data-command-preview]')).not.toBe(null)
    await act(async () => input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(document.querySelector('[data-command-preview]')).toBe(null)
    expect(sent.length).toBe(0)
  })

  it('Escape that cancels a preview is marked handled (the side panel stays open); with no preview it is not', async () => {
    await render(box())
    await type(input(), 'move to Processing')
    await enter()
    const escape = () => new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    let ev = escape()
    await act(async () => input().dispatchEvent(ev))
    expect(document.querySelector('[data-command-preview]')).toBe(null)
    expect(ev.defaultPrevented).toBe(true)
    ev = escape()
    await act(async () => input().dispatchEvent(ev))
    expect(ev.defaultPrevented).toBe(false)
  })

  it('exposes focus(prefill) and listen() to the phone thumb bar', async () => {
    const ref = React.createRef()
    await render(h(CommandBox, { ref, rec: rec(), biz: 'bay', nextTask: null, targets: [{ key: 'processing', label: 'Processing' }], limited: false }))
    await act(async () => ref.current.focus('Left a voicemail'))
    expect(input().value).toBe('Left a voicemail')
    expect(document.activeElement).toBe(input())
    await type(input(), 'move to Processing')
    await enter()
    expect(document.querySelector('[data-command-preview]')).not.toBe(null)
    await act(async () => ref.current.focus())
    expect(document.querySelector('[data-command-preview]')).not.toBe(null)
    await act(async () => ref.current.focus('Another note'))
    expect(document.querySelector('[data-command-preview]')).toBe(null)
    ref.current.listen()
    expect(speech.start).toHaveBeenCalled()
  })
})
describe('CommandBox, more commands and state', () => {
  it('a reschedule sends push_task for the next task', async () => {
    reply = { status: 'ok', results: [{ step: 'push_task', ok: true }] }
    await render(box({ nextTask: { id: 't9', title: 'Lock call' } }))
    await type(input(), 'push the lock call to tomorrow')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(sent[0]).toMatchObject({ action: 'push_task', task_id: 't9' })
  })

  it('a timed reschedule moves the task\'s calendar entry, never inserts a second', async () => {
    reply = { status: 'ok', results: [{ step: 'push_task', ok: true }] }
    await render(box({ nextTask: { id: 't9', title: 'Lock call' } }))
    await type(input(), 'push the lock call to tomorrow at 10am')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(sent[0]).toMatchObject({ action: 'push_task', task_id: 't9' })
    expect(events[0]).toMatchObject({ moved: { kind: 'follow_up', contact_id: 'c1', note: 'Lock call' } })
    expect(events.filter((e) => e.kind === 'follow_up')).toHaveLength(0)
    expect(events).toContain('notified')
  })

  it('a timed reschedule tells the mover the task\'s due date, so it picks this task\'s entry', async () => {
    reply = { status: 'ok', results: [{ step: 'push_task', ok: true }] }
    await render(box({ nextTask: { id: 't9', title: 'Lock call', dueAt: '2026-12-15T00:00:00Z' } }))
    await type(input(), 'push the lock call to tomorrow at 10am')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(events[0].opts).toEqual({ dueAt: '2026-12-15T00:00:00Z' })
  })

  it('a timed reschedule whose move failed says it is not on the calendar', async () => {
    reply = { status: 'ok', results: [{ step: 'push_task', ok: true }] }
    moveResult = { data: null, error: { message: 'row-level security' }, moved: false }
    await render(box({ nextTask: { id: 't9', title: 'Lock call' } }))
    await type(input(), 'push the lock call to tomorrow at 10am')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(document.body.textContent).toMatch(/not on the calendar: row-level security/i)
    expect(document.body.textContent).not.toMatch(/added to the calendar/i)
  })

  it('a timed reschedule with no entry to move says it was added', async () => {
    reply = { status: 'ok', results: [{ step: 'push_task', ok: true }] }
    moveResult = { data: {}, error: null, moved: false }
    await render(box({ nextTask: { id: 't9', title: 'Lock call' } }))
    await type(input(), 'push the lock call to tomorrow at 10am')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(events[0]).toHaveProperty('moved')
    expect(document.body.textContent).toMatch(/added to the calendar/i)
  })

  it('a timed task still inserts a new calendar entry', async () => {
    reply = { status: 'ok', results: [{ step: 'create_task', ok: true }] }
    await render(box({ nextTask: { id: 't9', title: 'Lock call' } }))
    await type(input(), 'task: call him tomorrow at 10am')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(events[0]).toMatchObject({ kind: 'follow_up' })
    expect(events.some((e) => e.moved)).toBe(false)
  })

  it('with no next task, a reschedule becomes a new task', async () => {
    reply = { status: 'ok', results: [{ step: 'create_task', ok: true }] }
    await render(box({ nextTask: null }))
    await type(input(), 'push the lock call to tomorrow')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(sent[0]).toMatchObject({ action: 'create_task', contact_id: 'c1' })
  })

  it('a temperature command is set_temperature', async () => {
    reply = { status: 'ok', results: [{ step: 'set_temperature', ok: true }] }
    await render(box())
    await type(input(), 'hot')
    await enter()
    await act(async () => btn('Confirm').click())
    expect(sent[0]).toMatchObject({ action: 'set_temperature', contact_id: 'c1', payload: { temperature: 'hot' } })
  })

  it('a preview and typed text do not follow you to another contact', async () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => root.render(box()))
    await type(input(), 'move to Processing')
    await enter()
    expect(document.querySelector('[data-command-preview]')).not.toBe(null)
    await act(async () => root.render(box({ rec: rec({ person: { id: 'c2', name: 'Other' } }) })))
    expect(document.querySelector('[data-command-preview]')).toBe(null)
    expect(input().value).toBe('')
  })

  it('a preview is dropped when the next task changes', async () => {
    host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    const r = rec()
    await act(async () => root.render(box({ rec: r, nextTask: { id: 't1', title: 'Call' } })))
    await type(input(), 'push the call to tomorrow')
    await enter()
    expect(document.querySelector('[data-command-preview]')).not.toBe(null)
    await act(async () => root.render(box({ rec: r, nextTask: { id: 't2', title: 'Other' } })))
    expect(document.querySelector('[data-command-preview]')).toBe(null)
  })

  it('hides the Mic when dictation is not supported; the Mic label starts with its visible text', async () => {
    await render(box())
    expect(document.querySelector('button[aria-label^="Mic"]')).not.toBe(null)
    document.body.innerHTML = ''
    supported = false
    await render(box())
    expect(btn('Mic')).toBeUndefined()
  })

  it('keeps one status region mounted and fills its text', async () => {
    await render(box())
    const region = document.querySelector('[role="status"]')
    expect(region).not.toBe(null)
    expect(region.textContent).toBe('')
    await type(input(), 'a note')
    await enter()
    expect(document.querySelector('[role="status"]')).toBe(region)
    expect(region.textContent).not.toBe('')
  })
})

describe('CommandBox, late results and dictation', () => {
  it('a save that finishes after switching contacts leaves the new contact\'s box and message alone', async () => {
    let release
    gate = new Promise((r) => (release = r))
    host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    await act(async () => root.render(box()))
    await type(input(), 'note for A')
    await enter()
    await act(async () => root.render(box({ rec: rec({ person: { id: 'c2', name: 'Other' } }) })))
    await type(input(), 'typing for B')
    await act(async () => release())
    expect(input().value).toBe('typing for B')
    expect(document.querySelector('[role="status"]').textContent).toBe('')
  })

  it('shows the dictation error in the status region, in the error colour', async () => {
    speech = { ...speech, error: 'Microphone access is blocked.' }
    await render(box())
    const region = document.querySelector('[role="status"]')
    expect(region.textContent).toBe('Microphone access is blocked.')
    expect(region.className).toContain('text-neg-ink')
    expect(document.querySelectorAll('[role="alert"]').length).toBe(0)
  })

  it('listen() does nothing when dictation is not supported', async () => {
    supported = false
    const ref = React.createRef()
    await render(h(CommandBox, { ref, rec: rec(), biz: 'bay', nextTask: null, targets: [], limited: false }))
    ref.current.listen()
    expect(speech.start).not.toHaveBeenCalled()
  })
})

describe('Timeline tabs', () => {
  it('the tabs control a labelled panel and the arrow keys move between them', async () => {
    const el = await render(h(Timeline, { rec: rec(), biz: 'bay' }))
    const tabs = [...el.querySelectorAll('[role="tab"]')]
    const panel = el.querySelector('[role="tabpanel"]')
    expect(tabs[0].getAttribute('aria-controls')).toBe(panel.id)
    expect(panel.getAttribute('aria-labelledby')).toBe(tabs[0].id)
    await act(async () => tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
    expect(tabs[1].getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(tabs[1])
    expect(el.querySelector('[role="tabpanel"]').getAttribute('aria-labelledby')).toBe(tabs[1].id)
    await act(async () => tabs[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
    await act(async () => tabs[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })))
    expect(tabs[3].getAttribute('aria-selected')).toBe('true')
  })
})

function click(text) {
  btn(text).click()
}

describe('Timeline Files tab', () => {
  const filesTab = (el) => [...el.querySelectorAll('[role="tab"]')].find((t) => t.textContent === 'Files')
  it('a doc change in Files runs onDocsChange (the page reloads the record and its docs block)', async () => {
    const onDocsChange = vi.fn()
    const reload = vi.fn()
    const el = await render(h(Timeline, { rec: rec({ reload }), biz: 'bay', onDocsChange }))
    await act(async () => filesTab(el).click())
    await act(async () => el.querySelector('[data-docs-stub]').click())
    expect(onDocsChange).toHaveBeenCalledTimes(1)
    expect(reload).not.toHaveBeenCalled()
  })
  it('without onDocsChange a doc change reloads the record', async () => {
    const reload = vi.fn()
    const el = await render(h(Timeline, { rec: rec({ reload }), biz: 'bay' }))
    await act(async () => filesTab(el).click())
    await act(async () => el.querySelector('[data-docs-stub]').click())
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
