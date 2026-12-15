// @vitest-environment jsdom
// The record page's blocks, rendered with plain props. Plan 2's PersonSheet
// behaviours live here too: quiet from real touches, no quiet pill when the
// touch read failed, the stuck pill amber.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import React from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const pickerMounts = { n: 0 }
vi.mock('../TemperaturePicker', () => ({
  default: function TemperaturePicker() {
    React.useEffect(() => {
      pickerMounts.n += 1
    }, [])
    return React.createElement('div', { 'data-temp-picker': true })
  },
}))
vi.mock('../PersonLink', () => ({ default: ({ id, children }) => React.createElement('button', { 'data-person-link': id }, children) }))
vi.mock('../ScheduleEvent', () => ({ ScheduleButton: () => React.createElement('button', { 'data-action': 'book' }, 'Book') }))

const B = await import('./RecordBlocks')
const { factsFor } = await import('../../lib/recordFacts')
const { stageTrack } = await import('../../lib/stageTrack')
const { peopleFor } = await import('../../lib/recordState')

const NOW = Date.parse('2026-12-14T18:00:00Z')

let host
async function render(el) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => {
    createRoot(host).render(el)
  })
  return host
}
beforeEach(() => {
  document.body.innerHTML = ''
})
const h = React.createElement
const person = { id: 'c1', name: 'Cj Blackman', phone: '8325550100', email: 'cj@example.com' }
const header = (over = {}) =>
  h(B.RecordHeader, { person, biz: 'bay', subtitle: 'Bayway · Application Received', stageChip: 'Application Received', rating: null, health: null, bot: null, role: 'owner', onMove: () => {}, moveTargets: [{ key: 'a', label: 'Processing' }], ...over })
const type = (el, value) => {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}

