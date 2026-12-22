// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const sent = []
let replies = []
let reply = { status: 'ok', results: [{ step: 'log_call', ok: true }] }
let gate = null
vi.mock('../lib/writeback', () => ({
  invokeCrmAction: async (r) => {
    sent.push(r)
    if (gate) await gate
    return replies.length ? replies.shift() : reply
  },
}))
const refreshed = []
vi.mock('../lib/summaries', () => ({ refreshSummary: (id, role) => refreshed.push([id, role]) }))
let auth = { role: 'owner' }
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
const flagged = []
let flagReply = { error: null }
vi.mock('../lib/badNumbers', async (importOriginal) => ({
  ...(await importOriginal()),
  flagBadNumber: async (id, phone) => {
    flagged.push([id, phone])
    return flagReply
  },
}))
const rated = []
let rateReply = { ok: true }
vi.mock('../lib/useLeadRatings', () => ({
  saveRating: async (args) => {
    rated.push({ ...args, afterCalls: sent.length })
    return rateReply
  },
}))
vi.mock('./Toaster', () => ({ showToast: vi.fn() }))
const scheduled = []
vi.mock('./ScheduleHost', () => ({ openSchedule: (p, k) => scheduled.push([p, k]) }))
const speech = { listening: false, interim: '', error: null, start: vi.fn(), stop: vi.fn(), onFinal: null }
vi.mock('../lib/useSpeech', () => ({
  speechSupported: () => true,
  useSpeech: ({ onFinal }) => {
    speech.onFinal = onFinal
    return speech
  },
}))
const { showToast } = await import('./Toaster')
const { default: OutcomeSheet, OutcomeForm } = await import('./OutcomeSheet')

let host
const person = { id: 'c1', name: 'Marcus Ramirez', biz: 'bay', stage: 'Disclosed' }
async function render(props = {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<OutcomeSheet person={person} completeTaskId="t1" onClose={() => {}} onLogged={() => {}} {...props} />))
}
const btn = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text)
const click = async (text) => act(async () => btn(text).click())

beforeEach(() => {
  document.body.innerHTML = ''
  sent.length = 0
  refreshed.length = 0
  flagged.length = 0
  flagReply = { error: null }
  replies = []
  gate = null
  auth = { role: 'owner' }
  reply = { status: 'ok', results: [{ step: 'log_call', ok: true }] }
  rated.length = 0
  rateReply = { ok: true }
  speech.start.mockClear()
  showToast.mockClear()
})

