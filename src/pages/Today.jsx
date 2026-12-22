// Today (spec 2026-12-10 Today): one queue worked down to zero, in fixed
// groups and batches of 10, with the new-lead banner and hard dates above it
// and the day's numbers on the right. ?list=<key> filters to a saved list,
// which keeps its own batch (the main queue's batch survives a visit there).
// Nothing about the batch is resolved or saved until every source has loaded
// (data.ready; useTodayBatch.js owns that state).
// A call logged anywhere (PostCallHost, the Dialer: call:logged) clears that
// contact's call rows. Files that finish in a CRM (estimates, Zoho tasks) go
// through the Open file sheet; only local kinds are marked done here.
// While a call block runs (callBlocks.js), the main queue shows its people
// instead. The saved lists still open, and the queue's batch is kept.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTodayData } from '../lib/useTodayData'
import { useWorkbenchDay } from '../lib/useWorkbenchDay'
import { GROUPS, SAVED_LISTS } from '../lib/todayQueue'

// Parked lists (Release 1 #10) say how leads get there.
const EMPTY_LIST = {
  credit_repair: 'No one in credit repair with a check-on date. Set one when you move a lead to Credit Repair on the Pipeline.',
  waiting: 'No one waiting.',
}
import { useTodayBatch } from '../lib/useTodayBatch'
import { snoozeItem } from '../lib/snooze'
import { loadCallTask } from '../lib/callTask'
import { onCallLogged } from '../lib/callLogged'
import { nextUpModel } from '../lib/workNext'
import { saveWorkItem } from '../lib/workItems'
import { localDateKey } from '../lib/crmActions'
import { buildWrap, movedToday, wrapDue } from '../lib/dayWrap'
import { valueIndex, itemValue } from '../lib/workValue'
import { markReplyDone } from '../lib/replies'
import { showToast } from '../components/Toaster'
import Button from '../components/ui/Button'
import { Loading, SkeletonLines, SkeletonRows } from '../components/ui/Skeleton'
import { Sheet, quickActionTone } from '../components/QuickActions'
import NewMenu from '../components/NewMenu'
import { OutcomeForm } from '../components/OutcomeSheet'
import WorkLane from '../components/WorkLane'
import Dialer from '../components/Dialer'
import QueueRow from '../components/today/QueueRow'
import TextSheet from '../components/today/TextSheet'
import RightColumn from '../components/today/RightColumn'
import CallBlockSheet from '../components/CallBlockSheet'
import { blockCounts, blockRows, blockState, blockTimes, endedLine, runningBlock } from '../lib/callBlocks'
import { endBlock, markCalled, skipItem, useTodayBlocks } from '../lib/callBlocksData'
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
  const [newBlock, setNewBlock] = useState(false)
  const [texting, setTexting] = useState(null)

  const q = useTodayBatch({ ready: data.ready, items: data.items, snoozes: data.snoozes, view, day, now: data.now })

  // ---- Call block. Bayway's, so never on the MPG view.
  const { blocks, now: blockNow } = useTodayBlocks()
  const showBlocks = data.biz !== 'mpg'
  const running = showBlocks && !list ? runningBlock(blocks, blockNow) : null
  const blockItems = running ? blockRows(running, data.dial, blockNow) : []
  const counts = running ? blockCounts(running) : null
  const ended = showBlocks ? blocks.filter((b) => blockState(b, blockNow) === 'done').map(endedLine) : []
  const blockWrite = (p) => p.catch((e) => showToast({ tone: 'error', text: `Couldn't update the call block: ${e.message}` }))
  const onSkip = (item) => blockWrite(skipItem(item.itemId))

  const lines = [...ended, data.textsExpired, ...q.lines].filter(Boolean)

  const openOutcome = (item) => {
    setOutcome({ item, task: undefined })
    loadCallTask(item.contactId).then((task) => setOutcome((o) => (o?.item.key === item.key ? { ...o, task: task || null } : o)))
  }
  const onDone = async (item) => {
    if (item.kind === 'handoff' || item.kind === 'text') return undefined
    if (item.kind === 'call') return openOutcome(item)
    if (item.kind === 'file') {
      if (!LOCAL_DONE.has(item.src?.kind)) return setOpenKey(item.src?.key || null)
      if (!q.startLocal(item.key)) return undefined
      let res
      try {
        res = await saveWorkItem(item.src, { status: 'done' })
      } finally {
        q.endLocal(item.key)
      }
      if (res?.error) return showToast({ tone: 'error', text: `Couldn't save: ${res.error.message}` })
    }
    if (item.kind === 'reply') {
      const { error } = await markReplyDone(item)
      if (error) return showToast({ tone: 'error', text: `Couldn't save: ${error.message}` })
    }
    q.finishItems([item])
  }

  // The row hides at once; a failed snooze brings it back (useTodayBatch).
  const onSnooze = async (item, choice, picked) => {
    if (!q.startSnooze(item.key)) return
    const current = (data.snoozes || []).find((s) => s.item_key === item.key) || null
    let res
    try {
      res = await snoozeItem(item, choice, { picked, current })
    } catch (e) {
      res = { error: e }
    }
    q.endSnooze(item.key, !!res?.until)
    if (!res?.until) return showToast({ tone: 'error', text: `Couldn't snooze: ${res?.error?.message || 'unknown error'}` })
    window.dispatchEvent(new Event('today:changed'))
    if (res.error) {
      const what = item.kind === 'file' ? "the file's check-back day" : 'the dial list'
      showToast({ tone: 'partial', text: `Snoozed, but ${what} didn't update: ${res.error.message}` })
    }
  }

  const morning = useWorkbenchDay({ lists: data.lists, ready: data.ready, create: true, morning: null })
  const { left } = q
  const batch = running ? blockItems : q.batch
  // Hand-offs and texts are plain rows, never the night next-up card.
  const top = batch.find((i) => i.kind !== 'handoff' && i.kind !== 'text') || null
  const hint = useSwipeHint(phone, day)
  const chips = top && (top.kind === 'call' || top.kind === 'file') ? nextUpModel(top.src)?.chips || [] : []
  const context = chips.length ? chips.slice(0, 3).join(' · ') : null
  const dialable = batch.filter((i) => i.kind === 'call' && i.dial).map((i) => i.dial)
  const d = new Date(data.now)
  const handled = counts ? counts.calls + counts.skipped : q.doneCount
  const toGo = counts ? counts.left : batch.length
  const pct = toGo + handled ? Math.round((handled / (toGo + handled)) * 100) : 0

  // ---- End-of-day wrap, as Workbench builds it.
  const index = useMemo(() => valueIndex(data.forecast || {}), [data.forecast])
  const closed = !!morning.saved?.closed_at
  const wrapModel = wrapping
    ? buildWrap({
        saved: morning.saved,
        lists: data.lists || [],
        filesDone: q.filesDone,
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
  // In a block, Shift+S skips.
  keys.current = { top, onDone, onSnooze: running ? onSkip : onSnooze, clearContact: q.clearContact }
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
        keys.current.clearContact(contactId, line)
      }),
    [],
  )

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-ui text-dim">{d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <h1 className="text-display font-semibold text-heading">{phone && q.ready ? `Today · ${left} left` : 'Today'}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button data-wrap-open variant={wrapDue(data.lists, data.now) && !closed ? 'primary' : 'secondary'} onClick={() => setWrapping(true)}>
            {closed ? 'Day closed' : 'Wrap up the day'}
          </Button>
          {showBlocks && !running && (
            <Button variant="secondary" onClick={() => setNewBlock(true)}>
              + Call block
            </Button>
          )}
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
              {running ? `Call block · ${blockTimes(running)} · ${handled} of ${counts.total}` : q.ready ? `${left} left` : 'Loading'}
            </span>
            {q.ready && !running && (
              <span data-done-today className="text-body text-dim">
                {q.doneCount} done today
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
            {running && (
              <button type="button" onClick={() => blockWrite(endBlock(running.id))} className="text-body font-semibold text-muted hover:underline">
                End block
              </button>
            )}
          </div>
          {q.stale && data.error && (
            <div data-queue-error className="border-t border-line px-4 py-2 text-caption text-neg-ink">
              Couldn&apos;t refresh the queue: {data.error}. Showing the last batch.
            </div>
          )}
          {data.extraError && q.ready && <div className="border-t border-line px-4 py-2 text-caption text-warn-ink">Some items may be missing: {data.extraError}</div>}

          {!q.ready ? (
            data.error && !data.loading ? (
              <div className="m-3 rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-body text-neg-ink">Couldn&apos;t load the queue: {data.error}</div>
            ) : (
              <Loading label="Loading your queue">
                <SkeletonRows rows={6} className="m-3" />
              </Loading>
            )
          ) : batch.length === 0 ? (
            <div className="px-4 py-10 text-center text-ui text-muted">{running ? 'Everyone left on this block is snoozed or has a bad number.' : EMPTY_LIST[list] || 'Nothing left. Nice work.'}</div>
          ) : (
            <div className="pb-1">
              {q.n > 1 && !running && <div className={`px-4 pt-3 ${label} text-dim`}>Batch {q.n}</div>}
              {GROUPS.map((g) => {
                const rows = batch.filter((i) => i.group === g.key)
                if (!rows.length) return null
                return (
                  <div key={g.key} data-group={g.key}>
                    <div className={`px-4 pt-3 ${label} ${g.key === 'overdue' ? 'text-neg-ink' : 'text-dim'}`}>{running ? 'On this block' : g.label}</div>
                    {rows.map((item) => (
                      <QueueRow
                        key={item.key}
                        item={item}
                        next={!!top && item.key === top.key}
                        context={top && item.key === top.key ? context : null}
                        now={data.now}
                        phone={phone}
                        onDone={onDone}
                        onSnooze={onSnooze}
                        onSkip={running ? onSkip : null}
                        onText={setTexting}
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
          {hint && q.ready && batch.length > 0 && <div className="px-4 pb-3 text-caption text-dim">{running ? 'Swipe right when done. Swipe left to skip.' : 'Swipe right when done. Swipe left to push to tomorrow.'}</div>}
        </section>

        <RightColumn numbers={data.numbers} quiet={data.quiet || []} drafts={data.drafts || []} enrich={data.enrich} now={data.now} />
      </div>

      {outcome && (
        <CallOutcome
          item={outcome.item}
          task={outcome.task}
          onClose={() => setOutcome(null)}
          onLogged={({ line, outcome: how } = {}) => {
            blockWrite(markCalled(outcome.item.contactId, how))
            return q.clearContact(outcome.item.contactId, line) || q.finishItems([outcome.item], line)
          }}
        />
      )}
      <WorkLane
        sheetOnly
        groups={data.groups || []}
        openKey={openKey}
        onOpenKey={setOpenKey}
        onChanged={data.work?.reload}
        order={batch.filter((i) => i.kind === 'file').map((i) => i.src)}
        onFinished={(file) => q.finishKeys([file.key])}
      />
      {dialRun && (
        <Dialer
          items={dialRun.items}
          start={dialRun.start}
          skipToday={async (id) => {
            const item = blockItems.find((i) => i.contactId === id)
            await Promise.all([data.dial?.skipToday?.(id), item && onSkip(item)])
          }}
          onClose={() => {
            setDialRun(null)
            data.reload()
          }}
        />
      )}
      {texting && (
        <TextSheet
          key={texting.key}
          text={texting.src}
          hours={data.texting}
          phone={phone}
          onClose={() => {
            setTexting(null)
            data.reload()
          }}
          onDone={() => {
            q.finishItems([texting])
            setTexting(null)
          }}
        />
      )}
      {newBlock && <CallBlockSheet onClose={() => setNewBlock(false)} />}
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
