// App-wide toasts, mounted once in Layout. They live outside the rows that
// fire them, so a toast survives the row disappearing (a completed task) or
// the page reloading its data after a write.
//
// Toasts stack (newest at the bottom, three at most), so a success can't
// replace an error you haven't read. Successes leave after 3.2 s; errors and
// partial failures stay until dismissed or retried. Errors are role="alert"
// so a screen reader interrupts for them; successes are role="status".
import { useEffect, useRef, useState } from 'react'
import { useLeaveAnimation } from '../lib/useLeaveAnimation'

const listeners = new Set()
const MAX = 3
const OK_MS = 3200
let nextId = 1

// toast: { tone: 'ok' | 'partial' | 'error', text, retry?: () => void }
export function showToast(toast) {
  listeners.forEach((fn) => fn(toast))
}

function Toast({ toast, onDismiss }) {
  const bad = toast.tone !== 'ok'
  // A new toast arriving re-renders this one; its timer must not restart.
  const dismiss = useRef(onDismiss)
  const box = useRef(null)
  useLeaveAnimation(box, 'toast')
  dismiss.current = onDismiss
  useEffect(() => {
    if (bad) return undefined
    const id = setTimeout(() => dismiss.current(), OK_MS)
    return () => clearTimeout(id)
  }, [bad])
  return (
    <div
      ref={box}
      role={bad ? 'alert' : 'status'}
      data-toast={toast.tone}
      className="os-toast-in pointer-events-auto flex max-w-[92vw] items-center gap-3 rounded-lg px-4 py-3 text-body font-semibold shadow-float"
      style={{ background: bad ? 'var(--neg-ink)' : 'var(--text)', color: 'var(--panel)' }}
    >
      <span>{toast.text}</span>
      {bad && toast.retry && (
        <button
          type="button"
          onClick={() => {
            onDismiss()
            toast.retry()
          }}
          className="min-h-[32px] rounded-md border border-white/60 px-2"
        >
          Retry
        </button>
      )}
      {bad && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="min-h-[32px] px-1">
          ✕
        </button>
      )}
    </div>
  )
}

// raised: on the record page, above its phone thumb bar while that shows
// (below 768px, md); the normal lift drops to the edge from 640px (sm).
export default function Toaster({ raised = false }) {
  const [toasts, setToasts] = useState([])

  useEffect(() => {
    const add = (toast) =>
      setToasts((list) => {
        const next = [...list, { ...toast, id: nextId++ }]
        if (next.length <= MAX) return next
        // Over the limit: drop the oldest success first, an error only if
        // every toast is one.
        const drop = next.findIndex((t) => t.tone === 'ok')
        return next.filter((_, i) => i !== (drop >= 0 ? drop : 0))
      })
    listeners.add(add)
    return () => listeners.delete(add)
  }, [])

  if (!toasts.length) return null
  return (
    <div
      className={`pointer-events-none fixed left-1/2 z-toast flex -translate-x-1/2 flex-col items-center gap-2 ${
        raised ? 'bottom-[calc(88px+env(safe-area-inset-bottom))] md:bottom-4' : 'bottom-[calc(72px+env(safe-area-inset-bottom))] sm:bottom-4'
      }`}
    >
      {toasts.map((t) => (
        <Toast key={t.id} toast={t} onDismiss={() => setToasts((list) => list.filter((x) => x.id !== t.id))} />
      ))}
    </div>
  )
}
