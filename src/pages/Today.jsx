// Today (spec 2026-12-10 Today): one queue worked down to zero, in fixed
// groups and batches of 10, with the new-lead banner and hard dates above it
// and the day's numbers on the right. ?list=<key> filters to a saved list,
// which keeps its own batch (the main queue's batch survives a visit there).
// Nothing about the batch is resolved or saved until every source has loaded
// (data.ready): a half-loaded queue would form, and save, the wrong batch.
// A call logged anywhere (PostCallHost, the Dialer: call:logged) clears that
// contact's call rows. Files that finish in a CRM (estimates, Zoho tasks) go
// through the Open file sheet; only local kinds are marked done here.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTodayData } from '../lib/useTodayData'
import { useWorkbenchDay } from '../lib/useWorkbenchDay'
import { GROUPS, SAVED_LISTS, visibleQueue } from '../lib/todayQueue'
import { resolveBatch, markDone, loadBatchState, saveBatchState } from '../lib/todayBatch'
import { snoozeItem, isSnoozed } from '../lib/snooze'
import { loadCallTask } from '../lib/callTask'
import { onCallLogged } from '../lib/callLogged'
import { nextUpModel } from '../lib/workNext'
import { saveWorkItem } from '../lib/workItems'
import { localDateKey } from '../lib/crmActions'
import { buildWrap, movedToday, wrapDue } from '../lib/dayWrap'
import { valueIndex, itemValue } from '../lib/workValue'
import { showToast } from '../components/Toaster'
import Button from '../components/ui/Button'
import { Loading, SkeletonLines, SkeletonRows } from '../components/ui/Skeleton'
import { Sheet, quickActionTone } from '../components/QuickActions'
import NewMenu from '../components/NewMenu'
import { OutcomeForm } from '../components/OutcomeSheet'
import WorkLane from '../components/WorkLane'
import Dialer from '../components/Dialer'
import QueueRow from '../components/today/QueueRow'
import RightColumn from '../components/today/RightColumn'
import { NewLeadBanner, HardDates, WrapSheet } from './Workbench'

const PHONE_QUERY = '(max-width: 767px)'
function useIsPhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_QUERY)?.matches)
  useEffect(() => {
    const m = window.matchMedia?.(PHONE_QUERY)
    if (!m?.addEventListener) return undefined
    const on = () => setPhone(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return phone
}

// The swipe hint shows on the first 3 days Today opens on a phone.
const HINT_KEY = 'today-swipe-hint-days'
function useSwipeHint(on, day) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (!on) return
    try {
      const raw = JSON.parse(window.localStorage.getItem(HINT_KEY) || '[]')
      const days = Array.isArray(raw) ? raw : []
      if (days.includes(day)) return setShow(true)
      if (days.length >= 3) return setShow(false)
      window.localStorage.setItem(HINT_KEY, JSON.stringify([...days, day]))
      setShow(true)
    } catch {
      setShow(false)
    }
  }, [on, day])
  return on && show
}

// Files marked done here; the rest (estimate, mpg_task) finish in a CRM
// through the Open file sheet (WorkLane's finish and canDone).
const LOCAL_DONE = new Set(['application', 'custom', 'disclosed'])

const label = 'text-micro font-semibold uppercase tracking-[.5px]'

// The outcome sheet (OutcomeSheet's, plus the task the call completes, as
// PostCallHost shows it). task: undefined while it loads.
function CallOutcome({ item, task, onLogged, onClose }) {
  const busy = useRef(false)
  const onBusy = useCallback((b) => {
    busy.current = b
  }, [])
  return (
    <Sheet title="How did the call go?" subtitle={item.name} t={quickActionTone(item.book)} onClose={() => !busy.current && onClose()}>
      {task === undefined ? (
        <Loading label="Loading" className="py-6">
          <SkeletonLines lines={3} />
        </Loading>
      ) : (
        <>
          {task && <div className="mb-3 text-caption text-dim">Completes: {task.title || 'the task due today'}</div>}
          <OutcomeForm
            person={{ id: item.contactId, name: item.name, biz: item.book, stage: item.stage ?? null, phone: item.phone || null }}
            completeTaskId={task?.id}
            onCadence={!!item.cadence}
            attempt={item.attempt ?? null}
            onLogged={onLogged}
            onClose={onClose}
            onBusy={onBusy}
          />
        </>
      )}
    </Sheet>
  )
}

