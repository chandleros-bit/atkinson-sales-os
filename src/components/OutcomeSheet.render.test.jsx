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
const { default: OutcomeSheet } = await import('./OutcomeSheet')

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
  replies = []
  gate = null
  auth = { role: 'owner' }
  reply = { status: 'ok', results: [{ step: 'log_call', ok: true }] }
})

describe('OutcomeSheet', () => {
  it('Voicemail logs Left Message with a follow-up and refreshes the summary', async () => {
    await render()
    await click('Voicemail')
    await click('Log call')
    expect(sent[0].payload).toMatchObject({ outcome: 'Left Message', next_step: 'follow_up', complete_task_id: 't1' })
    expect(refreshed).toEqual([['c1', 'owner']])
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
    it('Done is disabled when there is no task to complete', async () => {
      await render({ completeTaskId: undefined })
      await click('Voicemail')
      expect(btn('Done').disabled).toBe(true)
      expect(document.body.textContent).toContain('No task to complete')
    })
    it('a failed complete_task does not repeat the note on retry', async () => {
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
  })
})
