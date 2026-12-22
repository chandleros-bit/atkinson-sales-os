// @vitest-environment jsdom
// The send sheet: nothing is marked sent until the LO says so, quiet hours and
// STOP take the send button away, and a failed note never re-queues the text.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { resolveTexting } from '../../lib/textOutbox'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let STOPPED = false
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ userName: 'Pat Example' }) }))
vi.mock('../Toaster', () => ({ showToast: vi.fn() }))
vi.mock('../../lib/textStops', () => ({ useSmsHref: () => (p, b) => (STOPPED ? null : `sms:${p}?body=${encodeURIComponent(b)}`) }))
vi.mock('../../lib/textOutboxData', () => ({ markOpened: vi.fn(async () => true), markSent: vi.fn(async () => true), noteText: vi.fn(async () => null), skipText: vi.fn(async () => true) }))
const data = await import('../../lib/textOutboxData')
const { default: TextSheet } = await import('./TextSheet')

const DAY = Date.parse('2026-12-21T16:00:00Z')
const NIGHT = Date.parse('2026-12-22T05:00:00Z')
const text = (o = {}) => ({ id: 't1', contact_id: 'c1', to_phone_e164: '+17135550142', body: "Hi Sam, it's {me}.", label: 'Clear to close', contacts: { name: 'Sam Sample' }, ...o })
let host, root, onDone, onClose
beforeEach(() => {
  vi.clearAllMocks()
  STOPPED = false
  onDone = vi.fn()
  onClose = vi.fn()
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => act(() => root.unmount()))
const show = (o = {}) => act(async () => root.render(<TextSheet text={text(o.text)} hours={resolveTexting(null)} phone now={DAY} onDone={onDone} onClose={onClose} {...o.props} />))
const find = (label) => [...document.querySelectorAll('button, a')].find((b) => b.textContent === label)
const click = (label) => act(async () => { find(label).click() })

describe('TextSheet', () => {
  it('opens Messages, then asks whether it sent', async () => {
    await show()
    expect(document.querySelector('textarea').value).toBe("Hi Sam, it's Pat.")
    expect(find('Mark sent')).toBeUndefined()
    find('Open in Messages').addEventListener('click', (e) => e.preventDefault())
    await click('Open in Messages')
    expect(data.markOpened).toHaveBeenCalledWith('t1')
    expect(data.markSent).not.toHaveBeenCalled()
    await click('Mark sent')
    expect(data.markSent).toHaveBeenCalledWith('t1', "Hi Sam, it's Pat.")
    expect(data.noteText).toHaveBeenCalledWith('c1', "Hi Sam, it's Pat.")
    expect(onDone).toHaveBeenCalled()
  })
  it('has no send button outside texting hours, and Skip still works', async () => {
    await show({ props: { now: NIGHT } })
    expect(find('Open in Messages')).toBeUndefined()
    expect(document.querySelector('[data-text-blocked]').textContent).toContain('8 AM to 9 PM')
    await click('Skip')
    expect(data.skipText).toHaveBeenCalledWith('t1')
    expect(onDone).toHaveBeenCalled()
  })
  it('has no send button for someone who said STOP', async () => {
    STOPPED = true
    await show()
    expect(find('Open in Messages')).toBeUndefined()
    expect(document.querySelector('[data-text-blocked]').textContent).toContain('asked not to be texted')
  })
  it('keeps it sent when only the note fails, and retries just the note', async () => {
    data.noteText.mockResolvedValueOnce('FollowUpBoss is down')
    await show({ text: { opened_at: '2026-12-21T15:00:00Z' } })
    await click('Mark sent')
    expect(document.querySelector('[role=alert]').textContent).toContain('Marked sent')
    expect(onDone).not.toHaveBeenCalled()
    await click('Try the note again')
    expect(data.markSent).toHaveBeenCalledTimes(1)
    expect(onDone).toHaveBeenCalled()
  })
  it('says so when the text was already dealt with', async () => {
    data.markSent.mockResolvedValueOnce(false)
    await show({ text: { opened_at: '2026-12-21T15:00:00Z' } })
    await click('Mark sent')
    expect(document.querySelector('[role=alert]').textContent).toContain('already')
    expect(data.noteText).not.toHaveBeenCalled()
  })
  it('offers Copy on a computer', async () => {
    await show({ props: { phone: false } })
    expect(find('Copy message')).toBeTruthy()
    expect(find('Open in Messages')).toBeUndefined()
  })
})
