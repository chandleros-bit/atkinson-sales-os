// Make or edit a call block (specs/updog/04-screens/02-call-blocks.md): when,
// how long, who to focus on, and a preview of exactly who will be on it. The
// list saved is the list shown. Editing keeps the saved list until the focus
// or the length changes, which fills it again.
import { useEffect, useMemo, useState } from 'react'
import { Sheet, Chip, SubmitButton, inputCls, quickActionTone } from './QuickActions'
import { Loading, SkeletonRows } from './ui/Skeleton'
import { showToast } from './Toaster'
import { localDateKey } from '../lib/crmActions'
import { defaultStartTime, eventWhenLabel } from '../lib/contactEvents'
import { AREAS, LENGTHS, areaForDay, areaLabel, capacity, fillBlock, mixText } from '../lib/callBlocks'
import { loadBlockSources, saveCallBlock } from '../lib/callBlocksData'
import { useLeadRatings } from '../lib/useLeadRatings'
import { friendlyError } from '../lib/friendlyError'

const pad = (n) => String(n).padStart(2, '0')
const timeKey = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const at = (dayKey, time) => {
  const t = new Date(`${dayKey}T${time || '00:00'}:00`).getTime()
  return Number.isFinite(t) ? t : null
}
const weekdayArea = (dayKey) => areaForDay(new Date(`${dayKey}T12:00:00`).getDay())
const iconBtn = 'grid h-9 w-9 flex-none place-items-center rounded-lg text-muted hover:bg-hoverbg disabled:opacity-30'

function initial(block, dayKey) {
  if (block) {
    const d = new Date(block.starts_at)
    return { dayKey: localDateKey(d), time: timeKey(d), length: block.duration_min, areas: block.focus_areas, google: block.push_google }
  }
  const next = defaultStartTime()
  const future = dayKey && dayKey > next.dayKey
  const day = future ? dayKey : next.dayKey
  return { dayKey: day, time: future ? '10:00' : next.time, length: 60, areas: [weekdayArea(day)], google: true }
}

