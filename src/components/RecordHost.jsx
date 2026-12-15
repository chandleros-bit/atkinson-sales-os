// Shows the record page as a right-side panel (no backdrop: the page behind
// stays usable), or, on a phone, goes to /people/:id full screen.
// Spec 2026-12-10 record page, section 2.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import RecordPage from './record/RecordPage'
import { onOpenPerson } from '../lib/openPerson'

const isPhone = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 767px)').matches

export function RecordHost() {
  const [id, setId] = useState(null)
  const navigate = useNavigate()

  useEffect(
    () =>
      onOpenPerson((next) => {
        if (isPhone()) {
          setId(null)
          navigate(`/people/${next}`)
        } else setId(next)
      }),
    [navigate],
  )

  // ?person=<id> (Slack alerts, briefing emails) opens that person once.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const linked = params.get('person')
    if (!linked) return
    params.delete('person')
    const qs = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`)
    if (isPhone()) navigate(`/people/${linked}`)
    else setId(linked)
  }, [navigate])

  // Esc closes the panel, but not when something inside already used the key
  // (the Move menu, a command preview) or a dialog is open: a dismissible one
  // stops the key itself; one that is mid-save (dismissible=false) lets it
  // through, and closing the panel under it would drop the save's result.
  useEffect(() => {
    if (!id) return undefined
    const onKey = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('[aria-modal="true"]')) return
      setId(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [id])

  if (!id) return null
  return (
    <aside aria-label="Person" className="fixed inset-y-0 right-0 z-drawer flex w-full max-w-[520px] flex-col border-l border-line bg-panel shadow-float">
      <RecordPage
        key={id}
        id={id}
        layout="panel"
        onClose={() => setId(null)}
        onExpand={() => {
          setId(null)
          navigate(`/people/${id}`)
        }}
      />
    </aside>
  )
}