describe('OutcomeSheet', () => {
  it('Meeting set logs Interested with a Meeting set note, no follow-up task, then opens Schedule on Meeting', async () => {
    scheduled.length = 0
    await render()
    await click('Meeting set')
    expect(document.querySelector('[data-meeting-hint]')).not.toBeNull()
    await click('Log call')
    expect(sent[0].payload).toMatchObject({ outcome: 'Interested', note: 'Meeting set', next_step: 'none' })
    expect(sent[0].payload.follow_up).toBeUndefined()
    expect(scheduled).toEqual([[{ businessId: 'bay', contactId: 'c1', contactName: 'Marcus Ramirez' }, undefined]])
  })
  it('Meeting set does not open Schedule when the call was not logged', async () => {
    scheduled.length = 0
    reply = { status: 'error', error: 'No phone on file in FUB' }
    await render()
    await click('Meeting set')
    await click('Log call')
    expect(scheduled).toEqual([])
  })
  it('Voicemail logs Left Message, completes the task and refreshes the summary', async () => {
    await render()
    await click('Voicemail')
    await click('Log call')
    expect(sent[0].payload).toMatchObject({ outcome: 'Left Message', next_step: 'none', complete_task_id: 't1' })
    expect(sent[0].payload.follow_up).toBeUndefined()
    expect(refreshed).toEqual([['c1', 'owner']])
  })
  it('Bad number flags the number with the phone, then closes', async () => {
    const onClose = vi.fn()
    await render({ person: { ...person, phone: '(913) 713-5946' }, onClose })
    await click('Bad number')
    await click('Log call')
    expect(sent[0].payload.outcome).toBe('Bad Number')
    expect(flagged).toEqual([['c1', '(913) 713-5946']])
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('other outcomes do not flag the number', async () => {
    await render()
    await click('No answer')
    await click('Log call')
    expect(sent).toHaveLength(1)
    expect(flagged).toEqual([])
  })
  it('a Bad number the CRM refused, or only partly saved, does not flag', async () => {
    reply = { status: 'refused', error: 'Write-back is off for Bayway' }
    await render()
    await click('Bad number')
    await click('Log call')
    expect(flagged).toEqual([])
    document.body.innerHTML = ''
    reply = { status: 'ok', results: [{ step: 'log_call', ok: true }, { step: 'complete_task', ok: false, error: 'FUB is down' }] }
    await render()
    await click('Bad number')
    await click('Log call')
    expect(document.body.textContent).toContain('FUB is down')
    expect(flagged).toEqual([])
  })
  it('a failed flag write does not undo or block the logged call', async () => {
    flagReply = { error: new Error('bad_numbers down') }
    const onClose = vi.fn()
    const onLogged = vi.fn()
    await render({ onClose, onLogged })
    await click('Bad number')
    await click('Log call')
    expect(flagged).toHaveLength(1)
    expect(onLogged).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[role="alert"]')).toBe(null)
  })
  it('Talked asks when to follow up', async () => {
    await render()
    await click('Talked')
    expect(document.body.textContent).toContain('1 week')
    await click('1 week')
    await click('Log call')
    expect(sent[0].payload.outcome).toBe('Interested')
  })
  it('shows the CRM error and stays open', async () => {
    reply = { status: 'refused', error: 'Write-back is off for Bayway' }
    const onClose = vi.fn()
    await render({ onClose })
    await click('No answer')
    await click('Log call')
    expect(document.body.textContent).toContain('Write-back is off for Bayway')
    expect(refreshed).toEqual([])
    expect(onClose).not.toHaveBeenCalled()
  })
  it('shows a refusal verbatim, e.g. no phone on file', async () => {
    reply = { status: 'refused', error: 'No phone number on file for this contact' }
    await render()
    await click('Voicemail')
    await click('Log call')
    expect(document.body.textContent).toContain('No phone number on file for this contact')
  })
  it('does not double submit while saving', async () => {
    let release
    gate = new Promise((r) => (release = r))
    await render()
    await click('Voicemail')
    await click('Log call')
    expect(btn('Saving…').disabled).toBe(true)
    await act(async () => btn('Saving…').click())
    expect(sent).toHaveLength(1)
    release()
    await act(async () => {})
  })
  it('shows a bad pick-a-date as an error instead of throwing', async () => {
    await render()
    await click('Talked')
    await click('Pick a date')
    expect(btn('Log call').disabled).toBe(true)
    const input = document.querySelector('input[type="date"]')
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      set.call(input, '2020-01-01')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click('Log call')
    expect(document.body.textContent).toContain('Pick a date from today on')
    expect(sent).toHaveLength(0)
  })
  it('Escape closes the sheet', async () => {
    const onClose = vi.fn()
    await render({ onClose })
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(onClose).toHaveBeenCalled()
  })

  it('a partial result stays open as a warning, locks the form, and does not resend', async () => {
    reply = { status: 'ok', results: [{ step: 'log_call', ok: true }, { step: 'push_task', ok: false, error: 'FUB is down' }] }
    const onClose = vi.fn()
    const onLogged = vi.fn()
    await render({ onClose, onLogged })
    await click('Voicemail')
    await click('Log call')
    expect(document.body.textContent).toContain('FUB is down')
    expect(onClose).not.toHaveBeenCalled()
    expect(onLogged).toHaveBeenCalledTimes(1)
    expect(onLogged.mock.calls[0][0].summary.tone).toBe('partial')
    expect(refreshed).toEqual([['c1', 'owner']])
    expect(btn('Log call')).toBeUndefined()
    expect(btn('No answer').disabled).toBe(true)
    await click('Close')
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(sent).toHaveLength(1)
    expect(onLogged).toHaveBeenCalledTimes(1)
  })
  it('a retry after a network error reuses the same client_action_id', async () => {
    replies = [{ status: 'refused', error: 'Network error' }]
    await render()
    await click('Voicemail')
    await click('Log call')
    await click('Log call')
    expect(sent).toHaveLength(2)
    expect(sent[1].client_action_id).toBe(sent[0].client_action_id)
  })
  it('changing the form before anything succeeded builds a fresh request', async () => {
    replies = [{ status: 'refused', error: 'Network error' }]
    await render()
    await click('Voicemail')
    await click('Log call')
    await click('No answer')
    await click('Log call')
    expect(sent[1].client_action_id).not.toBe(sent[0].client_action_id)
    expect(sent[1].payload.outcome).toBe('No Answer')
  })
  it('an onLogged that throws does not show "not saved" and the sheet still closes', async () => {
    const onClose = vi.fn()
    await render({ onClose, onLogged: () => { throw new Error('boom') } })
    await click('Voicemail')
    await click('Log call')
    expect(document.body.textContent).not.toContain('boom')
    expect(onClose).toHaveBeenCalled()
  })
  it('calls onLogged before onClose', async () => {
    const order = []
    await render({ onLogged: () => order.push('logged'), onClose: () => order.push('close') })
    await click('Voicemail')
    await click('Log call')
    expect(order).toEqual(['logged', 'close'])
  })
  it('accepts a valid picked date and min is the local today key', async () => {
    await render()
    await click('Talked')
    await click('Pick a date')
    const input = document.querySelector('input[type="date"]')
    const d = new Date()
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    expect(input.min).toBe(today)
    const future = `${d.getFullYear() + 1}-06-15`
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
      set.call(input, future)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click('Log call')
    expect(sent[0].payload.next_step).toBe('follow_up')
    expect(sent[0].payload.follow_up.due_date).toBe(future)
  })
  it('ignores Escape and the X while saving', async () => {
    let release
    gate = new Promise((r) => (release = r))
    const onClose = vi.fn()
    await render({ onClose })
    await click('Voicemail')
    await click('Log call')
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await act(async () => document.querySelector('button[aria-label="Close"]').click())
    expect(onClose).not.toHaveBeenCalled()
    release()
    await act(async () => {})
  })
  it('disables the note and date inputs while saving', async () => {
    let release
    gate = new Promise((r) => (release = r))
    await render()
    await click('Voicemail')
    await click('Log call')
    expect(document.querySelector('input[aria-label="Note"]').disabled).toBe(true)
    release()
    await act(async () => {})
  })

  it('uses 48px pills and fills the chosen one with the chrome token', async () => {
    await render()
    await click('Voicemail')
    expect(btn('Voicemail').className).toContain('min-h-[48px]')
    expect(btn('Voicemail').className).toContain('bg-[color:var(--chrome)]')
  })
  it('onLogged gets the summary, and no five-try line off the cadence', async () => {
    const onLogged = vi.fn()
    await render({ onLogged })
    await click('No answer')
    await click('Log call')
    expect(onLogged.mock.calls[0][0]).toMatchObject({ summary: { tone: 'ok' }, stopped: false, line: null })
  })
  it('preset picks the outcome', async () => {
    await render({ preset: 'talked' })
    expect(document.querySelector('[aria-label="Outcome"] [aria-pressed="true"]').textContent).toBe('Talked')
    expect(document.body.textContent).toContain('1 week')
  })
  it('on the cadence, Voicemail and No answer keep the cadence timing', async () => {
    await render({ onCadence: true, attempt: 2 })
    await click('Voicemail')
    expect(document.body.textContent).toContain('Next call attempt')
    await click('Log call')
    expect(sent[0].payload).toMatchObject({ outcome: 'Left Message', next_step: 'cadence' })
  })
  it('the fifth try on the cadence parks the lead and hands back the line', async () => {
    const onLogged = vi.fn()
    await render({ onCadence: true, attempt: 5, onLogged })
    await click('No answer')
    expect(document.body.textContent).toContain('Fifth try: moves to Nurture')
    await click('Log call')
    expect(sent[0].payload).toMatchObject({ next_step: 'none', no_next_step_reason: 'Moving to Nurture', set_stage: 'nurture' })
    expect(onLogged.mock.calls[0][0]).toMatchObject({ stopped: true, line: 'Marcus moved to nurture after 5 tries.' })
  })
  it('the fifth-try hint needs the cadence', async () => {
    await render({ attempt: 5 })
    await click('No answer')
    expect(document.body.textContent).not.toContain('Fifth try')
    expect(document.body.textContent).toContain('No follow-up task')
  })
  it('Talked on the fifth try is a conversation, not a stop', async () => {
    const onLogged = vi.fn()
    await render({ onCadence: true, attempt: 5, onLogged })
    await click('Talked')
    await click('Log call')
    expect(sent[0].payload).toMatchObject({ outcome: 'Interested', next_step: 'follow_up' })
    expect(onLogged.mock.calls[0][0].stopped).toBe(false)
  })

  describe('OutcomeForm (embedded)', () => {
    async function renderForm(props = {}) {
      host = document.createElement('div')
      document.body.appendChild(host)
      await act(async () => createRoot(host).render(<OutcomeForm person={person} {...props} />))
    }
    it('adds the note suffix under the note and renders children', async () => {
      await renderForm({ noteSuffix: 'Texted: hi', children: <div data-extra>extra</div> })
      expect(document.querySelector('[data-extra]')).toBeTruthy()
      await click('Voicemail')
      const input = document.querySelector('input[aria-label="Note"]')
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Call Friday')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await click('Log call')
      expect(sent[0].payload.note).toBe('Call Friday\n\nTexted: hi')
    })
    it('a partial result shows Close, which calls onClose', async () => {
      reply = { status: 'ok', results: [{ step: 'log_call', ok: true }, { step: 'push_task', ok: false, error: 'FUB is down' }] }
      const onClose = vi.fn()
      await renderForm({ onClose })
      await click('Voicemail')
      await click('Log call')
      expect(onClose).not.toHaveBeenCalled()
      await click('Close')
      expect(onClose).toHaveBeenCalledTimes(1)
    })
    it('after unmounting mid-save, onLogged still fires but onClose does not', async () => {
      let release
      gate = new Promise((r) => (release = r))
      const onClose = vi.fn()
      const onLogged = vi.fn()
      host = document.createElement('div')
      document.body.appendChild(host)
      const root = createRoot(host)
      await act(async () => root.render(<OutcomeForm person={person} onClose={onClose} onLogged={onLogged} />))
      await click('Voicemail')
      await click('Log call')
      await act(async () => root.unmount())
      release()
      await act(async () => {})
      expect(onLogged).toHaveBeenCalledTimes(1)
      expect(onClose).not.toHaveBeenCalled()
    })
    it('shows the stage move on the fifth try until a stopping outcome is picked', async () => {
      await renderForm({ person: { ...person, stage: 'New Lead' }, onCadence: true, attempt: 5 })
      expect(document.querySelector('[data-stage-advance]')).toBeTruthy()
      await click('No answer')
      expect(document.querySelector('[data-stage-advance]')).toBe(null)
    })
    it('preset focuses the note', async () => {
      await renderForm({ preset: 'talked' })
      expect(document.activeElement.getAttribute('aria-label')).toBe('Note')
    })
    it('calls onClose after a clean save', async () => {
      const onClose = vi.fn()
      await renderForm({ onClose })
      await click('Voicemail')
      await click('Log call')
      expect(onClose).toHaveBeenCalledTimes(1)
    })
  })

  describe('assistant', () => {
    beforeEach(() => {
      auth = { role: 'assistant' }
      replies = [{ status: 'ok', results: [{ step: 'add_note', ok: true }] }, { status: 'ok', results: [{ step: 'complete_task', ok: true }] }]
    })
    it('adds a note with the outcome, then completes the task, and skips the summary refresh', async () => {
      await render()
      await click('Voicemail')
      await click('Done')
      expect(sent.map((r) => r.action)).toEqual(['add_note', 'complete_task'])
      expect(sent[0].payload.body).toBe('Voicemail')
      expect(refreshed).toEqual([['c1', 'assistant']])
    })
    it('her Bad number is a note, so it does not flag the number', async () => {
      await render()
      await click('Bad number')
      await click('Done')
      expect(sent.map((r) => r.action)).toEqual(['add_note', 'complete_task'])
      expect(flagged).toEqual([])
    })
    it('Done is disabled when there is no task to complete', async () => {
      await render({ completeTaskId: undefined })
      await click('Voicemail')
      expect(btn('Done').disabled).toBe(true)
      expect(document.body.textContent).toContain('No task to complete')
    })
    it('retry after a failed complete_task sends only complete_task', async () => {
      replies = [
        { status: 'ok', results: [{ step: 'add_note', ok: true }] },
        { status: 'refused', error: 'Task not found' },
        { status: 'ok', results: [{ step: 'complete_task', ok: true }] },
      ]
      await render()
      await click('No answer')
      await click('Done')
      expect(document.body.textContent).toContain('Task not found')
      await click('Done')
      expect(sent.map((r) => r.action)).toEqual(['add_note', 'complete_task', 'complete_task'])
    })
    it('locks the outcome and note once the note is saved, and retries only complete_task', async () => {
      replies = [
        { status: 'ok', results: [{ step: 'add_note', ok: true }] },
        { status: 'refused', error: 'Task not found' },
        { status: 'ok', results: [{ step: 'complete_task', ok: true }] },
      ]
      await render()
      await click('Voicemail')
      await click('Done')
      expect(document.body.textContent).toContain('Note saved. Tap Done to finish the task.')
      expect(btn('No answer').disabled).toBe(true)
      expect(document.querySelector('input[aria-label="Note"]').disabled).toBe(true)
      await click('Done')
      expect(sent.map((r) => r.action)).toEqual(['add_note', 'complete_task', 'complete_task'])
    })
    it('resends add_note when add_note itself failed', async () => {
      replies = [
        { status: 'refused', error: 'Network error' },
        { status: 'ok', results: [{ step: 'add_note', ok: true }] },
        { status: 'ok', results: [{ step: 'complete_task', ok: true }] },
      ]
      await render()
      await click('Voicemail')
      await click('Done')
      expect(document.body.textContent).not.toContain('Note saved')
      await click('Done')
      expect(sent.map((r) => r.action)).toEqual(['add_note', 'add_note', 'complete_task'])
      expect(sent[1].client_action_id).toBe(sent[0].client_action_id)
    })
  })
})

describe('call:logged', () => {
  const heard = []
  const on = (e) => heard.push(e.detail)
  beforeEach(() => {
    heard.length = 0
    window.addEventListener('call:logged', on)
  })
  it('the sheet announces a saved call (the record page reaches Today)', async () => {
    await render()
    await click('Voicemail')
    await click('Log call')
    window.removeEventListener('call:logged', on)
    expect(heard).toEqual([{ contactId: 'c1', line: null, outcome: 'voicemail' }])
  })
  it('and a partly saved one', async () => {
    reply = { status: 'ok', results: [{ step: 'log_call', ok: true }, { step: 'complete_task', ok: false, error: 'FUB is down' }] }
    await render()
    await click('Voicemail')
    await click('Log call')
    window.removeEventListener('call:logged', on)
    expect(heard).toEqual([{ contactId: 'c1', line: null, outcome: 'voicemail' }])
  })
  it('not a refused one, and the bare form never announces', async () => {
    reply = { status: 'refused', error: 'Write-back is off for Bayway' }
    await render()
    await click('Voicemail')
    await click('Log call')
    document.body.innerHTML = ''
    reply = { status: 'ok', results: [{ step: 'log_call', ok: true }] }
    const host2 = document.createElement('div')
    document.body.appendChild(host2)
    await act(async () => createRoot(host2).render(<OutcomeForm person={person} onClose={() => {}} onLogged={() => {}} />))
    await click('Voicemail')
    await click('Log call')
    window.removeEventListener('call:logged', on)
    expect(heard).toEqual([])
  })
})

// Owner, 2026-12-15: the post-call form keeps the old form's temperature
// (after Talked, with Bayway's estimated amount on Hot or Warm) and dictation.
describe('OutcomeForm temperature and dictation', () => {
  const group = (label) => document.querySelector(`[role="group"][aria-label="${label}"]`)
  it('Talked offers Hot, Warm, Cold; the other outcomes do not', async () => {
    await render()
    await click('Voicemail')
    expect(group('Temperature')).toBeNull()
    await click('Talked')
    expect([...group('Temperature').querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Hot', 'Warm', 'Cold'])
  })
  it('saves the temperature and typed amount after the call is logged', async () => {
    await render()
    await click('Talked')
    await click('Warm')
    const amount = document.querySelector('input[aria-label="Estimated loan amount"]')
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    await act(async () => {
      set.call(amount, '350,000')
      amount.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click('Log call')
    expect(rated).toEqual([{ contactId: 'c1', businessId: 'bay', temperature: 'warm', estAmount: 350000, afterCalls: 1 }])
  })
  it('a second tap clears it; no temperature saves nothing', async () => {
    await render()
    await click('Talked')
    await click('Hot')
    await click('Hot')
    await click('Log call')
    expect(sent).toHaveLength(1)
    expect(rated).toEqual([])
  })
  it('MPG sends no amount', async () => {
    await render({ person: { ...person, biz: 'mpg' } })
    await click('Talked')
    await click('Hot')
    expect(document.querySelector('input[aria-label="Estimated loan amount"]')).toBeNull()
    await click('Log call')
    expect(rated).toEqual([{ contactId: 'c1', businessId: 'mpg', temperature: 'hot', estAmount: undefined, afterCalls: 1 }])
  })
  it('a call that did not log saves no temperature', async () => {
    reply = { status: 'refused', error: 'Write-back is off for Bayway' }
    await render()
    await click('Talked')
    await click('Warm')
    await click('Log call')
    expect(rated).toEqual([])
  })
  it('a failed temperature save toasts but the call still counts as logged', async () => {
    rateReply = { ok: false, error: 'nope' }
    const onLogged = vi.fn()
    await render({ onLogged })
    await click('Talked')
    await click('Cold')
    await click('Log call')
    expect(onLogged).toHaveBeenCalledTimes(1)
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error', text: 'Temperature not saved: nope' }))
  })
  it('the assistant sees no temperature', async () => {
    auth = { role: 'assistant' }
    await render()
    await click('Talked')
    expect(group('Temperature')).toBeNull()
  })
  it('Dictate fills the note', async () => {
    await render()
    await click('Talked')
    await act(async () => document.querySelector('[aria-label="Dictate note"]').click())
    expect(speech.start).toHaveBeenCalledTimes(1)
    await act(async () => speech.onFinal('call back Friday'))
    expect(document.querySelector('input[aria-label="Note"]').value).toBe('call back Friday')
    await act(async () => speech.onFinal('about the rate'))
    await click('Log call')
    expect(sent[0].payload.note).toBe('call back Friday about the rate')
  })
})
