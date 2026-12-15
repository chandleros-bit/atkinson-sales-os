// Shows the record page as a right-side panel (no backdrop: the page behind
// stays usable), or, on a phone, goes to /people/:id full screen. A panel
// open when the window narrows to phone size becomes that page.
// Focus: the panel takes focus when it opens (and when it switches person),
// and gives it back to what opened it on Close or Esc. It is not modal, so
// there is no focus trap. Spec 2026-12-10 record page, section 2.
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import RecordPage from './record/RecordPage'
import { onOpenPerson } from '../lib/openPerson'
import { isDemoMode } from '../lib/supabase'
import { demoPerson } from '../lib/demoData'

const PHONE = '(max-width: 639px)'
const isPhone = () => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE).matches
const recordUrl = (id) => `/people/${encodeURIComponent(id)}`
// A ?person= value from outside the app: a contact id (uuid), or a sample
// person in demo mode. Anything else is dropped.
const linkable = (id) => /^[0-9a-f-]{36}$/i.test(id) || (isDemoMode && !!demoPerson(id))

export function RecordHost() {
  const [id, setId] = useState(null)
  const navigate = useNavigate()
  // navigate changes with every route change; the effects read it from here
  // instead of subscribing again each time.
  const nav = useRef(navigate)
  nav.current = navigate
  const panel = useRef(null)
  // What had focus before the panel opened, to give it back on close.
  const opener = useRef(null)
  const headingId = useId()

  const close = useCallback(() => {
    const back = opener.current
    opener.current = null
    setId(null)
    if (back?.isConnected) back.focus({ preventScroll: true })
  }, [])
  // Leaving the panel for the full page: focus goes with the new page.
  const goFull = useCallback((next) => {
    opener.current = null
    setId(null)
    nav.current(recordUrl(next))
  }, [])

  useEffect(() => onOpenPerson((next) => (isPhone() ? goFull(next) : setId(next))), [goFull])

  // ?person=<contact id> (Slack alerts, briefing emails) opens that person
  // once. The parameter is always removed; a value that isn't a contact id
  // is ignored.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (!params.has('person')) return
    const linked = params.get('person')
    params.delete('person')
    const qs = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`)
    if (!linkable(linked)) return
    if (isPhone()) goFull(linked)
    else setId(linked)
  }, [goFull])

  // Into the panel on open and on each new person. Runs after the opener's
  // own close work (search puts focus back on its button as it hands over),
  // so the panel wins; a focus already inside the panel keeps the first opener.
  useEffect(() => {
    const box = panel.current
    if (!id || !box) return
    const active = document.activeElement
    if (active && active !== document.body && !box.contains(active)) opener.current = active
    box.focus({ preventScroll: true })
  }, [id])

  // Esc closes the panel, but not when something inside already used the key
  // (the Move menu, a command preview) or a dialog is open: a dismissible one
  // stops the key itself; one that is mid-save (dismissible=false) lets it
  // through, and closing the panel under it would drop the save's result.
  useEffect(() => {
    if (!id) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[aria-modal="true"]')) return
      close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [id, close])

  // The window narrowing to phone size turns the panel into the full page.
  useEffect(() => {
    const m = id ? window.matchMedia?.(PHONE) : null
    if (!m?.addEventListener) return undefined
    const onChange = (e) => {
      if (e.matches) goFull(id)
    }
    m.addEventListener('change', onChange)
    return () => m.removeEventListener('change', onChange)
  }, [id, goFull])

  if (!id) return null
  return (
    <aside
      ref={panel}
      tabIndex={-1}
      aria-labelledby={headingId}
      aria-label="Person"
      className="fixed inset-y-0 right-0 z-drawer flex w-full max-w-[520px] flex-col border-l border-line bg-panel shadow-float outline-none"
    >
      <RecordPage key={id} id={id} layout="panel" headingId={headingId} onClose={close} onExpand={() => goFull(id)} />
    </aside>
  )
}
