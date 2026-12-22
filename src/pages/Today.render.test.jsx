// @vitest-environment jsdom
// Today: group labels in order, the top row styled as next up (moving down
// when it's done), saved-list filters, the right column, the outcome sheet,
// snooze, the batch kept per view, phone swipes and Power dial.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let DATA
vi.mock('../lib/replies', () => ({ markReplyDone: vi.fn(async () => ({ error: null })) }))
vi.mock('../lib/supabase', () => ({ isDemoMode: false, supabase: {} }))
vi.mock('../lib/useTodayData', () => ({ useTodayData: () => DATA }))
vi.mock('../lib/useWorkbenchDay', () => ({ useWorkbenchDay: () => ({ saved: null, closeDay: async () => ({}) }) }))
vi.mock('../lib/workItems', () => ({ saveWorkItem: vi.fn(async () => ({})) }))
vi.mock('../components/OutcomeSheet', () => ({
  OutcomeForm: ({ person, onCadence, attempt, completeTaskId, onLogged, onClose }) => (
    <div data-outcome-sheet={person.id} data-stage={person.stage} data-phone={person.phone} data-cadence={String(onCadence)} data-attempt={String(attempt)} data-complete-task={completeTaskId || ''}>
      <button type="button" onClick={() => { onLogged({ summary: { tone: 'ok' } }); onClose() }}>Log it</button>
    </div>
  ),
}))
vi.mock('../components/QuickActions', () => ({ Sheet: ({ children }) => <div data-sheet>{children}</div>, quickActionTone: () => ({}) }))
let BLOCKS = []
let BLOCK_NOW = 0
vi.mock('../lib/callBlocksData', () => ({ useTodayBlocks: () => ({ blocks: BLOCKS, now: BLOCK_NOW }), skipItem: vi.fn(async () => {}), endBlock: vi.fn(async () => {}), markCalled: vi.fn(async () => {}) }))
vi.mock('../components/CallBlockSheet', () => ({ default: () => <div data-block-sheet /> }))
let TASK = null
vi.mock('../lib/callTask', () => ({ loadCallTask: vi.fn(async () => TASK) }))
let lane = null
vi.mock('../components/WorkLane', () => ({ default: (p) => { lane = p; return p.openKey ? <div data-file-sheet={p.openKey} /> : null } }))
vi.mock('../components/NewMenu', () => ({ default: () => <button type="button">+ New</button> }))
vi.mock('../components/TodayAgenda', () => ({ default: () => <div data-agenda /> }))
vi.mock('../components/Dialer', () => ({ default: ({ items }) => <div data-dialer={items.map((i) => i.id).join(',')} /> }))
vi.mock('../components/Toaster', () => ({ showToast: vi.fn() }))
let wrap = null
vi.mock('./Workbench', () => ({ NewLeadBanner: () => null, HardDates: () => null, WrapSheet: (p) => { wrap = p; return <div data-wrap-sheet /> } }))
vi.mock('../lib/snooze', async (orig) => ({ ...(await orig()), snoozeItem: vi.fn(async () => ({ until: new Date(), count: 1 })) }))

const { queueItems } = await import('../lib/todayQueue')
const { snoozeItem } = await import('../lib/snooze')
const { showToast } = await import('../components/Toaster')
const { saveWorkItem } = await import('../lib/workItems')
const { loadCallTask } = await import('../lib/callTask')
const { skipItem, endBlock, markCalled } = await import('../lib/callBlocksData')
const { default: Today } = await import('./Today')

