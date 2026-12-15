// Settings card: senders that never count as a reply (Arive, title, lender
// systems). Full addresses or @domain. noreply, no-reply, notifications and
// mailer-daemon are always ignored. Spec 2026-12-10 Replies.
import { useEffect, useRef, useState } from 'react'
import { supabase, isDemoMode } from '../lib/supabase'
import Button from './ui/Button'

const VALID = /^(@[a-z0-9.-]+\.[a-z]{2,}|[^@\s<>,]+@[a-z0-9.-]+\.[a-z]{2,})$/
const validAddress = (v) => VALID.test(v) && !v.includes('..')

export default function AutomatedSenders() {
  const [list, setList] = useState([])
  const [draft, setDraft] = useState('')
  const [msg, setMsg] = useState(null)
  // Saving waits for the stored list: saving over a failed or pending load would erase it.
  const [loaded, setLoaded] = useState(isDemoMode)
  // One save at a time: a second click while one is in flight could overwrite it.
  const [saving, setSaving] = useState(false)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    if (isDemoMode) return undefined
    Promise.resolve(supabase.from('settings').select('value').eq('key', 'automated_senders').maybeSingle())
      .then(({ data, error }) => {
        if (!alive.current) return undefined
        if (error) return setMsg(`Could not load the saved list: ${error.message}`)
        setList(data?.value?.addresses || [])
        setLoaded(true)
      })
      .catch((e) => alive.current && setMsg(`Could not load the saved list: ${e?.message || e}`))
    return () => {
      alive.current = false
    }
  }, [])

  const save = async (next) => {
    if (!loaded || saving) return false
    setSaving(true)
    let error
    try {
      ;({ error } = await supabase.from('settings').upsert({ key: 'automated_senders', value: { addresses: next } }, { onConflict: 'key' }))
    } catch (e) {
      error = e
    }
    if (!alive.current) return false
    setSaving(false)
    if (error) {
      setMsg(`Not saved: ${error.message || error}`)
      return false
    }
    setList(next)
    setMsg(null)
    return true
  }
  const add = async () => {
    const v = draft.trim().toLowerCase()
    if (!validAddress(v)) return setMsg('Use a full address or @domain')
    if (list.includes(v)) return setMsg('Already listed')
    // The draft stays until the save lands, so a failed save can be retried.
    if (await save([...list, v])) setDraft('')
  }

  return (
    <section className="mt-4 max-w-xl rounded-card border border-line bg-panel p-5 shadow-card">
      <h2 className="text-lead font-semibold">Automated senders</h2>
      <p className="mt-1 text-body text-muted">Email from these never shows as a reply. No-reply and notification senders are always left out.</p>
      <ul className="mt-3 flex flex-col">
        {list.map((a) => (
          <li key={a} className="flex items-center justify-between border-b border-line py-2 text-body last:border-b-0">
            <span>{a}</span>
            <button type="button" aria-label={`Remove ${a}`} onClick={() => save(list.filter((x) => x !== a))} disabled={saving || !loaded} className="text-caption font-semibold text-muted hover:text-[color:var(--text)] disabled:opacity-50">
              Remove
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <input
          aria-label="Address or @domain"
          placeholder="updates@titleco.com or @titleco.com"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          className="min-w-0 flex-1 rounded-lg border border-line2 bg-panel px-3 py-2 text-body"
        />
        <Button variant="secondary" className="rounded-full" onClick={add} disabled={saving || !loaded}>
          Add address
        </Button>
      </div>
      {msg && <div className="mt-2 text-caption text-neg-ink">{msg}</div>}
    </section>
  )
}