export default function Today() {
  const data = useTodayData()
  const [params, setParams] = useSearchParams()
  const wanted = params.get('list')
  const list = SAVED_LISTS.some((l) => l.key === wanted) ? wanted : null
  const view = list ?? 'main'
  const phone = useIsPhone()
  const day = localDateKey(new Date(data.now))
  const [outcome, setOutcome] = useState(null)
  const [openKey, setOpenKey] = useState(null)
  const [dialRun, setDialRun] = useState(null)
  const [wrapping, setWrapping] = useState(false)
  const [lines, setLines] = useState([])

  // ---- The batch (todayBatch.js). batchState is what's saved; r is today's
  // resolution of it against the visible queue, once the data is ready.
  const [batchState, setBatchState] = useState(loadBatchState)
  const savedJson = useRef(JSON.stringify(batchState ?? null))
  const keep = (s) => {
    savedJson.current = JSON.stringify(s)
    setBatchState(s)
    saveBatchState(s)
  }
  const done = useMemo(() => new Set(batchState?.day === day && Array.isArray(batchState.done) ? batchState.done : []), [batchState, day])
  const visible = useMemo(
    () => visibleQueue(data.items, { list, snoozes: data.snoozes, done, now: data.now }),
    [data.items, data.snoozes, list, done, data.now],
  )
  const r = useMemo(() => (data.ready ? resolveBatch(visible, batchState, day, view) : null), [data.ready, visible, batchState, day, view])
  // Save a batch that formed or changed. Keyed on the serialized state, so
  // saving it back (which resolves to the same state) doesn't loop.
  const resolvedJson = r ? JSON.stringify(r.state) : null
  useEffect(() => {
    if (!resolvedJson || resolvedJson === savedJson.current) return
    const s = JSON.parse(resolvedJson)
    savedJson.current = resolvedJson
    setBatchState(s)
    saveBatchState(s)
  }, [resolvedJson])

  const finishKeys = (itemKeys, line) => {
    let s = r?.state || batchState || { day, done: [], views: {} }
    for (const k of itemKeys) s = markDone(s, k)
    keep(s)
    if (line) setLines((l) => [...l, line])
    window.dispatchEvent(new Event('today:changed'))
  }
  const finish = (item, line) => finishKeys([item.key], line)

  const openOutcome = (item) => {
    setOutcome({ item, task: undefined })
    loadCallTask(item.contactId).then((task) => setOutcome((o) => (o?.item.key === item.key ? { ...o, task: task || null } : o)))
  }
  const onDone = async (item) => {
    if (item.kind === 'handoff') return undefined
    if (item.kind === 'call') return openOutcome(item)
    if (item.kind === 'file') {
      if (!LOCAL_DONE.has(item.src?.kind)) return setOpenKey(item.src?.key || null)
      const { error } = await saveWorkItem(item.src, { status: 'done' })
      if (error) return showToast({ tone: 'error', text: `Couldn't save: ${error.message}` })
    }
    finish(item)
  }

  // Snoozed rows hide at once (pending) until the snoozes reload with them;
  // a failed snooze brings the row back. inFlight stops a second snooze of
  // the same row before the first returns.
  const [pending, setPending] = useState(() => new Set())
  const inFlight = useRef(new Set())
  const unpend = (key) => setPending((p) => (p.has(key) ? new Set([...p].filter((k) => k !== key)) : p))
  useEffect(() => {
    const byKey = new Map((data.snoozes || []).map((sn) => [sn.item_key, sn]))
    setPending((p) => {
      const left = [...p].filter((k) => !isSnoozed(byKey.get(k), data.now))
      return left.length === p.size ? p : new Set(left)
    })
  }, [data.snoozes, data.now])
  const onSnooze = async (item, choice, picked) => {
    if (inFlight.current.has(item.key)) return
    inFlight.current.add(item.key)
    setPending((p) => new Set([...p, item.key]))
    const current = (data.snoozes || []).find((s) => s.item_key === item.key) || null
    let res
    try {
      res = await snoozeItem(item, choice, { picked, current })
    } catch (e) {
      res = { error: e }
    }
    inFlight.current.delete(item.key)
    if (!res?.until) {
      unpend(item.key)
      return showToast({ tone: 'error', text: `Couldn't snooze: ${res?.error?.message || 'unknown error'}` })
    }
    window.dispatchEvent(new Event('today:changed'))
    if (res.error) {
      const what = item.kind === 'file' ? "the file's check-back day" : 'the dial list'
      showToast({ tone: 'partial', text: `Snoozed, but ${what} didn't update: ${res.error.message}` })
    }
  }

  const morning = useWorkbenchDay({ lists: data.lists, ready: data.ready, create: true, morning: null })
  const batch = (r?.batch || []).filter((i) => !pending.has(i.key))
  const left = r ? r.left - visible.filter((i) => pending.has(i.key)).length : 0
  const top = batch[0] || null
  const hint = useSwipeHint(phone, day)
  const chips = top && (top.kind === 'call' || top.kind === 'file') ? nextUpModel(top.src)?.chips || [] : []
  const context = chips.length ? chips.slice(0, 3).join(' · ') : null
  const dialable = batch.filter((i) => i.kind === 'call' && i.dial).map((i) => i.dial)
  const d = new Date(data.now)
  const pct = r && batch.length + r.doneCount ? Math.round((r.doneCount / (batch.length + r.doneCount)) * 100) : 0

  // ---- End-of-day wrap, as Workbench builds it.
  const index = useMemo(() => valueIndex(data.forecast || {}), [data.forecast])
  const closed = !!morning.saved?.closed_at
  const wrapModel = wrapping
    ? buildWrap({
        saved: morning.saved,
        lists: data.lists || [],
        filesDone: r?.doneCount ?? 0,
        callsLogged: data.touchedToday,
        moved: movedToday([...(data.dial?.rows || []), ...(data.work?.pipeline || [])], { now: data.now, valueOf: (id) => itemValue({ id }, index) }),
        hardOpen: (data.hard || []).length,
        gapNow: null,
        now: data.now,
      })
    : null

  // Shift+D done and Shift+S snooze to tomorrow, on the top row; never while
  // typing or with a sheet open (Workbench's guard).
  const keys = useRef({})
  keys.current = { top, onDone, onSnooze, items: data.items, finishKeys }
  useEffect(() => {
    const onKey = (e) => {
      const { top: t, onDone: done, onSnooze: snooze } = keys.current
      if (!t || e.metaKey || e.ctrlKey || e.altKey || !e.shiftKey) return
      if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('[role="dialog"]')) return
      const k = e.key.toLowerCase()
      if (k === 'd') done(t)
      else if (k === 's') snooze(t, 'tomorrow')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // A call logged elsewhere clears every call row for that contact.
  useEffect(
    () =>
      onCallLogged(({ contactId, line }) => {
        const { items, finishKeys: clear } = keys.current
        const hit = (items || []).filter((i) => i.kind === 'call' && i.contactId === contactId).map((i) => i.key)
        if (hit.length) clear(hit, line)
      }),
    [],
  )

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-ui text-dim">{d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <h1 className="text-display font-semibold text-heading">{phone && r ? `Today · ${left} left` : 'Today'}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button data-wrap-open variant={wrapDue(data.lists, data.now) && !closed ? 'primary' : 'secondary'} onClick={() => setWrapping(true)}>
            {closed ? 'Day closed' : 'Wrap up the day'}
          </Button>
          <NewMenu />
        </div>
      </header>

      {phone && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1" role="group" aria-label="Saved lists">
          {[{ key: null, label: 'All' }, ...SAVED_LISTS].map((l) => (
            <button
              key={l.key || 'all'}
              type="button"
              aria-pressed={list === l.key}
              onClick={() => setParams(l.key ? { list: l.key } : {})}
              className={`min-h-[36px] flex-none rounded-full border px-3 text-body font-semibold ${list === l.key ? 'border-heading bg-heading text-white' : 'border-line2 bg-panel text-ink2'}`}
            >
              {l.key === 'theme' && data.themeLabel ? data.themeLabel : l.label}
            </button>
          ))}
        </div>
      )}

      <NewLeadBanner lead={data.lead} now={data.now} onCall={() => data.lead && setDialRun({ items: [data.lead], start: 0 })} />
      <HardDates items={data.hard || []} loansById={data.loansById || new Map()} />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <section className="cc-card min-w-0 rounded-card border border-line bg-panel shadow-card" aria-label="Queue">
          <div className="flex flex-wrap items-center gap-3 rounded-t-card bg-panel2 px-4 py-3">
            <span data-left className="text-lead font-semibold">
              {r ? `${left} left` : 'Loading'}
            </span>
            {r && (
              <span data-done-today className="text-body text-dim">
                {r.doneCount} done today
              </span>
            )}
            <div data-batch-bar className="h-1.5 min-w-[120px] flex-1 rounded-full bg-[color:var(--line)]">
              <div className="h-1.5 rounded-full bg-heading" style={{ width: `${pct}%` }} />
            </div>
            {dialable.length > 0 && (
              <button type="button" onClick={() => setDialRun({ items: dialable, start: 0 })} className="text-body font-semibold text-chrome hover:underline">
                {list ? 'Power dial these' : 'Power dial the calls'}
              </button>
            )}
          </div>
          {data.extraError && r && <div className="border-t border-line px-4 py-2 text-caption text-warn-ink">Some items may be missing: {data.extraError}</div>}

          {!r ? (
            data.error && !data.loading ? (
              <div className="m-3 rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-body text-neg-ink">Couldn&apos;t load the queue: {data.error}</div>
            ) : (
              <Loading label="Loading your queue">
                <SkeletonRows rows={6} className="m-3" />
              </Loading>
            )
          ) : batch.length === 0 ? (
            <div className="px-4 py-10 text-center text-ui text-muted">Nothing left. Nice work.</div>
          ) : (
            <div className="pb-1">
              {r.n > 1 && <div className={`px-4 pt-3 ${label} text-dim`}>Batch {r.n}</div>}
              {GROUPS.map((g) => {
                const rows = batch.filter((i) => i.group === g.key)
                if (!rows.length) return null
                return (
                  <div key={g.key} data-group={g.key}>
                    <div className={`px-4 pt-3 ${label} ${g.key === 'overdue' ? 'text-neg-ink' : 'text-dim'}`}>{g.label}</div>
                    {rows.map((item) => (
                      <QueueRow
                        key={item.key}
                        item={item}
                        next={item.key === top.key}
                        context={item.key === top.key ? context : null}
                        now={data.now}
                        phone={phone}
                        onDone={onDone}
                        onSnooze={onSnooze}
                        onOpen={(it) => setOpenKey(it.src?.key || null)}
                      />
                    ))}
                  </div>
                )
              })}
            </div>
          )}
          {lines.length > 0 && (
            <div className="border-t border-line px-4 py-3 text-body text-muted">
              {lines.map((l, i) => (
                <div key={`${i}:${l}`}>{l}</div>
              ))}
            </div>
          )}
          {hint && r && batch.length > 0 && <div className="px-4 pb-3 text-caption text-dim">Swipe right when done. Swipe left to push to tomorrow.</div>}
        </section>

        <RightColumn numbers={data.numbers} quiet={data.quiet || []} drafts={data.drafts || []} now={data.now} />
      </div>

      {outcome && (
        <CallOutcome
          item={outcome.item}
          task={outcome.task}
          onClose={() => setOutcome(null)}
          onLogged={({ line } = {}) => finish(outcome.item, line)}
        />
      )}
      <WorkLane
        sheetOnly
        groups={data.groups || []}
        openKey={openKey}
        onOpenKey={setOpenKey}
        onChanged={data.work?.reload}
        onFinished={(file) => finishKeys([file.key])}
      />
      {dialRun && (
        <Dialer
          items={dialRun.items}
          start={dialRun.start}
          skipToday={data.dial?.skipToday}
          onClose={() => {
            setDialRun(null)
            data.reload()
          }}
        />
      )}
      {wrapping && wrapModel && (
        <WrapSheet
          model={wrapModel}
          closedAt={morning.saved?.closed_at || null}
          canClose={!!morning.saved}
          onClose={() => setWrapping(false)}
          onCloseDay={async (m) => {
            const { error } = await morning.closeDay(m)
            if (error) showToast({ tone: 'error', text: `Couldn't close the day: ${error.message}` })
            else {
              showToast({ tone: 'ok', text: 'Day closed. Unfinished items go first tomorrow.' })
              setWrapping(false)
            }
          }}
        />
      )}
    </div>
  )
}