describe('RecordHeader', () => {
  it('has Call, Text, Email, Book and Move stage for the owner, and Move opens the targets', async () => {
    const onMove = vi.fn()
    const el = await render(header({ onMove }))
    expect(['call', 'text', 'email', 'book', 'move'].every((a) => el.querySelector(`[data-action="${a}"]`))).toBe(true)
    expect(el.querySelector('[data-action="call"]').getAttribute('href')).toBe('tel:8325550100')
    expect(el.querySelector('[data-temp-picker]')).not.toBe(null)
    await act(async () => el.querySelector('[data-action="move"]').click())
    await act(async () => el.querySelector('[role="menuitem"]').click())
    expect(onMove).toHaveBeenCalledWith({ key: 'a', label: 'Processing' })
    expect(el.querySelector('[role="menu"]')).toBe(null)
  })

  it('the Move menu is a real menu: focus in, arrows, Escape and outside click close, focus back', async () => {
    const el = await render(header({ moveTargets: [{ key: 'a', label: 'Processing' }, { key: 'b', label: 'Closing' }] }))
    const trigger = el.querySelector('[data-action="move"]')
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu')
    await act(async () => trigger.click())
    const items = [...el.querySelectorAll('[role="menuitem"]')]
    expect(document.activeElement).toBe(items[0])
    const key = (k) => act(async () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })))
    await key('ArrowDown')
    expect(document.activeElement).toBe(items[1])
    await key('ArrowUp')
    expect(document.activeElement).toBe(items[0])
    await key('Escape')
    expect(el.querySelector('[role="menu"]')).toBe(null)
    expect(document.activeElement).toBe(trigger)
    await act(async () => trigger.click())
    await act(async () => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(el.querySelector('[role="menu"]')).toBe(null)
  })

  it('remounts the temperature picker when the temperature, amount or close month changes', async () => {
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    const again = (rating) => act(async () => root.render(header({ rating })))
    pickerMounts.n = 0
    await again({ temperature: 'hot', est_amount: 100, close_month: '2027-01' })
    expect(pickerMounts.n).toBe(1)
    await again({ temperature: 'hot', est_amount: 200, close_month: '2027-01' })
    expect(pickerMounts.n).toBe(2)
    await again({ temperature: 'hot', est_amount: 200, close_month: '2027-02' })
    expect(pickerMounts.n).toBe(3)
    await again({ temperature: 'hot', est_amount: 200, close_month: '2027-02' })
    expect(pickerMounts.n).toBe(3)
  })

  it('the name is an h1 by default and an h2 when asked (the side panel); links sit on the contact line', async () => {
    let el = await render(header())
    expect(el.querySelector('h1').textContent).toBe('Cj Blackman')
    document.body.innerHTML = ''
    el = await render(header({ heading: 'h2', links: h('a', { 'data-extra-link': true, href: '#' }, 'Open in Zoho ↗') }))
    expect(el.querySelector('h1')).toBe(null)
    expect(el.querySelector('h2').textContent).toBe('Cj Blackman')
    expect(el.querySelector('[data-contact-line] [data-extra-link]').textContent).toBe('Open in Zoho ↗')
  })

  it('gives the name the id it is asked for (the side panel is labelled by it)', async () => {
    let el = await render(header({ heading: 'h2', headingId: 'record-name-c1' }))
    expect(el.querySelector('h2').id).toBe('record-name-c1')
    document.body.innerHTML = ''
    el = await render(header())
    expect(el.querySelector('h1').hasAttribute('id')).toBe(false)
  })

  it('the assistant gets Call, Text, Email only, and a read-only temperature', async () => {
    const el = await render(header({ role: 'assistant', rating: { temperature: 'hot' } }))
    expect(el.querySelector('[data-action="book"]')).toBe(null)
    expect(el.querySelector('[data-action="move"]')).toBe(null)
    expect(el.querySelector('[data-action="call"]')).not.toBe(null)
    expect(el.querySelector('[data-temp-picker]')).toBe(null)
    expect(el.textContent).toContain('Hot')
  })

  it('greys Call and Text with no phone, Email with no email', async () => {
    const el = await render(header({ person: { ...person, phone: null, email: null } }))
    expect(el.querySelector('[data-action="call"]').getAttribute('aria-disabled')).toBe('true')
    expect(el.querySelector('[data-action="text"]').getAttribute('aria-disabled')).toBe('true')
    expect(el.querySelector('[data-action="email"]').getAttribute('aria-disabled')).toBe('true')
    expect(el.textContent).toContain('No phone')
  })

  it('shows the quiet pill red and the stuck pill amber (stuck only when not quiet)', async () => {
    let el = await render(header({ health: { quiet: { text: 'Quiet 9d / limit 5' }, stuck: { text: '9d in Processing' } } }))
    const q = el.querySelector('[data-health="quiet"]')
    expect(q.textContent).toBe('Quiet 9d / limit 5')
    expect(q.getAttribute('style')).toContain('--neg-ink')
    expect(el.querySelector('[data-health="stuck"]')).toBe(null)
    document.body.innerHTML = ''
    el = await render(header({ health: { quiet: null, stuck: { text: '9d in Processing' } } }))
    const s = el.querySelector('[data-health="stuck"]')
    expect(s.getAttribute('style')).toContain('--warn-ink')
    expect(s.getAttribute('style')).not.toContain('--neg-ink')
  })

  it('shows the bot chip, and says so when the draft read failed instead of showing nothing', async () => {
    let el = await render(header({ bot: { state: 'paused', text: "Bot paused: you're talking to Cj" } }))
    expect(el.querySelector('[data-bot-chip="paused"]').textContent).toBe("Bot paused: you're talking to Cj")
    document.body.innerHTML = ''
    el = await render(header({ bot: null, botFailed: true }))
    expect(el.querySelector('[data-bot-chip="error"]').textContent).toBe("Couldn't check the bot")
    document.body.innerHTML = ''
    el = await render(header({ bot: null }))
    expect(el.querySelector('[data-bot-chip]')).toBe(null)
  })
})