// block: the block to edit. dayKey: the day to start on for a new one.
export default function CallBlockSheet({ block = null, dayKey = null, onClose }) {
  const t = quickActionTone('bay')
  const [form, setForm] = useState(() => initial(block, dayKey))
  const [areasPicked, setAreasPicked] = useState(!!block)
  const [refill, setRefill] = useState(!block)
  const [src, setSrc] = useState(null)
  const ratings = useLeadRatings()
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [removed, setRemoved] = useState(() => new Set())
  const [added, setAdded] = useState([])
  const [order, setOrder] = useState([]) // contact ids, once a row is moved
  const [find, setFind] = useState('')
  const set = (patch) => setForm((f) => ({ ...f, ...patch }))
  const start = at(form.dayKey, form.time)
  const goodDay = /^\d{4}-\d{2}-\d{2}$/.test(form.dayKey) && at(form.dayKey, '12:00') != null

  useEffect(() => {
    if (!goodDay) return undefined
    let alive = true
    setSrc(null)
    setError(null)
    loadBlockSources(form.dayKey, block?.id).then(
      (s) => alive && setSrc(s),
      (e) => alive && setError(friendlyError(e)),
    )
    return () => {
      alive = false
    }
  }, [form.dayKey, goodDay, block?.id])

  const saved = useMemo(
    () => (block?.items || []).filter((i) => i.status === 'queued').sort((a, b) => a.position - b.position)
      .map((i) => ({ contactId: i.contact_id, name: i.contact?.name || '(no name)', area: i.focus_area, reason: i.reason })),
    [block],
  )
  const base = useMemo(() => {
    if (!refill) return saved
    if (!src || start == null) return []
    return fillBlock(form.areas, { ...src, ratings }, { at: start, size: Math.max(0, capacity(form.length) - added.length) })
  }, [refill, saved, src, ratings, start, form.areas, form.length, added.length])
  const list = useMemo(() => {
    const ids = new Set()
    const all = [...base, ...added].filter((i) => !removed.has(i.contactId) && !ids.has(i.contactId) && ids.add(i.contactId))
    const rank = new Map(order.map((id, i) => [id, i]))
    return all.map((i, n) => [i, rank.get(i.contactId) ?? order.length + n]).sort((a, b) => a[1] - b[1]).map(([i]) => i)
  }, [base, added, removed, order])

  const matches = useMemo(() => {
    const q = find.trim().toLowerCase()
    if (q.length < 2 || !src) return []
    const on = new Set(list.map((i) => i.contactId))
    return src.people.filter((p) => p.phone && !on.has(p.id) && String(p.name || '').toLowerCase().includes(q)).slice(0, 6)
  }, [find, src, list])

  const setDay = (day) => {
    set({ dayKey: day, ...(areasPicked || !at(day, '12:00') ? {} : { areas: [weekdayArea(day)] }) })
  }
  const toggleArea = (key) => {
    setAreasPicked(true)
    setRefill(true)
    set({ areas: form.areas.includes(key) ? form.areas.filter((a) => a !== key) : [...form.areas, key] })
  }
  const move = (i, by) => {
    const ids = list.map((x) => x.contactId)
    ;[ids[i], ids[i + by]] = [ids[i + by], ids[i]]
    setOrder(ids)
  }
  const remove = (id) => {
    if (added.some((a) => a.contactId === id)) setAdded((a) => a.filter((x) => x.contactId !== id))
    setRemoved((r) => new Set([...r, id]))
  }
  const addPerson = (p) => {
    setRemoved((r) => new Set([...r].filter((id) => id !== p.id)))
    setAdded((a) => [...a, { contactId: p.id, name: p.name, area: null, reason: null }])
    setFind('')
  }

  const save = async () => {
    if (start == null) return setError('Pick a day and time')
    if (start + form.length * 60_000 <= Date.now() || (block && start <= Date.now())) return setError('That time is in the past')
    setBusy(true)
    setError(null)
    try {
      await saveCallBlock({ id: block?.id, startsAt: start, durationMin: form.length, areas: form.areas, pushGoogle: form.google, list })
      showToast({ tone: 'ok', text: `Call block ${block ? 'saved' : 'added'} · ${eventWhenLabel(start)} · ${list.length} ${list.length === 1 ? 'person' : 'people'}` })
      onClose()
    } catch (e) {
      setError(friendlyError(e))
      setBusy(false)
    }
  }

  return (
    <Sheet title={block ? 'Edit call block' : 'New call block'} subtitle="Bayway" t={t} onClose={() => !busy && onClose()}>
      <div className="grid grid-cols-2 gap-2">
        <input type="date" aria-label="Day" value={form.dayKey} min={localDateKey(new Date())} onChange={(e) => setDay(e.target.value)} className={inputCls} />
        <input type="time" aria-label="Start" value={form.time} step={300} onChange={(e) => set({ time: e.target.value })} className={inputCls} />
      </div>

      <div className="mt-3 text-caption font-semibold text-dim">Length</div>
      <div className="mt-1 flex flex-wrap gap-2" role="group" aria-label="Length">
        {LENGTHS.map((n) => (
          <Chip key={n} t={t} active={form.length === n} onClick={() => { setRefill(true); set({ length: n }) }}>
            {n} min
          </Chip>
        ))}
      </div>

      <div className="mt-3 text-caption font-semibold text-dim">Focus</div>
      <div className="mt-1 flex flex-wrap gap-2" role="group" aria-label="Focus">
        {AREAS.map((a) => (
          <Chip key={a.key} t={t} active={form.areas.includes(a.key)} onClick={() => toggleArea(a.key)}>
            {a.label}
          </Chip>
        ))}
      </div>

      <label className="mt-3 flex min-h-[36px] items-center gap-2 text-body">
        <input type="checkbox" checked={form.google} onChange={(e) => set({ google: e.target.checked })} />
        Add to Google Calendar
      </label>

      <div className="mt-3 border-t border-line pt-3">
        {!src && !error ? (
          <Loading label="Finding people to call">
            <SkeletonRows rows={4} />
          </Loading>
        ) : (
          <>
            {list.length > 0 ? (
              <>
                <div data-mix className="text-body font-semibold">{mixText(list)}</div>
                <ol className="mt-1 max-h-[300px] overflow-y-auto">
                  {list.map((i, n) => (
                    <li key={i.contactId} data-block-person={i.contactId} className="flex items-center gap-1 border-b border-line py-1.5 last:border-b-0">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-body font-semibold">{i.name}</div>
                        <div className="truncate text-caption text-muted">{i.reason || areaLabel(i.area)}</div>
                      </div>
                      <button type="button" aria-label={`Move up: ${i.name}`} disabled={n === 0} onClick={() => move(n, -1)} className={iconBtn}>↑</button>
                      <button type="button" aria-label={`Move down: ${i.name}`} disabled={n === list.length - 1} onClick={() => move(n, 1)} className={iconBtn}>↓</button>
                      <button type="button" aria-label={`Remove: ${i.name}`} onClick={() => remove(i.contactId)} className={iconBtn}>✕</button>
                    </li>
                  ))}
                </ol>
              </>
            ) : (
              src && <div className="py-3 text-body text-muted">Nobody in these areas is due. Add people by name, or pick another focus.</div>
            )}
            {src && (
              <div className="mt-2">
                <input type="search" aria-label="Add a person" placeholder="Add a person by name" value={find} onChange={(e) => setFind(e.target.value)} className={inputCls} />
                {matches.map((p) => (
                  <button key={p.id} type="button" onClick={() => addPerson(p)} className="flex min-h-[40px] w-full items-center rounded-lg px-3 text-left text-body hover:bg-hoverbg">
                    {p.name}
                  </button>
                ))}
                {find.trim().length >= 2 && !matches.length && <div className="px-3 py-2 text-caption text-muted">No one else by that name with a phone number.</div>}
              </div>
            )}
          </>
        )}
      </div>

      {error && (
        <div role="alert" className="mt-3 rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-body text-neg-ink">
          {error}
        </div>
      )}
      <SubmitButton t={t} busy={busy} disabled={!list.length || start == null || !src} onClick={save}>
        {block ? 'Save call block' : 'Add call block'}
      </SubmitButton>
    </Sheet>
  )
}
