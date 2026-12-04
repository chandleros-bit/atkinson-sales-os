// Exit motion for things React removes at once (dialogs, sheets, the phone
// menu, toasts). Callers just stop rendering them; this leaves a copy behind
// that plays the exit (index.css: .os-leave-*) and then removes itself.
//
// The copy is inert and aria-hidden, takes no clicks, and lives for one
// motion duration. With reduced motion (or no motion tokens, as in tests) the
// durations are 0 and nothing is copied.
//
//   kind 'overlay'  a Modal root: fixed already, so it stays where it was
//   kind 'toast'    pinned to the toast's last on-screen box
import { useEffect, useLayoutEffect, useRef } from 'react'

export function leaveMs() {
  if (typeof window === 'undefined' || !window.getComputedStyle) return 0
  const ms = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dur-base'))
  return ms > 0 ? ms : 0
}

function playLeave({ clone, rect }, kind, ms) {
  clone.setAttribute('aria-hidden', 'true')
  clone.setAttribute('inert', '')
  // No second dialog/alert and no duplicate ids while it plays.
  for (const el of [clone, ...clone.querySelectorAll('[role], [id], [aria-modal]')]) {
    el.removeAttribute('role')
    el.removeAttribute('id')
    el.removeAttribute('aria-modal')
  }
  clone.classList.add('os-leave', `os-leave-${kind}`)
  if (kind === 'toast') {
    Object.assign(clone.style, { position: 'fixed', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, margin: '0' })
  }
  document.body.appendChild(clone)
  setTimeout(() => clone.remove(), ms + 50)
}

export function useLeaveAnimation(ref, kind) {
  const snap = useRef(null)
  // Layout cleanup runs while the node is still on the page: copy it and
  // note where it sat.
  useLayoutEffect(
    () => () => {
      const node = ref.current
      snap.current = node && leaveMs() ? { node, clone: node.cloneNode(true), rect: node.getBoundingClientRect() } : null
    },
    [ref],
  )
  // Passive cleanup runs after React removed it. Still on the page means
  // StrictMode's practice unmount, not a real close: no exit then.
  useEffect(
    () => () => {
      const s = snap.current
      snap.current = null
      if (!s || s.node.isConnected) return
      playLeave(s, kind, leaveMs())
    },
    [ref, kind],
  )
}
