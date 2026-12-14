// @vitest-environment jsdom
// RecordPage: same action order for both books; Bayway facts read-only with
// an Arive file, quick fields without; MPG write-back success and failure;
// bot chip; panel, full and phone layouts; the assistant login; loading,
// missing and error states; demo mode. Plan 2's PersonSheet behaviours are
// pinned here at page level: quiet from the real touches, no quiet pill when
// the touch read failed, the stuck pill amber.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let REC
const recArgs = []
vi.mock('../../lib/useRecord', () => ({
  useRecord: (...a) => {
    recArgs.push(a)
    return REC
  },
}))
vi.mock('../../lib/useLeadRatings', () => ({ useLeadRatings: () => new Map() }))
vi.mock('../../lib/usePriorityQueue', () => ({ usePriorityQueue: () => ({ rules: globalThis.__RULES }) }))
let DOCS = { docs: [], loading: false, error: null }
vi.mock('../../lib/useBorrowerDocs', () => ({ useBorrowerDocs: () => DOCS }))
vi.mock('../../lib/loanAgents', () => ({ AGENT_LABEL: { buyer_agent: "Buyer's agent" }, useLoanAgents: () => ({ byContact: new Map(), checked: true }) }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ role: globalThis.__ROLE || 'owner' }) }))
vi.mock('../TemperaturePicker', () => ({ default: () => <span data-temp /> }))
vi.mock('../ContactTasks', () => ({ default: () => null }))
vi.mock('../DocsChecklist', () => ({ default: () => null }))
vi.mock('../ScheduleEvent', () => ({ ScheduleButton: () => <button type="button" data-action="book">Book</button> }))
const sent = []
let reply = { status: 'ok', results: [{ step: 'log_call', ok: true }] }
vi.mock('../../lib/writeback', () => ({
  invokeCrmAction: vi.fn(async (r) => {
    sent.push(r)
    return reply
  }),
}))
const refreshed = []
vi.mock('../../lib/summaries', () => ({ refreshSummary: (id, role) => refreshed.push([id, role]) }))
let supported = true
const speech = { listening: false, interim: '', error: null, start: vi.fn(), stop: vi.fn() }
vi.mock('../../lib/useSpeech', () => ({ useSpeech: () => speech, speechSupported: () => supported }))

const { DEFAULT_RULES } = await import('../../lib/priorityQueue')
globalThis.__RULES = DEFAULT_RULES
const { demoPerson, demoPeople } = await import('../../lib/demoData')
const demoPersonId = (biz) => demoPeople().find((p) => p.business_id === biz).id
const { default: RecordPage } = await import('./RecordPage')

const DAY = 86400000
const ago = (n) => new Date(Date.now() - n * DAY).toISOString()

const base = (o = {}) => ({
  forId: 'c1', status: 'ready', error: null, failed: [], touchKnown: true, draftsKnown: true,
  person: { id: 'c1', business_id: 'bay', name: 'Marcus Ramirez', phone: '7135550142', email: 'm@x.com', stage: 'Disclosed', on_board: true, company: null },
  board: { id: 'c1', stage: 'Disclosed', stage_since: ago(4) },
  signal: { lead_source: 'Zillow', last_outbound_at: ago(1), last_inbound_at: null, crm_last_activity_at: null },
  loan: null, quick: {}, raw: {}, summary: null, drafts: [], stageEvents: [], tasks: [], activity: [],
  reload: vi.fn(), saveQuick: vi.fn(async () => null), saveZoho: vi.fn(async () => null),
  ...o,
})
const mpg = (o = {}) =>
  base({ person: { ...base().person, business_id: 'mpg', stage: 'Open', company: 'Craft Pita' }, board: { id: 'c1', stage: 'Open', stage_since: ago(2) }, ...o })

let host
const onClose = vi.fn()
const onExpand = vi.fn()
async function render(layout = 'panel') {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<MemoryRouter><RecordPage id="c1" layout={layout} onClose={onClose} onExpand={onExpand} /></MemoryRouter>))
}
const again = async (layout) => {
  document.body.innerHTML = ''
  await render(layout)
}
const actions = () => [...host.querySelectorAll('[data-actions] [data-action]')].map((a) => a.getAttribute('data-action'))
const btn = (text, root = document) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const click = (el) => act(async () => el.click())