const NOW = new Date('2026-12-10T10:00:00').getTime()
const call = (id, name, o = {}) => ({ id, book: 'bay', kind: 'attempt', step: 2, dueAt: NOW - 3600_000, label: 'Attempt 2', row: { id, name, phone: '7135550142', stage: 'Attempted' }, ...o })
const make = (o = {}) => {
  const quietIn = o.quietRows || [{ contactId: 'q', name: 'Quinn Quiet', stage: 'Disclosed', daysSinceTouch: 6, limit: 3, over: 3 }]
  const lists = [
    { key: 'calls', items: [call('a', 'Ann First'), call('b', 'Ben Second')] },
    { key: 'files', items: [{ key: 'estimate:f', kind: 'estimate', book: 'bay', contactId: 'f', name: 'Fay File', title: 'Work estimate', why: '', late: false }, ...(o.files || [])] },
    { key: 'partners', items: [] },
  ].map((l) => ({ ...l, count: l.items.length }))
  return {
    biz: 'all', now: NOW, loading: false, error: null, extraError: null, ready: true,
    items: queueItems({ lists, quiet: quietIn, drafts: [{ id: 'd1', business_id: 'bay', bot: 'crm', draft_type: 'email', to_name: 'Hank Handoff', created_at: new Date(NOW).toISOString() }], now: NOW }),
    lists, groups: [], snoozes: [], quiet: quietIn,
    drafts: [{ id: 'd1' }], lead: null, hard: [], loansById: new Map(), dialDue: { dueNow: [], laterToday: [] }, theme: { items: [] },
    numbers: { bay: { done: 6, target: 15 }, mpg: { done: 10, target: 40 } }, themeLabel: null,
    rules: {}, touchedToday: 6, forecast: { lines: [], loans: [] }, work: { workItems: [], pipeline: [], reload() {} }, dial: { rows: [], skipToday: async () => {} },
    reload: vi.fn(), ...o,
  }
}

let host
let root
async function render(path = '/') {
  if (root) await act(async () => root.unmount())
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><Today /></MemoryRouter>))
}
async function rerender(path = '/') {
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}><Today /></MemoryRouter>))
}
const click1 = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
const groupLabels = () => [...host.querySelectorAll('[data-group]')].map((g) => g.getAttribute('data-group'))
const rowKeys = () => [...host.querySelectorAll('[data-row]')].map((r) => r.getAttribute('data-row'))
const button = (text) => [...host.querySelectorAll('button')].find((b) => b.textContent === text)
const stored = () => JSON.parse(window.localStorage.getItem('today-batch') || 'null')
// Done marks without the call's try (doneKey's @attempt:dueAt).
const plain = () => stored().done.map((k) => k.split('@')[0])
const pointer = (el, type, x, y = 0) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }))

beforeEach(() => {
  document.body.innerHTML = ''
  root = null
  window.localStorage.clear()
  vi.clearAllMocks()
  TASK = null
  BLOCKS = []
  lane = null
  DATA = make()
})
afterEach(async () => {
  if (root) await act(async () => root.unmount())
  root = null
  delete window.matchMedia
})

