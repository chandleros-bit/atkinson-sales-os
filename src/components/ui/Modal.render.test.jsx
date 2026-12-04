// @vitest-environment jsdom
import React, { useState } from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import Modal, { _modalState } from './Modal'
import { ConfirmHost, askConfirm } from './ConfirmDialog'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let mounted = []
afterEach(async () => {
  for (const { root, host } of mounted) {
    await act(async () => root.unmount())
    host.remove()
  }
  mounted = []
  document.body.style.overflow = ''
})

async function render(ui) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push({ root, host })
  await act(async () => root.render(ui))
  return host
}

const key = (k, opts = {}) => act(async () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts })))

function Opener({ children }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button id="opener" onClick={() => setOpen(true)}>open</button>
      {open && children(() => setOpen(false))}
    </>
  )
}

describe('Modal', () => {
  it('is a labelled modal dialog that takes focus and gives it back', async () => {
    const host = await render(
      <Opener>
        {(close) => (
          <Modal label="New task" onClose={close}>
            <button id="a">A</button>
          </Modal>
        )}
      </Opener>,
    )
    const opener = host.querySelector('#opener')
    opener.focus()
    await act(async () => opener.click())
    const dialog = host.querySelector('[role="dialog"]')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.getAttribute('aria-label')).toBe('New task')
    expect(dialog.contains(document.activeElement)).toBe(true)
    expect(_modalState()).toEqual({ open: 1, locked: true })
    expect(document.body.style.overflow).toBe('hidden')

    await key('Escape')
    expect(host.querySelector('[role="dialog"]')).toBe(null)
    expect(document.activeElement).toBe(opener)
    expect(_modalState()).toEqual({ open: 0, locked: false })
    expect(document.body.style.overflow).toBe('')
  })

  it('gives focus back even when a field inside takes it with autoFocus', async () => {
    const host = await render(
      <Opener>
        {(close) => (
          <Modal label="Edit" onClose={close}>
            <input id="auto" autoFocus />
          </Modal>
        )}
      </Opener>,
    )
    const opener = host.querySelector('#opener')
    opener.focus()
    await act(async () => opener.click())
    expect(document.activeElement.id).toBe('auto')
    await key('Escape')
    expect(document.activeElement).toBe(opener)
  })

  it('keeps autoFocus under StrictMode and still gives focus back', async () => {
    const host = await render(
      <React.StrictMode>
        <Opener>
          {(close) => (
            <Modal label="Edit" onClose={close}>
              <input id="auto" autoFocus />
            </Modal>
          )}
        </Opener>
      </React.StrictMode>,
    )
    const opener = host.querySelector('#opener')
    opener.focus()
    await act(async () => opener.click())
    expect(document.activeElement.id).toBe('auto')
    expect(_modalState().open).toBe(1)
    await key('Escape')
    expect(document.activeElement).toBe(opener)
    expect(_modalState()).toEqual({ open: 0, locked: false })
  })

  it('keeps Tab inside the panel', async () => {
    const host = await render(
      <Modal label="x" onClose={() => {}}>
        <button id="first">1</button>
        <button id="last">2</button>
      </Modal>,
    )
    host.querySelector('#last').focus()
    await key('Tab')
    expect(document.activeElement.id).toBe('first')
    await key('Tab', { shiftKey: true })
    expect(document.activeElement.id).toBe('last')
  })

  it('closes on the backdrop, but not while it is not dismissible', async () => {
    const onClose = vi.fn()
    const host = await render(<Modal label="x" onClose={onClose} dismissible={false}><p>hi</p></Modal>)
    await act(async () => host.querySelector('[data-backdrop]').click())
    await key('Escape')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('lets the top overlay alone answer Escape', async () => {
    const under = vi.fn()
    const over = vi.fn()
    await render(
      <>
        <Modal label="sheet" onClose={under}><input id="u" /></Modal>
        <Modal label="confirm" layer="dialog" onClose={over}><button id="o">ok</button></Modal>
      </>,
    )
    await key('Escape')
    expect(over).toHaveBeenCalledTimes(1)
    expect(under).not.toHaveBeenCalled()
  })

  it('keeps page shortcuts from seeing keys typed in the dialog', async () => {
    const page = vi.fn()
    document.addEventListener('keydown', page)
    await render(<Modal label="x" onClose={() => {}}><input id="i" autoFocus /></Modal>)
    await key('Escape')
    expect(page).not.toHaveBeenCalled()
    document.removeEventListener('keydown', page)
  })
})

describe('askConfirm', () => {
  it('asks in the app and resolves with the answer', async () => {
    const host = await render(<ConfirmHost />)
    let answer
    await act(async () => {
      askConfirm('Delete this visit?', { confirmLabel: 'Delete', danger: true }).then((a) => (answer = a))
    })
    const box = host.querySelector('[role="alertdialog"]')
    expect(box.textContent).toMatch('Delete this visit?')
    // Cancel holds focus: Enter by accident never deletes.
    expect(document.activeElement.textContent).toBe('Cancel')
    const del = [...box.querySelectorAll('button')].find((b) => b.textContent === 'Delete')
    await act(async () => del.click())
    expect(answer).toBe(true)
    expect(host.querySelector('[role="alertdialog"]')).toBe(null)
  })

  it('counts Escape as no', async () => {
    await render(<ConfirmHost />)
    let answer
    await act(async () => {
      askConfirm('Discard?').then((a) => (answer = a))
    })
    await key('Escape')
    expect(answer).toBe(false)
  })

  it("uses the browser's confirm when no host is mounted", async () => {
    const spy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await expect(askConfirm('Sure?')).resolves.toBe(true)
    expect(spy).toHaveBeenCalledWith('Sure?')
    spy.mockRestore()
  })
})
