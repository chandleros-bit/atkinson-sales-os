// @vitest-environment jsdom
// The PersonSheet shim: `openPerson` still comes from here, and an inline
// <PersonSheet id onClose /> (search, + New, the work lanes) hands the id to
// RecordHost once and lets its caller forget it.
import { describe, it, expect, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act, StrictMode } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const opened = []
vi.mock('../lib/openPerson', () => ({ openPerson: (id) => opened.push(id), onOpenPerson: () => () => {} }))
const { default: PersonSheet, openPerson } = await import('./PersonSheet')

describe('PersonSheet shim', () => {
  it('re-exports openPerson', () => {
    openPerson('c3')
    expect(opened).toEqual(['c3'])
    opened.length = 0
  })
  it('opens the record once (even in StrictMode), then closes itself', async () => {
    const onClose = vi.fn()
    const host = document.createElement('div')
    await act(async () =>
      createRoot(host).render(
        <StrictMode>
          <PersonSheet id="c1" onClose={onClose} />
        </StrictMode>,
      ),
    )
    expect(opened).toEqual(['c1'])
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(host.innerHTML).toBe('')
  })
})