describe('NextStepCard', () => {
  it('shows a task with Call now, Tomorrow and Done', async () => {
    const onDone = vi.fn()
    const onTomorrow = vi.fn()
    const step = { kind: 'task', taskId: 't1', title: 'Send terms', overdue: 2, label: '2 days overdue' }
    const el = await render(h(B.NextStepCard, { step, person, biz: 'bay', onDone, onTomorrow }))
    expect(el.textContent).toContain('Send terms')
    expect(el.textContent).toContain('2 days overdue')
    expect(el.querySelector('a[data-call-id="c1"]').getAttribute('href')).toBe('tel:8325550100')
    const btn = (t) => [...el.querySelectorAll('button')].find((b) => b.textContent === t)
    await act(async () => btn('Tomorrow').click())
    await act(async () => btn('Done').click())
    expect(onTomorrow).toHaveBeenCalled()
    expect(onDone).toHaveBeenCalled()
  })

  it('a task card has no Tomorrow without a handler (the assistant)', async () => {
    const step = { kind: 'task', taskId: 't1', title: 'Send terms', overdue: 0, label: 'Due today' }
    const el = await render(h(B.NextStepCard, { step, person, biz: 'bay', onDone: () => {} }))
    expect([...el.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Done'])
  })

  it('the cadence card has no Tomorrow', async () => {
    const el = await render(h(B.NextStepCard, { step: { kind: 'cadence', title: 'Next call attempt', label: 'On the call cadence' }, person, biz: 'bay' }))
    expect([...el.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Done'])
  })

  it('"No next step" is amber with Add one', async () => {
    const onAdd = vi.fn()
    const el = await render(h(B.NextStepCard, { step: { kind: 'none', label: 'No next step' }, person, biz: 'bay', onAdd }))
    const card = el.querySelector('[data-next-step="none"]')
    expect(card.className).toContain('--warn-bg')
    expect(card.textContent).toContain('No next step')
    await act(async () => el.querySelector('button').click())
    expect(onAdd).toHaveBeenCalled()
  })

  it('Done can be disabled with a reason; Call now with no phone is a disabled button', async () => {
    const step = { kind: 'task', taskId: 't1', title: 'Send terms', overdue: 0, label: 'Due today' }
    const el = await render(h(B.NextStepCard, { step, person: { ...person, phone: null }, biz: 'bay', doneDisabled: 'No task to complete' }))
    const done = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Done')
    expect(done.disabled).toBe(true)
    expect(el.textContent).toContain('No task to complete')
    const call = el.querySelector('[data-call-now]')
    expect(call.tagName).toBe('BUTTON')
    expect(call.disabled).toBe(true)
  })

  it("says it couldn't load instead of claiming no next step", async () => {
    const el = await render(h(B.NextStepCard, { failed: true, step: { kind: 'none', label: 'No next step' }, person, biz: 'bay' }))
    expect(el.querySelector('[data-block-failed="next-step"]').textContent).toBe("Couldn't load")
    expect(el.textContent).not.toContain('No next step')
  })
})

describe('StageTrack', () => {
  it('marks passed, current and upcoming segments', async () => {
    const el = await render(h(B.StageTrack, { track: stageTrack('bay', 'Processing', null), biz: 'bay' }))
    const states = [...el.querySelectorAll('[data-segment]')].map((s) => s.getAttribute('data-segment'))
    expect(states).toContain('passed')
    expect(states.filter((s) => s === 'current')).toHaveLength(1)
    expect(states).toContain('upcoming')
    expect(el.querySelector('.sr-only').textContent).toBe('Current stage: Processing')
  })

  it('says when the stage is off the board, and when it could not load', async () => {
    let el = await render(h(B.StageTrack, { track: stageTrack('bay', 'Nurture', null), biz: 'bay' }))
    expect(el.textContent).toContain('Off the board: Nurture')
    document.body.innerHTML = ''
    el = await render(h(B.StageTrack, { track: stageTrack('bay', 'Processing', null), biz: 'bay', failed: true }))
    expect(el.querySelector('[data-block-failed="stage"]')).not.toBe(null)
    expect(el.querySelector('[data-segment]')).toBe(null)
  })
})

describe('FactsBlock', () => {
  const quick = () => factsFor({ biz: 'bay', quick: { program: 'FHA' }, source: 'Zillow' })
  const mpg = (raw) => factsFor({ biz: 'mpg', raw })

  it('shows Arive facts read-only', async () => {
    const facts = factsFor({ biz: 'bay', loan: { amount: 400000, purpose: 'Purchase', loan_type: 'DSCR', term_months: 360, updated_at: '2026-12-10T12:00:00Z' }, source: 'Zillow', now: NOW })
    const el = await render(h(B.FactsBlock, { facts, onSave: vi.fn() }))
    expect(el.querySelector('[data-fact="amount"]').textContent).toBe('$400,000')
    expect(el.querySelector('[data-fact-input]')).toBe(null)
    expect(el.textContent).toContain('From Arive')
  })

  it('saves a quick-fact picklist on change, and an input on blur only when changed', async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    const el = await render(h(B.FactsBlock, { facts: quick(), onSave }))
    await act(async () => type(el.querySelector('[data-fact-input="timeline"]'), 'Now'))
    expect(onSave).toHaveBeenCalledWith('timeline', 'Now')
    const input = el.querySelector('[data-fact-input="price_range"]')
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(onSave).toHaveBeenCalledTimes(1)
    await act(async () => type(input, '$300K'))
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(onSave).toHaveBeenLastCalledWith('price_range', '$300K')
  })

  it('shows a server refusal verbatim', async () => {
    const onSave = vi.fn().mockResolvedValue('Zoho said no: field locked')
    const el = await render(h(B.FactsBlock, { facts: quick(), onSave }))
    await act(async () => type(el.querySelector('[data-fact-input="timeline"]'), 'Now'))
    expect(el.querySelector('[data-fact-error="timeline"]').textContent).toBe('Zoho said no: field locked')
  })

  it('catches a thrown save and shows it', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('network down'))
    const el = await render(h(B.FactsBlock, { facts: quick(), onSave }))
    await act(async () => type(el.querySelector('[data-fact-input="timeline"]'), 'Now'))
    expect(el.querySelector('[data-fact-error="timeline"]').textContent).toContain('network down')
  })

  it('rejects an invalid money value without calling the server', async () => {
    const onSave = vi.fn()
    const el = await render(h(B.FactsBlock, { facts: mpg({}), onSave }))
    const input = el.querySelector('[data-fact-input="Monthly_Volume_1"]')
    await act(async () => type(input, 'lots'))
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(onSave).not.toHaveBeenCalled()
    expect(el.querySelector('[data-fact-error="Monthly_Volume_1"]').textContent).toMatch(/^Not saved: Monthly volume needs/)
  })

  it('saves a valid money value as shown, and clearing is allowed', async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    const el = await render(h(B.FactsBlock, { facts: mpg({ Monthly_Volume_1: 5000 }), onSave }))
    const input = el.querySelector('[data-fact-input="Monthly_Volume_1"]')
    await act(async () => type(input, '$25,000'))
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(onSave).toHaveBeenLastCalledWith('Monthly_Volume_1', '$25,000')
    await act(async () => type(input, ''))
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(onSave).toHaveBeenLastCalledWith('Monthly_Volume_1', '')
  })

  it('skips the write when the new value means the same as the old one', async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    const el = await render(h(B.FactsBlock, { facts: mpg({ Monthly_Volume_1: 25000 }), onSave }))
    const input = el.querySelector('[data-fact-input="Monthly_Volume_1"]')
    await act(async () => type(input, '25000'))
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(onSave).not.toHaveBeenCalled()
    await act(async () => type(input, '30000'))
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(onSave).toHaveBeenCalledWith('Monthly_Volume_1', '30000')
  })

  it('a legacy picklist value stays shown; saving it again is a no-op', async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    const el = await render(h(B.FactsBlock, { facts: mpg({ Current_Processor: 'Heartland' }), onSave }))
    const sel = el.querySelector('[data-fact-input="Current_Processor"]')
    expect(sel.value).toBe('Heartland')
    await act(async () => type(sel, 'Heartland'))
    expect(onSave).not.toHaveBeenCalled()
    expect(el.querySelector('[data-fact-error="Current_Processor"]')).toBe(null)
    await act(async () => type(sel, 'Square'))
    expect(onSave).toHaveBeenCalledWith('Current_Processor', 'Square')
  })

  it('blurring twice while a save is in flight saves once, and the control is busy', async () => {
    let done
    const onSave = vi.fn(() => new Promise((r) => { done = r }))
    const el = await render(h(B.FactsBlock, { facts: quick(), onSave }))
    const input = el.querySelector('[data-fact-input="price_range"]')
    await act(async () => type(input, '$300K'))
    const blur = () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    await act(async () => { blur(); blur() })
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(input.disabled).toBe(true)
    expect(input.getAttribute('aria-busy')).toBe('true')
    await act(async () => done(null))
    expect(input.disabled).toBe(false)
    expect(input.getAttribute('aria-busy')).not.toBe('true')
  })

  it('does not write the same value twice before the reload shows it', async () => {
    const onSave = vi.fn().mockResolvedValue(null)
    const el = await render(h(B.FactsBlock, { facts: quick(), onSave }))
    const input = el.querySelector('[data-fact-input="price_range"]')
    const blur = () => act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    await act(async () => type(input, '$300K'))
    await blur()
    await act(async () => type(input, '$300K'))
    await blur()
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('a refusal clears only the draft it saved', async () => {
    const onSave = vi.fn().mockResolvedValue('Refused')
    const el = await render(h(B.FactsBlock, { facts: quick(), onSave }))
    const input = el.querySelector('[data-fact-input="price_range"]')
    await act(async () => type(input, '$300K'))
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    expect(input.value).toBe('')
  })

  it('error lines are alerts tied to their control', async () => {
    const onSave = vi.fn().mockResolvedValue('Refused')
    const el = await render(h(B.FactsBlock, { facts: quick(), onSave }))
    await act(async () => type(el.querySelector('[data-fact-input="timeline"]'), 'Now'))
    const err = el.querySelector('[data-fact-error="timeline"]')
    expect(err.getAttribute('role')).toBe('alert')
    expect(el.querySelector('[data-fact-input="timeline"]').getAttribute('aria-describedby')).toBe(err.id)
  })

  it('hides the Saves to Zoho note when read-only', async () => {
    const el = await render(h(B.FactsBlock, { facts: mpg({}), onSave: vi.fn(), readOnly: true }))
    expect(el.querySelector('[data-facts-source]')).toBe(null)
  })

  it('Pricing has no blank choice, other picklists do', async () => {
    const el = await render(h(B.FactsBlock, { facts: mpg({ Dual_Pricing: true }), onSave: vi.fn() }))
    const opts = (k) => [...el.querySelector(`[data-fact-input="${k}"]`).options].filter((o) => !o.disabled).map((o) => o.value)
    expect(opts('Dual_Pricing')).toEqual(['Dual pricing', 'Standard'])
    expect(opts('Current_Processor')[0]).toBe('')
  })

  it('Source is read-only; the assistant can edit nothing', async () => {
    let el = await render(h(B.FactsBlock, { facts: mpg({ Lead_Source: 'Chandler' }), onSave: vi.fn() }))
    expect(el.querySelector('[data-fact="Lead_Source"]').textContent).toBe('Chandler')
    expect(el.querySelector('[data-fact-input="Lead_Source"]')).toBe(null)
    document.body.innerHTML = ''
    el = await render(h(B.FactsBlock, { facts: mpg({}), onSave: vi.fn(), readOnly: true }))
    expect(el.querySelector('[data-fact-input]')).toBe(null)
  })

  it("says it couldn't load instead of showing empty facts", async () => {
    const el = await render(h(B.FactsBlock, { facts: quick(), onSave: vi.fn(), failed: true }))
    expect(el.querySelector('[data-block-failed="facts"]').textContent).toBe("Couldn't load")
    expect(el.querySelector('[data-fact]')).toBe(null)
  })
})