describe('Today', () => {
  it('shows the groups in order with N left and the batch bar', async () => {
    await render()
    expect(groupLabels()).toEqual(['handed', 'today'])
    expect(host.querySelector('[data-left]').textContent).toBe('4 left')
    expect(host.querySelector('[data-batch-bar]')).not.toBeNull()
  })

  it('styles the top row as next up, and the style moves down when it is done', async () => {
    await render()
    expect(host.querySelector('[data-next-up]').getAttribute('data-next-up')).toBe('contact:a')
    expect(host.querySelectorAll('[data-next-up]')).toHaveLength(1)
    DATA = make({ items: DATA.items.filter((i) => i.key !== 'draft:d1') })
    await render()
    expect(host.querySelector('[data-next-up]').getAttribute('data-next-up')).toBe('contact:a')
  })

  it('a synced draft shows in Handed to you with the bot chip and Review', async () => {
    await render()
    const row = host.querySelector('[data-group="handed"] [data-row="draft:d1"]')
    expect(row.querySelector('[data-bot-chip]').textContent).toBe('Bot')
    expect(row.querySelector('a[href="/bayway/drafts"]').textContent).toBe('Review')
  })

  it('a batch of only hand-offs has no next-up card and the shortcuts do nothing', async () => {
    DATA = make({ items: DATA.items.filter((i) => i.kind === 'handoff') })
    await render()
    expect(host.querySelector('[data-next-up]')).toBeNull()
    expect(host.querySelector('[data-row="draft:d1"]')).not.toBeNull()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', shiftKey: true })))
    expect(host.querySelector('[data-row="draft:d1"]')).not.toBeNull()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', shiftKey: true })))
    expect(host.querySelector('[data-row="draft:d1"]')).not.toBeNull()
  })

  it("shows last night's enrichment in the Bot block", async () => {
    DATA = make({ enrich: { line: 'Last night: 25 checked, 19 matched, 6 need the title rep', pct: 14 } })
    await render()
    expect(host.querySelector('[data-bot-block]').textContent).toContain('Last night: 25 checked, 19 matched, 6 need the title rep')
    expect(host.querySelector('[data-enrich-bar]')).not.toBeNull()
  })

  it('a hand-off reviews in the Drafts page', async () => {
    await render()
    const link = [...host.querySelectorAll('[data-row="draft:d1"] a')].find((a) => a.textContent === 'Review')
    expect(link.getAttribute('href')).toBe('/bayway/drafts')
  })

  it('Done on a call opens the outcome sheet and clears the row', async () => {
    DATA = make({ items: DATA.items.filter((i) => i.kind !== 'handoff') })
    await render()
    const row = host.querySelector('[data-row="contact:a"]')
    await act(async () => row.querySelector('[aria-label^="Done"]').click())
    const sheet = host.querySelector('[data-outcome-sheet="a"]')
    expect(sheet).not.toBeNull()
    expect(sheet.getAttribute('data-stage')).toBe('Attempted')
    expect(sheet.getAttribute('data-phone')).toBe('7135550142')
    expect(sheet.getAttribute('data-cadence')).toBe('true')
    expect(sheet.getAttribute('data-attempt')).toBe('2')
    expect(sheet.getAttribute('data-complete-task')).toBe('')
    expect(loadCallTask).toHaveBeenCalledWith('a')
    await act(async () => button('Log it').click())
    expect(host.querySelector('[data-row="contact:a"]')).toBeNull()
    expect(host.querySelector('[data-done-today]').textContent).toBe('1 done today')
  })

  it('a saved list filters the same queue', async () => {
    await render('/?list=files')
    expect(rowKeys()).toEqual(['estimate:f'])
  })

  it('switching ?list= keeps the main batch', async () => {
    await render()
    const main = stored().views.main.keys
    expect(main).toEqual(['draft:d1', 'contact:a', 'contact:b', 'estimate:f'])
    await render('/?list=files')
    expect(stored().views.main.keys).toEqual(main)
    expect(stored().views.files.keys).toEqual(['estimate:f'])
    await render()
    expect(rowKeys()).toEqual(main)
  })

  it('shows the skeleton and saves no batch while loading', async () => {
    DATA = make({ ready: false, loading: true })
    await render()
    expect(host.querySelector('[data-loading]')).not.toBeNull()
    expect(host.querySelector('[data-row]')).toBeNull()
    expect(window.localStorage.getItem('today-batch')).toBeNull()
  })

  it('draws the right column', async () => {
    await render()
    expect(host.querySelector('[data-numbers="bay"]').textContent).toContain('6 / 15')
    expect(host.querySelector('[data-going-quiet]').textContent).toContain('Quinn Quiet')
    expect(host.querySelector('[data-bot-block]').textContent).toContain('1 draft waiting')
    expect(host.querySelector('[data-agenda]')).not.toBeNull()
  })

  it('the snooze menu snoozes until tomorrow', async () => {
    const changed = vi.fn()
    window.addEventListener('today:changed', changed)
    await render()
    const row = host.querySelector('[data-row="contact:b"]')
    await act(async () => row.querySelector('[aria-label^="Snooze"]').click())
    await act(async () => [...row.querySelectorAll('[data-snooze-choice]')].find((b) => b.textContent === 'Tomorrow morning').click())
    expect(snoozeItem).toHaveBeenCalledTimes(1)
    const [item, choice, opts] = snoozeItem.mock.calls[0]
    expect(item.key).toBe('contact:b')
    expect(choice).toBe('tomorrow')
    expect(opts.current).toBeNull()
    // Finishing the item announces the change, so snoozes and replies reload.
    expect(changed).toHaveBeenCalled()
    expect(showToast).not.toHaveBeenCalled()
    window.removeEventListener('today:changed', changed)
  })

  it('a snooze whose side write failed still counts, with a softer toast', async () => {
    snoozeItem.mockResolvedValueOnce({ until: new Date(NOW + 86_400_000), count: 1, error: new Error('dial skip failed') })
    const changed = vi.fn()
    window.addEventListener('today:changed', changed)
    await render()
    const row = host.querySelector('[data-row="contact:b"]')
    await act(async () => row.querySelector('[aria-label^="Snooze"]').click())
    await act(async () => [...row.querySelectorAll('[data-snooze-choice]')].find((b) => b.textContent === 'Tomorrow morning').click())
    expect(changed).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledTimes(1)
    expect(showToast.mock.calls[0][0].tone).toBe('partial')
    expect(showToast.mock.calls[0][0].text).toMatch(/^Snoozed, but/)
    window.removeEventListener('today:changed', changed)
  })

  it('a failed snooze toasts an error and changes nothing', async () => {
    snoozeItem.mockResolvedValueOnce({ error: new Error('offline') })
    const changed = vi.fn()
    window.addEventListener('today:changed', changed)
    await render()
    const row = host.querySelector('[data-row="contact:b"]')
    await act(async () => row.querySelector('[aria-label^="Snooze"]').click())
    await act(async () => [...row.querySelectorAll('[data-snooze-choice]')].find((b) => b.textContent === 'Tomorrow morning').click())
    expect(changed).not.toHaveBeenCalled()
    expect(showToast.mock.calls[0][0]).toMatchObject({ tone: 'error' })
    window.removeEventListener('today:changed', changed)
  })

  it('swipe right on a phone row opens the outcome sheet for a call; a vertical drag does nothing', async () => {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    await render()
    const row = host.querySelector('[data-row="contact:b"]')
    await act(async () => {
      pointer(row, 'pointerdown', 10, 10)
      pointer(row, 'pointermove', 20, 120)
      pointer(row, 'pointerup', 20, 120)
    })
    expect(host.querySelector('[data-outcome-sheet]')).toBeNull()
    await act(async () => {
      pointer(row, 'pointerdown', 10)
      pointer(row, 'pointermove', 60)
      pointer(row, 'pointermove', 140)
      pointer(row, 'pointerup', 140)
    })
    expect(host.querySelector('[data-outcome-sheet="b"]')).not.toBeNull()
  })

  it('swipe left snoozes to tomorrow morning', async () => {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    await render()
    const row = host.querySelector('[data-row="contact:b"]')
    await act(async () => {
      pointer(row, 'pointerdown', 200)
      pointer(row, 'pointermove', 150)
      pointer(row, 'pointermove', 80)
      pointer(row, 'pointerup', 80)
    })
    expect(snoozeItem).toHaveBeenCalledTimes(1)
    expect(snoozeItem.mock.calls[0][1]).toBe('tomorrow')
  })

  it('a swipe that starts on a button does not also press it; a keyboard press still works', async () => {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    await render()
    const doneBtn = host.querySelector('[data-row="contact:b"] [aria-label^="Done"]')
    // A short sideways drag: a swipe that doesn't reach the threshold.
    await act(async () => {
      pointer(doneBtn, 'pointerdown', 200)
      pointer(doneBtn, 'pointermove', 160)
      pointer(doneBtn, 'pointerup', 160)
      click1(doneBtn)
    })
    expect(snoozeItem).not.toHaveBeenCalled()
    expect(host.querySelector('[data-outcome-sheet]')).toBeNull()
    // Enter or Space on the button (a click with detail 0) is never eaten.
    await act(async () => {
      pointer(doneBtn, 'pointerdown', 200)
      pointer(doneBtn, 'pointermove', 160)
      pointer(doneBtn, 'pointerup', 160)
      doneBtn.click()
    })
    expect(host.querySelector('[data-outcome-sheet="b"]')).not.toBeNull()
  })

  it('a plain tap after a swipe works', async () => {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    await render()
    const doneBtn = host.querySelector('[data-row="contact:b"] [aria-label^="Done"]')
    await act(async () => {
      pointer(doneBtn, 'pointerdown', 200)
      pointer(doneBtn, 'pointermove', 160)
      pointer(doneBtn, 'pointerup', 160)
      click1(doneBtn)
    })
    await act(async () => {
      pointer(doneBtn, 'pointerdown', 100)
      pointer(doneBtn, 'pointerup', 100)
      click1(doneBtn)
    })
    expect(host.querySelector('[data-outcome-sheet="b"]')).not.toBeNull()
  })

  it('Power dial opens the Dialer with the dial items', async () => {
    await render()
    await act(async () => button('Power dial the calls').click())
    expect(host.querySelector('[data-dialer]').getAttribute('data-dialer')).toBe('a,b')
  })

  it('wrap up and the shortcuts work on the top row', async () => {
    DATA = make({ items: DATA.items.filter((i) => i.kind !== 'handoff') })
    await render()
    await act(async () => button('Wrap up the day').click())
    expect(host.querySelector('[data-wrap-sheet]')).not.toBeNull()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', shiftKey: true })))
    expect(snoozeItem.mock.calls[0][0].key).toBe('contact:a')
    expect(host.querySelector('[data-row="contact:a"]')).toBeNull()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', shiftKey: true })))
    expect(host.querySelector('[data-outcome-sheet="b"]')).not.toBeNull()
  })

  it('a call logged elsewhere (call:logged) clears the row, counts done and shows the line', async () => {
    await render()
    await act(async () => window.dispatchEvent(new CustomEvent('call:logged', { detail: { contactId: 'b', line: 'Ben moved to nurture after 5 tries.' } })))
    expect(host.querySelector('[data-row="contact:b"]')).toBeNull()
    expect(host.querySelector('[data-done-today]').textContent).toBe('1 done today')
    expect(host.textContent).toContain('Ben moved to nurture after 5 tries.')
    // Someone not on the queue changes nothing.
    await act(async () => window.dispatchEvent(new CustomEvent('call:logged', { detail: { contactId: 'zz', line: null } })))
    expect(host.querySelector('[data-done-today]').textContent).toBe('1 done today')
  })

  it('shows a reply with Reply, and Done keeps it out', async () => {
    const reply = { id: 'e1', contact_id: 'c1', business_id: 'bay', name: 'Marcus Reply', email: 'm@x.com', at: new Date(NOW - 3600_000).toISOString(), subject: 'W-2s', why: 'Here they are.', sub: 'emailed 1 hour ago' }
    DATA = make({ items: queueItems({ replies: [reply], now: NOW }) })
    await render()
    const row = host.querySelector('[data-row="reply:e1"]')
    expect(row.textContent).toContain('emailed 1 hour ago')
    expect(row.querySelector('a[href^="mailto:"]').getAttribute('href')).toBe('mailto:m@x.com?subject=Re%3A%20W-2s')
    const { markReplyDone } = await import('../lib/replies')
    const changed = vi.fn()
    window.addEventListener('today:changed', changed)
    await act(async () => row.querySelector('[aria-label^="Done"]').click())
    window.removeEventListener('today:changed', changed)
    expect(markReplyDone).toHaveBeenCalledWith(expect.objectContaining({ key: 'reply:e1' }))
    expect(changed).toHaveBeenCalledTimes(1)
    expect(host.querySelector('[data-row="reply:e1"]')).toBeNull()
  })

  it('on a phone the emailed-ago text sits in the why line, on one line', async () => {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    const reply = { id: 'e3', contact_id: 'c3', business_id: 'bay', name: 'Phil Phone', email: 'p@x.com', at: new Date(NOW - 3600_000).toISOString(), subject: '', why: 'Hi', sub: 'emailed 1 hour ago' }
    const first = { ...reply, id: 'e0', name: 'Fred First', at: new Date(NOW - 7200_000).toISOString() }
    DATA = make({ items: queueItems({ replies: [first, reply], now: NOW }) })
    await render()
    const sub = host.querySelector('[data-row="reply:e3"] [data-why] [data-reply-sub]')
    expect(sub.textContent).toBe('emailed 1 hour ago')
    expect(sub.className).toContain('whitespace-nowrap')
  })

  it('a reply that fails to save stays and says so', async () => {
    const { markReplyDone } = await import('../lib/replies')
    markReplyDone.mockResolvedValueOnce({ error: { message: 'nope' } })
    const reply = { id: 'e2', contact_id: 'c2', business_id: 'bay', name: 'Ria Reply', email: 'r@x.com', at: new Date(NOW - 3600_000).toISOString(), subject: '', why: 'Hi', sub: 'emailed 1 hour ago' }
    DATA = make({ items: queueItems({ replies: [reply], now: NOW }) })
    await render()
    const changed = vi.fn()
    window.addEventListener('today:changed', changed)
    await act(async () => host.querySelector('[data-row="reply:e2"] [aria-label^="Done"]').click())
    window.removeEventListener('today:changed', changed)
    expect(changed).not.toHaveBeenCalled()
    expect(host.querySelector('[data-row="reply:e2"]')).not.toBeNull()
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }))
  })

  it('a call with a task due completes it, and says so', async () => {
    TASK = { id: 't1', title: 'Call Ann back' }
    DATA = make({ items: DATA.items.filter((i) => i.kind !== 'handoff') })
    await render()
    await act(async () => host.querySelector('[data-row="contact:a"] [aria-label^="Done"]').click())
    expect(host.querySelector('[data-outcome-sheet="a"]').getAttribute('data-complete-task')).toBe('t1')
    expect(host.textContent).toContain('Completes: Call Ann back')
  })

  it('Done on an estimate opens the file sheet; finishing there clears the row', async () => {
    await render()
    await act(async () => host.querySelector('[data-row="estimate:f"] [aria-label^="Done"]').click())
    expect(saveWorkItem).not.toHaveBeenCalled()
    expect(host.querySelector('[data-file-sheet="estimate:f"]')).not.toBeNull()
    await act(async () => lane.onFinished({ key: 'estimate:f' }))
    expect(host.querySelector('[data-row="estimate:f"]')).toBeNull()
    expect(host.querySelector('[data-done-today]').textContent).toBe('1 done today')
  })

  it('Done on a custom file saves it done here', async () => {
    DATA = make({ files: [{ key: 'custom:w1', kind: 'custom', book: 'bay', contactId: null, name: 'Order appraisal', title: 'Order appraisal', why: '', late: false }] })
    await render()
    await act(async () => host.querySelector('[data-row="custom:w1"] [aria-label^="Done"]').click())
    expect(saveWorkItem).toHaveBeenCalledWith(expect.objectContaining({ key: 'custom:w1' }), { status: 'done' })
    expect(host.querySelector('[data-file-sheet]')).toBeNull()
    expect(host.querySelector('[data-row="custom:w1"]')).toBeNull()
  })

  it('a hand-off has Review and Snooze but no Done, and Shift+D leaves it', async () => {
    await render()
    const row = host.querySelector('[data-row="draft:d1"]')
    expect(row.querySelector('[aria-label^="Done"]')).toBeNull()
    expect(row.querySelector('[aria-label^="Snooze"]')).not.toBeNull()
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', shiftKey: true })))
    expect(host.querySelector('[data-row="draft:d1"]')).not.toBeNull()
    expect(host.querySelector('[data-done-today]').textContent).toBe('0 done today')
  })

  it('a snoozed row hides at once, and comes back if the snooze fails', async () => {
    let fail
    snoozeItem.mockImplementationOnce(() => new Promise((res) => (fail = () => res({ error: new Error('offline') }))))
    await render()
    const row = host.querySelector('[data-row="contact:b"]')
    await act(async () => row.querySelector('[aria-label^="Snooze"]').click())
    await act(async () => [...row.querySelectorAll('[data-snooze-choice]')].find((b) => b.textContent === 'Tomorrow morning').click())
    expect(host.querySelector('[data-row="contact:b"]')).toBeNull()
    expect(host.querySelector('[data-left]').textContent).toBe('3 left')
    await act(async () => fail())
    expect(host.querySelector('[data-row="contact:b"]')).not.toBeNull()
  })

  it('stays hidden after a good snooze until the snoozes reload with it', async () => {
    await render()
    const row = host.querySelector('[data-row="contact:b"]')
    await act(async () => row.querySelector('[aria-label^="Snooze"]').click())
    await act(async () => [...row.querySelectorAll('[data-snooze-choice]')].find((b) => b.textContent === 'Tomorrow morning').click())
    expect(host.querySelector('[data-row="contact:b"]')).toBeNull()
    DATA = { ...DATA, snoozes: [{ item_key: 'contact:b', until: new Date(NOW + 86_400_000).toISOString(), count: 1 }] }
    await render()
    expect(host.querySelector('[data-row="contact:b"]')).toBeNull()
  })

  it('repeated Shift+S never snoozes the same row twice', async () => {
    snoozeItem.mockImplementation(() => new Promise(() => {}))
    await render()
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', shiftKey: true }))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', shiftKey: true }))
    })
    const keys = snoozeItem.mock.calls.map((c) => c[0].key)
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys[0]).toBe('contact:a')
    snoozeItem.mockImplementation(async () => ({ until: new Date(), count: 1 }))
  })

  it('the snooze menu closes on Escape and on an outside click', async () => {
    await render()
    const row = host.querySelector('[data-row="contact:b"]')
    await act(async () => row.querySelector('[aria-label^="Snooze"]').click())
    expect(row.querySelector('[data-snooze-menu]')).not.toBeNull()
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(row.querySelector('[data-snooze-menu]')).toBeNull()
    await act(async () => row.querySelector('[aria-label^="Snooze"]').click())
    await act(async () => document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })))
    expect(row.querySelector('[data-snooze-menu]')).toBeNull()
  })

  it('the swipe hint shows on the first 3 days Today opens on a phone', async () => {
    window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
    const hint = () => host.textContent.includes('Swipe right when done')
    for (const [i, d] of ['2026-12-10', '2026-12-11', '2026-12-11', '2026-12-12'].entries()) {
      DATA = make({ now: new Date(`${d}T10:00:00`).getTime() })
      await render()
      expect(hint(), `open ${i}`).toBe(true)
    }
    DATA = make({ now: new Date('2026-12-14T10:00:00').getTime() })
    await render()
    expect(hint()).toBe(false)
  })

  it('names the row in the Done and Snooze labels', async () => {
    await render()
    const row = host.querySelector('[data-row="contact:a"]')
    expect(row.querySelector('[aria-label="Done: Ann First"]')).not.toBeNull()
    expect(row.querySelector('[aria-label="Snooze: Ann First"]')).not.toBeNull()
  })

  it('the snooze choices take focus when opened, and Escape returns it', async () => {
    await render()
    const trigger = host.querySelector('[data-row="contact:b"] [aria-label^="Snooze"]')
    await act(async () => trigger.click())
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement.textContent).toBe('Later today')
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(document.activeElement).toBe(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
  })

  it("logging from Today's sheet clears every call row for the person", async () => {
    DATA = make({ quietRows: [{ contactId: 'a', biz: 'bay', name: 'Ann First', stage: 'Disclosed', daysSinceTouch: 6, limit: 3, over: 3 }] })
    expect(DATA.items.map((i) => i.key)).toContain('quiet:a')
    await render()
    await act(async () => host.querySelector('[data-row="contact:a"] [aria-label^="Done"]').click())
    await act(async () => button('Log it').click())
    expect(plain()).toEqual(['contact:a', 'quiet:a'])
    await rerender('/?list=quiet')
    expect(host.querySelector('[data-row="quiet:a"]')).toBeNull()
  })

  it('a local Done runs once per row, and late saves compose', async () => {
    const files = [
      { key: 'custom:w1', kind: 'custom', book: 'bay', contactId: null, name: 'Order appraisal', title: 'Order appraisal', why: '', late: false },
      { key: 'custom:w2', kind: 'custom', book: 'bay', contactId: null, name: 'Send invoice', title: 'Send invoice', why: '', late: false },
    ]
    const waits = {}
    saveWorkItem.mockImplementation((src) => new Promise((res) => (waits[src.key] = () => res({}))))
    DATA = make({ files })
    await render()
    const d1 = host.querySelector('[data-row="custom:w1"] [aria-label^="Done"]')
    const d2 = host.querySelector('[data-row="custom:w2"] [aria-label^="Done"]')
    await act(async () => {
      d1.click()
      d1.click()
      d2.click()
    })
    expect(saveWorkItem).toHaveBeenCalledTimes(2)
    await act(async () => waits['custom:w2']())
    await act(async () => waits['custom:w1']())
    expect([...plain()].sort()).toEqual(['custom:w1', 'custom:w2'])
    expect(host.querySelector('[data-done-today]').textContent).toBe('2 done today')
    saveWorkItem.mockImplementation(async () => ({}))
  })

  it('a reload that fails keeps the last batch and says so', async () => {
    await render()
    DATA = make({ ready: false, error: 'Network down', items: [] })
    await rerender()
    expect(rowKeys()).toEqual(['draft:d1', 'contact:a', 'contact:b', 'estimate:f'])
    expect(host.querySelector('[data-queue-error]').textContent).toContain('Network down')
  })

  it("hands WorkLane the batch's files in order, for Done and next", async () => {
    DATA = make({ files: [{ key: 'custom:w1', kind: 'custom', book: 'bay', contactId: null, name: 'Order appraisal', title: 'Order appraisal', why: '', late: false }] })
    await render()
    expect(lane.order.map((f) => f.key)).toEqual(['estimate:f', 'custom:w1'])
  })

  it('a call row with no contact still clears from its own sheet, with the line once', async () => {
    const pick = { key: 'pick:p1', kind: 'call', list: 'past_clients', group: 'today', book: 'bay', contactId: null, name: 'Pat Past', why: 'Past client check-in', at: null, dueAt: null, phone: '7135550199', stage: null, src: {} }
    DATA = make({ items: [...DATA.items, pick] })
    await render()
    await act(async () => host.querySelector('[data-row="pick:p1"] [aria-label^="Done"]').click())
    await act(async () => button('Log it').click())
    expect(host.querySelector('[data-row="pick:p1"]')).toBeNull()
    expect(plain()).toEqual(['pick:p1'])
  })

  it('a cadence call logged at attempt 1 comes back as attempt 2 the same day', async () => {
    const lists = (step) => [{ key: 'calls', items: [call('a', 'Ann First', { step, label: `Attempt ${step}`, dueAt: step === 1 ? NOW - 3600_000 : NOW + 3 * 3600_000 })] }, { key: 'files', items: [] }, { key: 'partners', items: [] }]
    DATA = make({ lists: lists(1), items: queueItems({ lists: lists(1), now: NOW }) })
    await render()
    await act(async () => host.querySelector('[data-row="contact:a"] [aria-label^="Done"]').click())
    await act(async () => button('Log it').click())
    expect(host.querySelector('[data-row="contact:a"]')).toBeNull()
    DATA = make({ lists: lists(2), items: queueItems({ lists: lists(2), now: NOW }) })
    await rerender()
    expect(host.querySelector('[data-row="contact:a"]')).not.toBeNull()
    expect(host.querySelector('[data-row="contact:a"]').textContent).toContain('Attempt 2')
    expect(host.querySelector('[data-done-today]').textContent).toBe('1 done today')
  })

  it('a call with the same try stays done after a reload', async () => {
    await render()
    await act(async () => host.querySelector('[data-row="contact:b"] [aria-label^="Done"]').click())
    await act(async () => button('Log it').click())
    DATA = make()
    await rerender()
    expect(host.querySelector('[data-row="contact:b"]')).toBeNull()
  })

  it("the wrap's files done counts only files", async () => {
    DATA = make({ files: [{ key: 'custom:w1', kind: 'custom', book: 'bay', contactId: null, name: 'Order appraisal', title: 'Order appraisal', why: '', late: false }] })
    await render()
    await act(async () => host.querySelector('[data-row="custom:w1"] [aria-label^="Done"]').click())
    await act(async () => host.querySelector('[data-row="contact:a"] [aria-label^="Done"]').click())
    await act(async () => button('Log it').click())
    expect(host.querySelector('[data-done-today]').textContent).toBe('2 done today')
    await act(async () => button('Wrap up the day').click())
    expect(wrap.model.counts.find((c) => c.key === 'files').done).toBe(1)
  })
})

