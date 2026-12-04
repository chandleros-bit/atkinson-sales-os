// "Are you sure?" in the app's own look, instead of the browser's confirm()
// box. ConfirmHost is mounted once in Layout; anywhere in the app:
//
//   if (!(await askConfirm('Delete this visit?', { confirmLabel: 'Delete', danger: true }))) return
//
// It sits above sheets (z-dialog), so a confirm opened from a sheet shows on
// top and Escape closes the confirm first. Cancel has focus, so a stray Enter
// never deletes anything. With no host mounted (a component test, a page
// outside Layout) it falls back to the browser's confirm().
import { useEffect, useState } from 'react'
import Modal from './Modal'
import Button from './Button'

const hosts = new Set()

export function askConfirm(message, { title, confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false } = {}) {
  if (!hosts.size) return Promise.resolve(window.confirm(message))
  return new Promise((resolve) => {
    hosts.forEach((show) => show({ message, title, confirmLabel, cancelLabel, danger, resolve }))
  })
}

export function ConfirmHost() {
  const [ask, setAsk] = useState(null)

  useEffect(() => {
    const show = (next) =>
      setAsk((open) => {
        // A second question while one is open: the first counts as cancelled.
        open?.resolve(false)
        return next
      })
    hosts.add(show)
    return () => {
      hosts.delete(show)
      setAsk((open) => {
        open?.resolve(false)
        return null
      })
    }
  }, [])

  if (!ask) return null
  const answer = (yes) => {
    ask.resolve(yes)
    setAsk(null)
  }
  return (
    <Modal variant="dialog" layer="dialog" role="alertdialog" label={ask.title || ask.message} onClose={() => answer(false)} width="sm">
      {ask.title && <div className="text-ui font-semibold">{ask.title}</div>}
      <p className={`text-body ${ask.title ? 'mt-1 text-muted' : 'text-[color:var(--text)]'}`}>{ask.message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" autoFocus onClick={() => answer(false)}>
          {ask.cancelLabel}
        </Button>
        <Button variant={ask.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>
          {ask.confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}