describe('PeopleBlock and peopleFor', () => {
  it('lists agents (linked when matched), title company and co-borrower', async () => {
    const people = peopleFor({
      biz: 'bay',
      loan: { title_company: 'Acme Title', co_borrower_name: 'Pat Doe' },
      agents: [{ id: 1, kind: 'buyer_agent', name: 'Al', matched_name: 'Alan Agent', matched_contact_id: 'a1' }],
    })
    const el = await render(h(B.PeopleBlock, { people }))
    expect(el.querySelector('[data-person-link="a1"]').textContent).toBe('Alan Agent')
    expect(el.textContent).toContain("Buyer's agent")
    expect(el.textContent).toContain('Acme Title')
    expect(el.textContent).toContain('Pat Doe')
  })

  it('MPG lists the business and the lead contact by Designation, not the Zoho record owner; empty renders nothing', async () => {
    expect(peopleFor({ biz: 'mpg', raw: { Company: 'Joe Cafe', Owner: { name: 'Chandler' } } }).map((p) => p.role)).toEqual(['Business'])
    const people = peopleFor({ biz: 'mpg', raw: { Company: 'Lee Cafe', Designation: 'Owner', Owner: { name: 'Chandler' } }, name: 'Lee Park' })
    let el = await render(h(B.PeopleBlock, { people }))
    const rows = [...el.querySelectorAll('li')].map((li) => [...li.children].map((c) => c.textContent))
    expect(rows).toEqual([['Business', 'Lee Cafe'], ['Owner', 'Lee Park']])
    expect(el.textContent).not.toContain('Chandler')
    document.body.innerHTML = ''
    el = await render(h(B.PeopleBlock, { people: [] }))
    expect(el.innerHTML).toBe('')
    document.body.innerHTML = ''
    el = await render(h(B.PeopleBlock, { people: [], failed: true }))
    expect(el.querySelector('[data-block-failed="people"]')).not.toBe(null)
  })
})

