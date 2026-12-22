// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const invoke = vi.fn()
vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => { const q = {}; for (const m of ['select', 'eq', 'in', 'gte', 'order', 'limit']) q[m] = () => q; q.maybeSingle = async () => ({ data: { value: { bay: true, mpg: true } }, error: null }); q.then = (r) => r({ data: [], error: null }); return q },
    functions: { invoke: (...a) => invoke(...a) },
  },
}))
vi.mock('./PersonSheet', () => ({ openPerson: () => {} }))
// The texts are signed with the signed-in user's first name.
let auth = { role: 'owner', userName: 'Chandler Atkinson' }
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth }))
const flagged = []
vi.mock('../lib/badNumbers', async (importOriginal) => ({
  ...(await importOriginal()),
  flagBadNumber: async (id, phone) => {
    flagged.push([id, phone])
    return { error: new Error('flag failed') }
  },
}))
const { default: Dialer } = await import('./Dialer')

const item = (o = {}) => ({ id: 'a', book: 'bay', kind: 'attempt', step: 1, calls: 0, dueAt: 0, label: 'Attempt 1', hint: 'speed to lead', textKey: 'a1', row: { id: 'a', name: 'Sam Golden', phone: '9137135946', stage: 'New Lead', business_id: 'bay', crm_profile_url: '#' }, ...o })
const ok = (steps) => ({ data: { status: 'ok', results: steps.map((step) => ({ step, ok: true })) }, error: null })
const button = (t) => [...document.querySelectorAll('button, a')].find((b) => b.textContent.trim().startsWith(t))
const click = (el) => act(async () => el.click())

async function open(items, extra = {}) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const onClose = vi.fn()
  const skipToday = vi.fn(async () => {})
  await act(async () => createRoot(host).render(React.createElement(Dialer, { items, start: 0, onClose, skipToday, ...extra })))
  return { onClose, skipToday }
}

beforeEach(() => {
  document.body.innerHTML = ''
  invoke.mockReset()
  flagged.length = 0
  auth = { role: 'owner', userName: 'Chandler Atkinson' }
  invoke.mockResolvedValue(ok(['log_call', 'set_stage']))
})

