// Kept so the many `openPerson` imports (and their test mocks) keep working.
// The contact card is now the record page: RecordHost (side panel, or
// /people/:id on a phone) and the /people/:id page. Spec 2026-12-10 record page.
import { useEffect, useRef } from 'react'
import { openPerson } from '../lib/openPerson'

export { openPerson }

// Older callers (search, + New, the work lanes) render <PersonSheet id onClose />
// inline. Hand the id to RecordHost once, so every name opens the same panel
// (one at a time, Esc, Expand, full screen on a phone), and let the caller
// forget it at once so the same person can be opened again.
export default function PersonSheet({ id, onClose }) {
  const sent = useRef(false)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    if (sent.current || !id) return
    sent.current = true
    openPerson(id)
    close.current?.()
  }, [id])
  return null
}
