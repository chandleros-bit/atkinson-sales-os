// The one overlay every sheet, dialog and the phone menu is built on, so they
// all behave alike:
// - Escape closes the top overlay only (a confirm over a sheet closes first).
// - Focus moves into the panel, Tab stays inside it, and focus goes back to
//   whatever opened it on close.
// - The page behind doesn't scroll (iOS scrolled under open sheets).
// - It enters and leaves with the shared motion (index.css: .os-*; the exit
//   is lib/useLeaveAnimation.js), which reduced motion turns off.
// - Clicking the backdrop closes it; a drag that starts in the panel doesn't.
//
// variant:
//   sheet   bottom sheet on phones, centred panel from 640px (most forms)
//   dialog  centred panel at every size
//   drawer  full-height panel from the left (phone menu)
//   bare    no panel styling; the caller lays it out (search palette)
// width: sm | md (default) | lg. className adds to the panel; don't use it
// for width, padding or background, which the variant already sets.
// dismissible=false ignores Escape and the backdrop (mid-save).
import { useEffect, useRef, useState } from 'react'
import { useLeaveAnimation } from '../../lib/useLeaveAnimation'

const stack = []
let locks = 0
let savedOverflow = ''

const FOCUSABLE =
  'a[href], area[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]'

const focusables = (root) =>
  [...root.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest('[inert], [hidden]'))

function lockScroll() {
  if (locks++ === 0) {
    savedOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
}
function unlockScroll() {
  if (--locks === 0) document.body.style.overflow = savedOverflow
}

const CONTAINER = {
  sheet: 'items-end justify-center sm:items-center sm:p-4',
  dialog: 'items-center justify-center p-4',
  drawer: 'items-stretch justify-start',
  bare: '',
}
// Bottom sheets clear the iPhone home bar.
const PANEL = {
  sheet: 'os-sheet-in max-h-[90vh] w-full overflow-y-auto rounded-t-card border border-line bg-panel shadow-float p-5 pb-[calc(20px+env(safe-area-inset-bottom))] sm:rounded-card sm:pb-5',
  dialog: 'os-dialog-in max-h-[90vh] w-full overflow-y-auto rounded-card border border-line bg-panel p-5 shadow-float',
  drawer: 'os-drawer-in h-full',
  bare: 'os-dialog-in',
}
// Spelled out so Tailwind sees each class.
const Z = { drawer: 'z-drawer', sheet: 'z-sheet', dialog: 'z-dialog', toast: 'z-toast' }
// Panel widths: sm 384px, md 448px, lg 576px. A sheet is full width on phones.
const WIDTH = {
  sheet: { sm: 'sm:max-w-sm', md: 'sm:max-w-md', lg: 'sm:max-w-xl' },
  dialog: { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-xl' },
}
const LAYER = { drawer: 'drawer', sheet: 'sheet', dialog: 'sheet', bare: 'sheet' }

export default function Modal({
  label,
  labelledBy,
  onClose,
  variant = 'sheet',
  width = 'md',
  layer,
  dismissible = true,
  className = '',
  containerClassName,
  style,
  role = 'dialog',
  children,
}) {
  const panel = useRef(null)
  const root = useRef(null)
  useLeaveAnimation(root, 'overlay')
  // Read at first render: an autoFocus child takes focus during commit, before
  // any effect could see what had focus before the overlay opened.
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement))
  const close = useRef(onClose)
  const canDismiss = useRef(dismissible)
  close.current = onClose
  canDismiss.current = dismissible

  useEffect(() => {
    const id = Symbol('modal')
    const node = panel.current
    stack.push(id)
    lockScroll()
    // autoFocus inside the panel wins; otherwise the panel itself takes focus
    // so a screen reader starts at the dialog's label.
    if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus({ preventScroll: true })

    const onKey = (e) => {
      if (stack[stack.length - 1] !== id) return
      if (e.key === 'Escape') {
        if (!canDismiss.current) return
        e.preventDefault()
        e.stopPropagation()
        close.current?.()
        return
      }
      if (e.key !== 'Tab' || !panel.current) return
      const items = focusables(panel.current)
      if (!items.length) {
        e.preventDefault()
        panel.current.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      if (e.shiftKey && (active === first || !panel.current.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !panel.current.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    // Capture, so page shortcuts (Workbench, Rate leads) never see a key that
    // belongs to the dialog.
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('keydown', onKey, true)
      const at = stack.indexOf(id)
      if (at >= 0) stack.splice(at, 1)
      unlockScroll()
      // Only on a real close. StrictMode's practice unmount leaves the panel
      // on the page; moving focus out then would lose autoFocus on remount.
      if (node?.isConnected) return
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [opener]) // opener is fixed at first render, so this still runs once per mount

  const onBackdrop = () => {
    if (canDismiss.current) close.current?.()
  }

  return (
    <div
      ref={root}
      data-modal={variant}
      className={`fixed inset-0 flex ${Z[layer || LAYER[variant]]} ${containerClassName ?? CONTAINER[variant]}`}
    >
      <div aria-hidden="true" data-backdrop className="os-backdrop absolute inset-0" onClick={onBackdrop} />
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className={`relative outline-none ${PANEL[variant]} ${WIDTH[variant]?.[width] || ''} ${className}`}
        style={style}
      >
        {children}
      </div>
    </div>
  )
}

// For tests: how many overlays are open and whether the page is locked.
export const _modalState = () => ({ open: stack.length, locked: locks > 0 })
