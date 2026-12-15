// @vitest-environment jsdom
// QueueRow: a typed snooze date waits for a whole date from today on (typing
// the year fires a change per digit), and on a phone the snoozed tag sits on
// the second line so the name keeps its room.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'
import QueueRow from './QueueRow'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const NOW = new Date('2026-12-10T10:00:00').getTime()
const item = { key: 'contact:a', kind: 'call', group: 'overdue', book: 'bay', contactId: 'a', name: 'Maria Gonzalez-Whitfield', phone: '7135550142', why: 'New lead, try 2 of 5', dueAt: NOW - 3600_000, snoozeCount: 3 }

let host
let root
async function render(props = {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () =>
    root.render(
      <MemoryRouter>
        <QueueRow item={item} now={NOW} onDone={() => {}} onSnooze={() => {}} onOpen={() => {}} {...props} />
      </MemoryRouter>,
    ),
  )
}
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

// What the browser does as each key lands in a date field.
async function typeDate(input, value) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  await act(async () => {
    set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

async function openPicker() {
  await act(async () => host.querySelector('[aria-label="Snooze: Maria Gonzalez-Whitfield"]').click())
  await act(async () => host.querySelector('[data-snooze-choice="pick"]').click())
  return host.querySelector('input[type="date"]')
}

describe('QueueRow snooze date', () => {
  it('waits for a whole date from today on before snoozing', async () => {
    const onSnooze = vi.fn()
    await render({ onSnooze })
    const input = await openPicker()
    expect(input.getAttribute('min')).toBe('2026-12-10')
    for (const partial of ['0002-12-20', '0020-12-20', '0202-12-20', '2026-12-09']) {
      await typeDate(input, partial)
      expect(onSnooze).not.toHaveBeenCalled()
      expect(host.querySelector('[data-snooze-menu]')).not.toBeNull()
    }
    await typeDate(input, '2026-12-20')
    expect(onSnooze).toHaveBeenCalledWith(item, 'pick', '2026-12-20')
    expect(host.querySelector('[data-snooze-menu]')).toBeNull()
  })

  it('today itself is a fine pick', async () => {
    const onSnooze = vi.fn()
    await render({ onSnooze })
    await typeDate(await openPicker(), '2026-12-10')
    expect(onSnooze).toHaveBeenCalledWith(item, 'pick', '2026-12-10')
  })
})

describe('QueueRow snoozed tag', () => {
  it('sits beside the name on a computer', async () => {
    await render()
    const tag = host.querySelector('[data-snooze-tag]')
    expect(tag.textContent).toBe('snoozed 3x')
    expect(tag.closest('[data-why]')).toBeNull()
  })

  it('moves to the second line on a phone so the name keeps its room', async () => {
    await render({ phone: true })
    const tags = host.querySelectorAll('[data-snooze-tag]')
    expect(tags).toHaveLength(1)
    expect(tags[0].closest('[data-why]')).not.toBeNull()
  })
})