beforeEach(() => {
  document.body.innerHTML = ''
  globalThis.__ROLE = 'owner'
  REC = base()
  DOCS = { docs: [], loading: false, error: null }
  supported = true
  reply = { status: 'ok', results: [{ step: 'log_call', ok: true }] }
  sent.length = 0
  refreshed.length = 0
  recArgs.length = 0
})

describe('RecordPage', () => {
  it('keeps the same actions, in the same order, for both books', async () => {
    await render()
    expect(actions()).toEqual(['call', 'text', 'email', 'book', 'move'])
    REC = mpg()
    await again()
    expect(actions()).toEqual(['call', 'text', 'email', 'book', 'move'])
  })
  it('Call is a tel: link that PostCallHost can follow', async () => {
    await render()
    expect(host.querySelector('[data-action="call"]').getAttribute('href')).toBe('tel:7135550142')
  })
  it('Bayway with an Arive file: facts are read-only and labeled', async () => {
    REC = base({ loan: { id: 'L1', contact_id: 'c1', amount: 384000, purpose: 'Purchase', loan_type: 'Conventional', term_months: 360, lender: 'UWM', last_seen_at: '2026-12-09T14:00:00Z' } })
    await render()
    expect(host.querySelector('[data-facts]').getAttribute('data-facts')).toBe('arive')
    expect(host.querySelector('[data-facts-source]').textContent).toMatch(/^From Arive, imported/)
    expect(host.querySelector('[data-fact-input]')).toBeNull()
    expect(host.querySelector('[data-fact="amount"]').textContent).toBe('$384,000')
  })
  it('Bayway without one: quick fields save', async () => {
    await render()
    const sel = host.querySelector('select[data-fact-input="program"]')
    await act(async () => {
      sel.value = 'FHA'
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(REC.saveQuick).toHaveBeenCalledWith('program', 'FHA')
  })
  it('MPG: a failed Zoho save shows the old value and the error', async () => {
    REC = mpg({ raw: { Current_Processor: 'Square' }, saveZoho: vi.fn(async () => "Couldn't save to Zoho, try again") })
    await render()
    const sel = host.querySelector('select[data-fact-input="Current_Processor"]')
    await act(async () => {
      sel.value = 'Clover'
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(REC.saveZoho).toHaveBeenCalledWith('Current_Processor', 'Clover')
    expect(host.querySelector('[data-fact-error="Current_Processor"]').textContent).toBe("Couldn't save to Zoho, try again")
    expect(sel.value).toBe('Square')
  })
  it('MPG: a Zoho save that works calls saveZoho and shows no error', async () => {
    REC = mpg({ raw: { Current_Processor: 'Square' } })
    await render()
    const sel = host.querySelector('select[data-fact-input="Current_Processor"]')
    await act(async () => {
      sel.value = 'Clover'
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(REC.saveZoho).toHaveBeenCalledWith('Current_Processor', 'Clover')
    expect(host.querySelector('[data-fact-error]')).toBeNull()
  })
  it('MPG: the Statements block shows the normalised Zoho statement status', async () => {
    REC = mpg({ raw: { Statement_Status: { name: 'Uploaded' } } })
    await render()
    expect(host.textContent).toContain('Statements')
    expect(host.textContent).toContain('Uploaded')
    REC = mpg({ raw: { Statement_Status: '-None-' } })
    await again()
    expect(host.textContent).toContain('Not asked yet')
  })
  it('shows the bot chip only when a bot is involved', async () => {
    await render()
    expect(host.querySelector('[data-bot-chip]')).toBeNull()
    REC = base({ drafts: [{ created_at: new Date().toISOString() }] })
    await again()
    expect(host.querySelector('[data-bot-chip]').getAttribute('data-bot-chip')).toBe('active')
  })
  it('the bot chip pauses after a newer human touch, is unknown when touches failed, and says so when drafts failed', async () => {
    REC = base({ drafts: [{ created_at: ago(2) }], signal: { ...base().signal, last_outbound_at: ago(1) } })
    await render()
    expect(host.querySelector('[data-bot-chip]').getAttribute('data-bot-chip')).toBe('paused')
    expect(host.querySelector('[data-bot-chip]').textContent).toBe("Bot paused: you're talking to Marcus")
    REC = base({ drafts: [{ created_at: ago(2) }], touchKnown: false, signal: { ...base().signal, last_outbound_at: null } })
    await again()
    expect(host.querySelector('[data-bot-chip]').getAttribute('data-bot-chip')).toBe('unknown')
    REC = base({ drafts: [], draftsKnown: false, failed: ['drafts'] })
    await again()
    expect(host.querySelector('[data-bot-chip]').getAttribute('data-bot-chip')).toBe('error')
  })
  it('No next step shows the amber card', async () => {
    await render()
    expect(host.querySelector('[data-next-step]').getAttribute('data-next-step')).toBe('none')
  })
  it('lays out as panel, full page or phone', async () => {
    await render('panel')
    expect(host.querySelector('[data-record-layout]').getAttribute('data-record-layout')).toBe('panel')
    expect(host.querySelector('[data-where-it-stands]')).toBeNull()
    await again('full')
    expect(host.querySelector('[data-record-layout="full"] [data-where-it-stands]')).not.toBeNull()
    await again('phone')
    const bar = host.querySelector('[data-thumb-bar]')
    expect([...bar.querySelectorAll('a,button')].map((b) => b.textContent)).toEqual(['Call', 'Text', 'Note', 'Say it'])
  })
  it('the phone thumb bar has no Say it where speech is not supported', async () => {
    supported = false
    await render('phone')
    const bar = host.querySelector('[data-thumb-bar]')
    expect([...bar.querySelectorAll('a,button')].map((b) => b.textContent)).toEqual(['Call', 'Text', 'Note'])
  })
  it('the panel has Expand and Close', async () => {
    await render('panel')
    await click(host.querySelector('[aria-label="Open full page"]'))
    await click(host.querySelector('[aria-label="Close"]'))
    expect(onExpand).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalled()
  })
  it('asks useRecord for a writable record as the owner', async () => {
    await render()
    expect(recArgs.at(-1)).toEqual(['c1', { readOnly: false }])
  })
})

describe('RecordPage: health from the real touches (ported from PersonSheet)', () => {
  const working = (o = {}) =>
    base({
      board: { id: 'c1', stage: 'Contacted/Working', stage_since: ago(9) },
      tasks: [{ id: 't1', title: 'Call about W2', due_at: ago(-3) }],
      ...o,
    })

  it('measures quiet from the real touches, not just the stage date', async () => {
    REC = working({ signal: { lead_source: null, last_outbound_at: ago(1), last_inbound_at: null, crm_last_activity_at: null } })
    await render()
    expect(host.querySelector('[data-health]')).not.toBeNull()
    expect(host.querySelector('[data-health="quiet"]')).toBeNull()
    REC = working({ signal: { lead_source: null, last_outbound_at: ago(9), last_inbound_at: null, crm_last_activity_at: null } })
    await again()
    expect(host.querySelector('[data-health="quiet"]').textContent).toBe('Quiet 9d / limit 5')
  })
  it('shows the quiet limit line on the full page from the same touches', async () => {
    REC = working({ signal: { lead_source: null, last_outbound_at: ago(9), last_inbound_at: null, crm_last_activity_at: null } })
    await render('full')
    expect(host.querySelector('[data-stage-track]').textContent).toContain('Quiet limit for this stage: 5 days. Last touch 9 days ago.')
  })
  it("doesn't call a lead quiet when its touches couldn't be read", async () => {
    REC = working({ touchKnown: false, failed: ['touches'], signal: { lead_source: null, last_outbound_at: null, last_inbound_at: null, crm_last_activity_at: null } })
    await render('full')
    expect(host.querySelector('[data-health]')).not.toBeNull()
    expect(host.querySelector('[data-health="quiet"]')).toBeNull()
    expect(host.querySelector('[data-stage-track]').textContent).not.toContain('Quiet limit')
  })
  it('shows the stuck pill amber, not red', async () => {
    REC = working()
    await render()
    const s = host.querySelector('[data-health="stuck"]')
    expect(s.textContent).toBe('9d in Contacted/Working')
    expect(s.getAttribute('style')).toContain('--warn-ink')
    expect(s.getAttribute('style')).not.toContain('--neg-ink')
  })
  it('puts the day count in the stage chip', async () => {
    REC = working()
    await render()
    expect(host.querySelector('[data-stage-chip]').textContent).toBe('Contacted/Working · day 9')
  })
})

describe('RecordPage: actions', () => {
  const withTask = (o = {}) => base({ tasks: [{ id: 't1', title: 'Call about the lock', due_at: ago(1) }], ...o })

  it('Move stage sends a set_stage request', async () => {
    await render()
    await click(host.querySelector('[data-action="move"]'))
    const item = host.querySelector('[role="menuitem"]')
    const label = item.textContent
    await click(item)
    expect(sent.at(-1)).toMatchObject({ action: 'set_stage', contact_id: 'c1' })
    expect(sent.at(-1).payload.target).toBeTruthy()
    expect(label).not.toBe('Lost')
  })
  it('Tomorrow pushes the task', async () => {
    REC = withTask()
    reply = { status: 'ok', results: [{ step: 'push_task', ok: true }] }
    await render()
    await click(btn('Tomorrow', host))
    expect(sent.at(-1)).toMatchObject({ action: 'push_task', task_id: 't1' })
    expect(sent.at(-1).payload.due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
  it('a refused move shows the server message', async () => {
    reply = { status: 'refused', error: 'Write-back is off for Bayway' }
    await render()
    await click(host.querySelector('[data-action="move"]'))
    await click(host.querySelector('[role="menuitem"]'))
    expect(host.querySelector('[data-record-status]').textContent).toBe('Write-back is off for Bayway')
  })
  it('Done opens the outcome sheet and logs the call against the task', async () => {
    REC = withTask()
    await render()
    await click(btn('Done', host))
    expect(document.body.textContent).toContain('How did the call go?')
    await click(btn('Voicemail'))
    await click(btn('Log call'))
    expect(sent.at(-1)).toMatchObject({ action: 'log_call', contact_id: 'c1' })
    expect(sent.at(-1).payload.complete_task_id).toBe('t1')
    expect(refreshed).toEqual([['c1', 'owner']])
  })
  it('No next step: Add one opens the command box with "add task: "', async () => {
    await render()
    await click(btn('Add one', host))
    const box = host.querySelector('input[aria-label="Add a note or a command"]')
    expect(box.value).toBe('add task: ')
    expect(document.activeElement).toBe(box)
  })
})

describe('RecordPage: the assistant', () => {
  beforeEach(() => {
    globalThis.__ROLE = 'assistant'
  })

  it('gets Call, Text and Email only', async () => {
    await render()
    expect(actions()).toEqual(['call', 'text', 'email'])
  })
  it('asks useRecord for a read-only record', async () => {
    await render()
    expect(recArgs.at(-1)).toEqual(['c1', { readOnly: true }])
  })
  it('cannot edit facts, Bayway or MPG', async () => {
    await render()
    expect(host.querySelector('[data-fact-input]')).toBeNull()
    REC = mpg({ raw: { Current_Processor: 'Square' } })
    await again()
    expect(host.querySelector('[data-fact-input]')).toBeNull()
    expect(host.querySelector('[data-fact="Current_Processor"]').textContent).toBe('Square')
  })
  it('has no Where it stands on the full page (owner-only summaries)', async () => {
    await render('full')
    expect(host.querySelector('[data-where-it-stands]')).toBeNull()
  })
  it('Done is disabled when there is no task to complete', async () => {
    REC = base({ board: { id: 'c1', stage: 'Attempted', stage_since: ago(1) }, person: { ...base().person, stage: 'Attempted' } })
    await render()
    expect(host.querySelector('[data-next-step]').getAttribute('data-next-step')).toBe('cadence')
    const done = btn('Done', host)
    expect(done.disabled).toBe(true)
    expect(host.querySelector('[data-next-step]').textContent).toContain('No task to complete')
  })
  it('Done with a task notes the outcome, then completes the task (no call log)', async () => {
    REC = withTaskAssistant()
    reply = { status: 'ok', results: [{ step: 'add_note', ok: true }] }
    await render()
    await click(btn('Done', host))
    await click(btn('No answer'))
    await click(btn('Done', document.querySelector('[role="dialog"]') || document))
    expect(sent.map((r) => r.action)).toEqual(['add_note', 'complete_task'])
    expect(sent[1].task_id).toBe('t1')
    expect(sent.some((r) => r.action === 'log_call')).toBe(false)
  })
  it('the command box takes notes and tasks only', async () => {
    await render()
    expect(host.querySelector('input[aria-label="Add a note or a command"]').getAttribute('placeholder')).toBe('Add a note, or: task: call him Friday')
  })
})
const withTaskAssistant = () => base({ tasks: [{ id: 't1', title: 'Call about the lock', due_at: ago(1) }] })

describe('RecordPage: parts that failed to load', () => {
  it('marks each failed block quietly and keeps the rest of the page', async () => {
    REC = base({ failed: ['tasks', 'board', 'loan', 'summary'] })
    await render('full')
    const failedBlocks = [...host.querySelectorAll('[data-block-failed]')].map((b) => b.getAttribute('data-block-failed'))
    expect(failedBlocks).toEqual(expect.arrayContaining(['next-step', 'stage', 'facts', 'people', 'summary']))
    expect(host.querySelector('[data-record-header]').textContent).toContain('Marcus Ramirez')
  })
  it('Bayway quick facts fail only the facts block', async () => {
    REC = base({ failed: ['quick'] })
    await render()
    expect([...host.querySelectorAll('[data-block-failed]')].map((b) => b.getAttribute('data-block-failed'))).toEqual(['facts'])
  })
  it('a failed Zoho read fails the MPG facts, people and statements', async () => {
    REC = mpg({ failed: ['raw'] })
    await render()
    expect([...host.querySelectorAll('[data-block-failed]')].map((b) => b.getAttribute('data-block-failed')).sort()).toEqual(['docs', 'facts', 'people'])
  })
  it('a failed docs read fails the Bayway docs block', async () => {
    DOCS = { docs: [], loading: false, error: 'permission denied' }
    await render()
    expect(host.querySelector('[data-block-failed="docs"]')).not.toBeNull()
  })
  it('lists outstanding Bayway docs', async () => {
    DOCS = { docs: [{ id: 1, doc_type: 'W2', status: 'needed', first_requested_at: ago(5) }, { id: 2, doc_type: 'Paystub', status: 'received', received_at: ago(1) }], loading: false, error: null }
    await render()
    expect(host.querySelector('[data-docs]').textContent).toContain('W2')
    expect(host.querySelector('[data-docs]').textContent).not.toContain('Paystub')
  })
})

describe('RecordPage: loading, missing, error, demo', () => {
  it('shows a loading skeleton', async () => {
    REC = { ...base(), status: 'loading', person: null }
    await render()
    expect(host.querySelector('[data-record-layout] [data-loading]')).not.toBeNull()
  })
  it('says when the person is not in Sales OS', async () => {
    REC = { ...base(), status: 'missing', person: null }
    await render()
    expect(host.textContent).toContain('This person is not in Sales OS.')
  })
  it('shows the load error', async () => {
    REC = { ...base(), status: 'error', person: null, error: 'Network is down' }
    await render()
    expect(host.textContent).toContain('Network is down')
  })
  it('the panel can still be closed while loading or missing', async () => {
    REC = { ...base(), status: 'missing', person: null }
    await render('panel')
    await click(host.querySelector('[aria-label="Close"]'))
    expect(onClose).toHaveBeenCalled()
  })
  it('renders a demo-mode record (person only, nothing else loaded)', async () => {
    for (const id of ['m2', demoPersonId('bay')]) {
      const p = demoPerson(id)
      REC = {
        forId: id, status: 'ready', error: null, failed: [], touchKnown: true, draftsKnown: true,
        person: p, board: null, signal: null, loan: null, quick: {}, raw: {}, summary: null, drafts: [], stageEvents: [], tasks: [], activity: [],
        reload: vi.fn(), saveQuick: vi.fn(async () => 'Not saved: demo mode keeps nothing'), saveZoho: vi.fn(async () => 'Not saved: demo mode keeps nothing'),
      }
      await again('full')
      expect(host.querySelector('[data-record-header]').textContent).toContain(p.name)
      expect(host.querySelector('[data-stage-track]')).not.toBeNull()
      expect(host.querySelector('[data-facts]')).not.toBeNull()
    }
  })
})