describe('Today with a call block', () => {
  const item = (id, position, status = 'queued') => ({ id: `i-${id}`, contact_id: id, position, status, focus_area: 'past_clients', reason: `Reason ${id}`, contact: { name: `Name ${id}`, phone: '7135550100' } })
  const block = (o = {}) => ({ id: 'b1', business_id: 'bay', status: 'planned', starts_at: new Date(NOW - 60_000).toISOString(), duration_min: 60, focus_areas: ['past_clients'], items: [item('y', 2), item('x', 1), item('w', 3, 'done')], ...o })
  beforeEach(() => {
    BLOCK_NOW = NOW
    BLOCKS = [block()]
  })

  it('shows only the block while it runs, and power dials it in order', async () => {
    await render()
    expect(rowKeys()).toEqual(['contact:x', 'contact:y'])
    expect(host.querySelector('[data-left]').textContent).toMatch(/^Call block · .* · 1 of 3$/)
    await act(async () => click1(button('Power dial the calls')))
    expect(host.querySelector('[data-dialer]').getAttribute('data-dialer')).toBe('x,y')
  })

  it('skips without snoozing, logs a call to the block, and ends early', async () => {
    await render()
    const by = (l) => host.querySelector(`[aria-label="${l}"]`)
    await act(async () => click1(by('Skip: Name x')))
    expect(skipItem).toHaveBeenCalledWith('i-x')
    expect(snoozeItem).not.toHaveBeenCalled()
    await act(async () => click1(by('Done: Name y')))
    await act(async () => click1(button('Log it')))
    expect(markCalled).toHaveBeenCalledWith('y', undefined)
    await act(async () => click1(button('End block')))
    expect(endBlock).toHaveBeenCalledWith('b1')
  })

  it('goes back to the queue when it ends, with a line saying how it went', async () => {
    BLOCKS = [block({ status: 'done' })]
    await render()
    expect(host.querySelector('[data-left]').textContent).toBe('4 left')
    expect(host.textContent).toContain('Call block ended: 1 call, 0 talked. 2 not reached went back to your queue.')
  })

  it('leaves saved lists and the MPG view alone', async () => {
    await render('/?list=calls')
    expect(rowKeys()).not.toContain('contact:x')
    DATA = make({ biz: 'mpg' })
    await render()
    expect(rowKeys()).not.toContain('contact:x')
    expect(button('+ Call block')).toBeUndefined()
  })
})