describe('Dialer', () => {
  it('logs a no answer, moves a New Lead to Attempted, then offers the attempt-1 text', async () => {
    await open([item()])
    expect(document.body.textContent).toContain('(913) 713-5946')
    expect(button('Call on phone').getAttribute('href')).toBe('tel:9137135946')
    await click(button('No answer'))
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'log_call', contact_id: 'a', payload: { outcome: 'No Answer', duration_min: 1, next_step: 'cadence', set_stage: 'attempted' } })
    const text = button('Text')
    expect(text.getAttribute('href')).toMatch(/^sms:9137135946\?&body=Hi%20Sam%2C%20this%20is%20Chandler/)
    invoke.mockResolvedValue(ok(['add_note']))
    await click(button('Log text'))
    expect(invoke.mock.calls[1][1].body).toMatchObject({ action: 'add_note', contact_id: 'a', payload: { body: expect.stringMatching(/^Texted: Hi Sam/) } })
  })

  it('parks a Bayway lead in Nurture on the fifth try', async () => {
    await open([item({ step: 5, calls: 4, label: 'Attempt 5', textKey: 'a5', row: { ...item().row, stage: 'Attempted' } })])
    invoke.mockResolvedValue(ok(['log_call', 'set_stage']))
    await click(button('Left voicemail'))
    expect(invoke.mock.calls[0][1].body.payload).toMatchObject({ outcome: 'Left Message', next_step: 'none', no_next_step_reason: 'Moving to Nurture', set_stage: 'nurture' })
    expect(document.querySelector('[role="status"]').textContent).toBe('Sam moved to nurture after 5 tries.')
    expect(button('Move to Nurture')).toBe(undefined)
  })

  it('a bad number on the fifth try parks too, without the Nurture/Lost offer', async () => {
    await open([item({ step: 5, calls: 4, label: 'Attempt 5', textKey: 'a5', row: { ...item().row, stage: 'Attempted' } })])
    await click(button('Bad number'))
    expect(invoke.mock.calls[0][1].body.payload).toMatchObject({ outcome: 'Bad Number', next_step: 'none', set_stage: 'nurture' })
    expect(document.body.textContent).toContain('Sam moved to nurture after 5 tries.')
    expect(button('Mark Lost')).toBe(undefined)
  })

  it('a bad number before the fifth try still offers Nurture and Lost', async () => {
    await open([item({ step: 2, calls: 1, label: 'Attempt 2', textKey: null, row: { ...item().row, stage: 'Attempted' } })])
    await click(button('Bad number'))
    expect(invoke.mock.calls[0][1].body.payload).toMatchObject({ outcome: 'Bad Number', next_step: 'none', no_next_step_reason: 'Bad number' })
    expect(button('Mark Lost')).toBeTruthy()
  })

  it('off the cadence, No answer logs the call with no follow-up task', async () => {
    await open([item({ kind: 'nurture', step: null, label: 'Nurture check-in', textKey: null, row: { ...item().row, stage: 'Nurture' } })])
    await click(button('No answer'))
    const p = invoke.mock.calls[0][1].body.payload
    expect(p).toMatchObject({ outcome: 'No Answer', next_step: 'none' })
    expect(p.follow_up).toBeUndefined()
  })

  it('a quick Bad number flags the number; a failed flag still moves on', async () => {
    await open([item({ step: 2, calls: 1, label: 'Attempt 2', textKey: null, row: { ...item().row, stage: 'Attempted' } })])
    await click(button('Bad number'))
    expect(flagged).toEqual([['a', '9137135946']])
    expect(button('Mark Lost')).toBeTruthy()
    expect(document.querySelector('[role="alert"]')).toBe(null)
  })

  it('other quick outcomes do not flag', async () => {
    await open([item()])
    await click(button('No answer'))
    expect(invoke).toHaveBeenCalledTimes(1)
    expect(flagged).toEqual([])
  })

  it('a refused Bad number does not flag', async () => {
    invoke.mockResolvedValue({ data: { status: 'error', results: [{ step: 'log_call', ok: false, error: 'FUB down' }] }, error: null })
    await open([item()])
    await click(button('Bad number'))
    expect(flagged).toEqual([])
  })

  it('a partly saved Bad number does not flag', async () => {
    invoke.mockResolvedValue({ data: { status: 'ok', results: [{ step: 'log_call', ok: true }, { step: 'set_stage', ok: false, error: 'FUB down' }] }, error: null })
    await open([item()])
    await click(button('Bad number'))
    expect(flagged).toEqual([])
  })

  it('the assistant does not flag', async () => {
    invoke.mockResolvedValue(ok(['log_call']))
    auth = { role: 'assistant', userName: 'Pat Doe' }
    await open([item()])
    await click(button('Bad number'))
    expect(flagged).toEqual([])
  })

  it('Bad number picked in the Talked form flags the lead phone', async () => {
    await open([item()])
    await click(button('Talked'))
    await click(button('Bad number'))
    await click(button('Log call'))
    expect(invoke.mock.calls[0][1].body.payload.outcome).toBe('Bad Number')
    expect(flagged).toEqual([['a', '9137135946']])
  })

  it('Talked opens the outcome form with Talked chosen', async () => {
    await open([item()])
    await click(button('Talked'))
    expect(document.querySelector('[aria-label="Outcome"] [aria-pressed="true"]').textContent).toBe('Talked')
  })

  it('Next leaves the Talked form without logging', async () => {
    await open([item(), item({ id: 'b', row: { ...item().row, id: 'b', name: 'Dawn Gast' } })])
    await click(button('Talked'))
    await click(button('Next'))
    expect(invoke).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('Dawn Gast')
    expect(document.querySelector('[aria-label="Outcome"]')).toBe(null)
  })

  it('Next, Skip and Not today wait while the Talked form saves, so no lead is skipped', async () => {
    let release
    invoke.mockReturnValue(new Promise((r) => (release = r)))
    await open([item(), item({ id: 'b', row: { ...item().row, id: 'b', name: 'Dawn Gast' } }), item({ id: 'c', row: { ...item().row, id: 'c', name: 'Lee Park' } })])
    await click(button('Talked'))
    await click(button('Log call'))
    expect(button('Next').disabled).toBe(true)
    expect(button('Skip').disabled).toBe(true)
    expect(button('Not today').disabled).toBe(true)
    await act(async () => release(ok(['log_call'])))
    expect(document.body.textContent).toContain('Dawn Gast')
    expect(document.body.textContent).not.toContain('Lee Park')
  })

  it('the footer waits for a quick outcome too', async () => {
    let release
    invoke.mockReturnValue(new Promise((r) => (release = r)))
    await open([item()])
    await click(button('No answer'))
    expect(button('Next').disabled).toBe(true)
    await act(async () => release(ok(['log_call'])))
    expect(button('Next').disabled).toBe(false)
  })

  it('a request that cannot be built shows the error without Retry', async () => {
    await open([item({ id: null })])
    await click(button('No answer'))
    expect(document.querySelector('[role="alert"]').textContent).toContain('Missing contact')
    expect(button('Retry')).toBe(undefined)
  })

  it('Talked moves focus into the form', async () => {
    await open([item()])
    await click(button('Talked'))
    expect(document.activeElement.getAttribute('aria-label')).toBe('Note')
  })

  it('Talked logs a conversation with the follow-up and moves to the next lead', async () => {
    invoke.mockResolvedValue(ok(['log_call', 'push_task']))
    await open([item()])
    await click(button('Talked'))
    await click(button('3 days'))
    await click(button('Log call'))
    const body = invoke.mock.calls[0][1].body
    expect(body).toMatchObject({ action: 'log_call', contact_id: 'a', payload: { outcome: 'Interested', next_step: 'follow_up', set_stage: 'attempted' } })
    expect(document.body.textContent).toContain('Done for now')
    expect(document.body.textContent).toContain('1 calls · 1 connected')
  })

  it('skips, takes a lead off for today, and ends with a summary', async () => {
    const { skipToday, onClose } = await open([item(), item({ id: 'b', row: { ...item().row, id: 'b', name: 'Dawn Gast' } })])
    await click(button('Not today'))
    expect(skipToday).toHaveBeenCalledWith('a')
    expect(document.body.textContent).toContain('Dawn Gast')
    await click(button('Next'))
    expect(document.body.textContent).toContain('Done for now')
    await click(button('Close'))
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps Nurture and Lost to leads: a realtor with a bad number just moves on', async () => {
    invoke.mockResolvedValue(ok(['log_call']))
    await open([item({ kind: 'new_realtor', step: null, calls: 0, label: 'New realtor · intro call', textKey: 'new_realtor', row: { ...item().row, stage: null } })])
    await click(button('Bad number'))
    expect(invoke.mock.calls[0][1].body.payload).toMatchObject({ outcome: 'Bad Number' })
    expect(button('Move to Nurture')).toBe(undefined)
    expect(button('Mark Lost')).toBe(undefined)
  })

  it('announces call:logged after a quick outcome and after the Talked form, with the line', async () => {
    const heard = []
    const on = (e) => heard.push(e.detail)
    window.addEventListener('call:logged', on)
    await open([item({ step: 5, calls: 4, label: 'Attempt 5', textKey: 'a5', row: { ...item().row, stage: 'Attempted' } }), item({ id: 'b', row: { ...item().row, id: 'b', name: 'Dawn Gast' } })])
    await click(button('Left voicemail'))
    expect(heard).toEqual([{ contactId: 'a', line: 'Sam moved to nurture after 5 tries.', outcome: 'voicemail' }])
    await click(button('Next'))
    invoke.mockResolvedValue(ok(['log_call', 'push_task']))
    await click(button('Talked'))
    await click(button('3 days'))
    await click(button('Log call'))
    window.removeEventListener('call:logged', on)
    expect(heard).toEqual([{ contactId: 'a', line: 'Sam moved to nurture after 5 tries.', outcome: 'voicemail' }, { contactId: 'b', line: null, outcome: 'talked' }])
  })

  it('does not announce call:logged on a CRM error', async () => {
    invoke.mockResolvedValue({ data: { status: 'error', results: [{ step: 'log_call', ok: false, error: 'FUB down' }] }, error: null })
    const heard = []
    const on = (e) => heard.push(e.detail)
    window.addEventListener('call:logged', on)
    await open([item()])
    await click(button('No answer'))
    window.removeEventListener('call:logged', on)
    expect(heard).toEqual([])
  })

  it('a lead due to move to Nurture parks on No answer, with no second Move to Nurture', async () => {
    await open([item({ kind: 'move_nurture', step: 5, calls: 5, label: '5 attempts, move to Nurture', textKey: null, row: { ...item().row, stage: 'Attempted' } })])
    await click(button('No answer'))
    expect(invoke.mock.calls[0][1].body.payload).toMatchObject({ outcome: 'No Answer', next_step: 'none', set_stage: 'nurture' })
    expect(document.querySelector('[role="status"]').textContent).toBe('Sam moved to nurture after 5 tries.')
    expect(button('Move to Nurture')).toBe(undefined)
  })

  it('shows a CRM error with Retry and stays on the lead', async () => {
    invoke.mockResolvedValue({ data: { status: 'error', results: [{ step: 'log_call', ok: false, error: 'FUB down' }] }, error: null })
    await open([item()])
    await click(button('No answer'))
    expect(document.querySelector('[role="alert"]').textContent).toContain('FUB down')
    expect(document.body.textContent).toContain('Sam Golden')
  })
  describe('Tuesday loan agents', () => {
    const loan = item({ id: 'b1', kind: 'loan_status', step: null, label: 'Loan status update', hint: 'never called', textKey: 'loan_status', row: { id: 'b1', name: 'Jo Ramirez', phone: '7135550100', stage: 'Disclosed', business_id: 'bay', crm_profile_url: '#' } })
    const agents = new Map([['b1', [
      { id: 'a1', contact_id: 'b1', kind: 'buyer_agent', name: 'Jane Smith', phone: '281-555-0100', matched_contact_id: 'r9', matched_phone: '2815550100' },
      { id: 'a2', contact_id: 'b1', kind: 'seller_agent', name: 'Sam Seller', phone: '832-555-0111', matched_contact_id: null, matched_phone: null },
    ]]])
    const agentRow = (name) => [...document.querySelectorAll('[data-agent]')].find((el) => el.textContent.includes(name))
    const inRow = (row, t) => [...row.querySelectorAll('button, a')].find((b) => b.textContent.trim() === t)

    it("logs a matched agent's call on their own record", async () => {
      invoke.mockResolvedValue(ok(['log_call']))
      await open([loan], { agents, agentsChecked: true })
      const jane = agentRow('Jane Smith')
      expect(inRow(jane, 'Call').getAttribute('href')).toBe('tel:2815550100')
      expect(decodeURIComponent(inRow(jane, 'Text').getAttribute('href'))).toContain("Quick check in on Jo Ramirez's loan")
      await click(inRow(jane, 'Voicemail'))
      const body = invoke.mock.calls[0][1].body
      expect(body).toMatchObject({ action: 'log_call', contact_id: 'r9', payload: { outcome: 'Left Message', next_step: 'scheduled' } })
      expect(agentRow('Jane Smith').textContent).toContain('Logged: Voicemail')
    })

    it('logs an unmatched agent as a note on the borrower', async () => {
      invoke.mockResolvedValue(ok(['add_note']))
      await open([loan], { agents, agentsChecked: true })
      await click(inRow(agentRow('Sam Seller'), 'Talked'))
      expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'add_note', contact_id: 'b1', payload: { body: "Called seller's agent Sam Seller: talked" } })
    })

    it("Talked on a loan drafts the buyer's agent an update from the note", async () => {
      await open([loan], { agents, agentsChecked: true })
      await click(button('Talked'))
      const note = document.querySelector('[aria-label="Note"]')
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(note, 'Appraisal came in')
        note.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const draft = document.querySelector('[data-agent-text]')
      expect(draft.textContent).toContain('Hi Jane, quick update on Jo Ramirez: Appraisal came in.')
      expect(draft.querySelector('a').getAttribute('href')).toMatch(/^sms:2815550100/)
    })

    it('asks for agents when FUB has none', async () => {
      await open([loan], { agents: new Map(), agentsChecked: true })
      expect(document.querySelector('[data-agent-calls]').textContent).toContain('Add agents in FUB')
    })

    it('shows no agent block outside the loan list', async () => {
      await open([item()], { agents, agentsChecked: true })
      expect(document.querySelector('[data-agent-calls]')).toBe(null)
    })
  })
})