describe('DocsBlock', () => {
  const needed = [
    { id: 1, name: 'Pay stubs', days: 6, label: '6 days' },
    { id: 2, name: 'Bank statements', days: 2, label: '2 days' },
  ]
  it('Bayway: lists outstanding docs, oldest in amber, with a reminder text link', async () => {
    const el = await render(h(B.DocsBlock, { biz: 'bay', person, needed }))
    expect(el.textContent).toContain('Pay stubs')
    expect(el.querySelector('[data-docs-reminder]').getAttribute('href')).toMatch(/^sms:8325550100\?&body=/)
    expect(decodeURIComponent(el.querySelector('[data-docs-reminder]').getAttribute('href'))).toContain('Pay stubs and Bank statements')
    const amber = [...el.querySelectorAll('li span.num')].filter((s) => s.className.includes('warn-ink'))
    expect(amber.map((s) => s.textContent)).toEqual(['6 days'])
  })

  it('Bayway: nothing outstanding renders nothing; a failed read says so', async () => {
    let el = await render(h(B.DocsBlock, { biz: 'bay', person, needed: [] }))
    expect(el.innerHTML).toBe('')
    document.body.innerHTML = ''
    el = await render(h(B.DocsBlock, { biz: 'bay', person, needed: [], failed: true }))
    expect(el.querySelector('[data-block-failed="docs"]')).not.toBe(null)
  })

  it('MPG: shows Statement status; none, blank, objects and junk read Not asked yet', async () => {
    let el = await render(h(B.DocsBlock, { biz: 'mpg', person, needed, statementStatus: 'Sending by text' }))
    expect(el.textContent).toContain('Sending by text')
    expect(el.querySelector('[data-docs-reminder]')).toBe(null)
    expect(el.textContent).not.toContain('Pay stubs')
    document.body.innerHTML = ''
    el = await render(h(B.DocsBlock, { biz: 'mpg', person, needed: [], statementStatus: { name: 'Uploaded' } }))
    expect(el.textContent).toContain('Uploaded')
    for (const v of ['-None-', '', null, undefined, { name: '-None-' }, 7]) {
      document.body.innerHTML = ''
      el = await render(h(B.DocsBlock, { biz: 'mpg', person, needed: [], statementStatus: v }))
      expect(el.textContent).toContain('Not asked yet')
    }
    document.body.innerHTML = ''
    el = await render(h(B.DocsBlock, { biz: 'mpg', person, needed: [], statementStatus: '', failed: true }))
    expect(el.querySelector('[data-block-failed="docs"]')).not.toBe(null)
    expect(el.textContent).not.toContain('Not asked yet')
  })
})

describe('WhereItStands', () => {
  it('shows the summary with its time, the empty state, and a failed read', async () => {
    let el = await render(h(B.WhereItStands, { summary: { summary: 'Waiting on pay stubs.', generated_at: '2026-12-13T15:00:00Z' } }))
    expect(el.textContent).toContain('Waiting on pay stubs.')
    expect(el.textContent).toContain('Updated')
    document.body.innerHTML = ''
    el = await render(h(B.WhereItStands, { summary: null }))
    expect(el.textContent).toContain('No summary yet')
    document.body.innerHTML = ''
    el = await render(h(B.WhereItStands, { summary: null, failed: true }))
    expect(el.querySelector('[data-block-failed="summary"]').textContent).toBe("Couldn't load")
    expect(el.textContent).not.toContain('No summary yet')
  })
})
