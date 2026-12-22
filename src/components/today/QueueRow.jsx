// One queue row (spec 2026-12-10 Today, section 4; visual notes). The top
// row of the batch is the night "next up" card. Phone rows swipe: right is
// Done, left is Tomorrow morning (section 9). A swipe only starts on a mostly
// sideways drag past a few pixels, so a tap or a vertical scroll never
// swipes, and the click that follows a swipe is swallowed.
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonClass } from '../ui/Button'
import Icon from '../Icon'
import { telHref } from '../../lib/phone'
import { callAttrs } from '../../lib/pendingCall'
import { openPerson } from '../../lib/openPerson'
import { SNOOZE_CHOICES, snoozeTag } from '../../lib/snooze'
import { localDateKey } from '../../lib/crmActions'
import { swipeAction } from '../../lib/todayPace'

const DOT = { bay: 'var(--bay)', mpg: 'var(--mpg)' }
const round = 'grid h-[34px] w-[34px] place-items-center rounded-full border border-line2 bg-panel text-ink2 hover:bg-hoverbg'
const nightPill = 'inline-flex min-h-[40px] items-center rounded-full border border-night-edge px-4 text-body font-semibold text-white hover:bg-night-raised'
// Movement (px) before a drag counts as a swipe or a scroll.
const SLOP = 8

function age(item, now) {
  const t = item.dueAt ?? item.at
  if (t == null) return { text: 'new', tone: 'warn' }
  const mins = Math.round((now - t) / 60_000)
  if (mins < 0) return { text: new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), tone: 'dim' }
  const late = item.group === 'overdue' ? 'neg' : 'dim'
  if (mins < 60) return { text: `${mins}m`, tone: late }
  const days = Math.floor(mins / 1440)
  return { text: days ? `${days}d` : `${Math.floor(mins / 60)}h`, tone: late }
}
const toneCls = { neg: 'text-neg-ink', warn: 'text-warn-ink', dim: 'text-dim' }

// A disclosure: the trigger shows or hides the four choices. Opening moves
// focus to the first choice; Escape or a choice returns it to the trigger; a
// press outside just closes it.
// A typed date fires a change per year digit (0002-12-20, 0020-...), so a
// pick waits for a whole date from today on.
function SnoozeMenu({ name, onPick, night, now }) {
  const today = localDateKey(new Date(now ?? Date.now()))
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const box = useRef(null)
  const trigger = useRef(null)
  const panel = useRef(null)
  const id = useId()
  const close = (refocus) => {
    setOpen(false)
    setPicking(false)
    if (refocus) trigger.current?.focus()
  }
  useEffect(() => {
    if (!open) return undefined
    panel.current?.querySelector('button')?.focus()
    const onDown = (e) => box.current && !box.current.contains(e.target) && close(false)
    const onKey = (e) => e.key === 'Escape' && close(true)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={box} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-label={`Snooze: ${name}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
        className={night ? nightPill : round}
      >
        {night ? 'Snooze' : <Icon name="clock" size={16} />}
      </button>
      {open && (
        <div ref={panel} id={id} data-snooze-menu className="absolute right-0 top-full z-20 mt-1 w-52 rounded-lg border border-line bg-panel p-1 text-[color:var(--text)] shadow-float">
          {SNOOZE_CHOICES.map((c) =>
            c.key === 'pick' && picking ? (
              <input
                key="date"
                type="date"
                aria-label="Snooze until"
                min={today}
                autoFocus
                className="w-full rounded-md border border-line2 px-2 py-2 text-body"
                onChange={(e) => {
                  const v = e.target.value
                  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < today) return
                  close(true)
                  onPick('pick', v)
                }}
              />
            ) : (
              <button
                key={c.key}
                type="button"
                data-snooze-choice={c.key}
                onClick={() => {
                  if (c.key === 'pick') return setPicking(true)
                  close(true)
                  onPick(c.key)
                }}
                className="min-h-[40px] w-full rounded-md px-3 text-left text-body hover:bg-hoverbg"
              >
                {c.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  )
}

function PrimaryAction({ item, night, onText }) {
  const cls = night ? 'inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-body font-semibold text-night' : `${buttonClass({ size: 'sm' })} min-h-[34px]`
  if (item.kind === 'reply' && item.email) {
    const href = `mailto:${item.email}${item.subject ? `?subject=${encodeURIComponent(`Re: ${item.subject}`)}` : ''}`
    return <a href={href} className={cls}>Reply</a>
  }
  if (item.kind === 'text') return <button type="button" onClick={() => onText(item)} className={cls}>{item.src?.opened_at ? 'Finish' : 'Send'}</button>
  // The Drafts page lists every waiting draft; it has no per-draft link.
  if (item.kind === 'handoff') return <Link to="/bayway/drafts" className={cls}>Review</Link>
  if (item.kind === 'file' || !item.phone) return null
  return (
    <a href={telHref(item.phone)} {...callAttrs({ id: item.contactId, book: item.book, name: item.name })} className={cls}>
      Call
    </a>
  )
}

// Pointer handlers for a phone row. onSwipe('done' | 'tomorrow').
// right: whether a right swipe (Done) is allowed.
function useSwipe(on, onSwipe, right = true) {
  const drag = useRef(null) // { x, y, id, swiping }
  const swallow = useRef(false)
  const [dx, setDx] = useState(0)
  if (!on) return { dx: 0, handlers: {} }
  const end = (e, cancelled) => {
    const d = drag.current
    drag.current = null
    setDx(0)
    if (!d?.swiping || cancelled) return
    swallow.current = true
    const act = swipeAction(right ? e.clientX - d.x : Math.min(0, e.clientX - d.x))
    if (act) onSwipe(act)
  }
  return {
    dx,
    handlers: {
      onPointerDown: (e) => {
        swallow.current = false
        if (e.button) return
        drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId, swiping: false }
      },
      onPointerMove: (e) => {
        const d = drag.current
        if (!d || d.id !== e.pointerId) return
        const mx = e.clientX - d.x
        const my = e.clientY - d.y
        if (!d.swiping) {
          // Mostly vertical: a scroll, not a swipe.
          if (Math.abs(my) >= Math.abs(mx) && Math.abs(my) > SLOP) {
            drag.current = null
            return
          }
          if (Math.abs(mx) <= SLOP) return
          d.swiping = true
          try {
            e.currentTarget.setPointerCapture?.(e.pointerId)
          } catch {
            // no capture (synthetic pointer): the row still tracks the move
          }
        }
        setDx(right ? mx : Math.min(0, mx))
      },
      onPointerUp: (e) => end(e, false),
      onPointerCancel: (e) => end(e, true),
      // The pointer click after a swipe would press whatever button was under
      // it. A keyboard press (detail 0) is never eaten.
      onClickCapture: (e) => {
        if (!swallow.current) return
        swallow.current = false
        if (e.detail === 0) return
        e.preventDefault()
        e.stopPropagation()
      },
    },
  }
}

// What a swipe reveals behind the row.
function SwipeStrip({ dx, left = 'Tomorrow' }) {
  if (!dx) return null
  const right = dx > 0
  return (
    <div aria-hidden="true" className={`absolute inset-0 flex items-center px-5 text-body font-semibold text-white ${right ? 'justify-start' : 'justify-end'}`} style={{ background: right ? 'var(--pos-ink)' : 'var(--warn-ink)' }}>
      {right ? 'Done' : left}
    </div>
  )
}

// onDone(item), onSnooze(item, choice, picked), onOpen(item) for files.
// A hand-off has no Done: it is finished by reviewing the draft, or by sending
// or skipping the text (onText(item) opens it).
// onSkip(item), for a call block: Skip takes Snooze's place (and the left
// swipe's), and the row shows no age.
export default function QueueRow({ item, next = false, context = null, now, onDone, onSnooze, onOpen, onText, onSkip = null, phone = false }) {
  const a = onSkip ? { text: '', tone: 'dim' } : age(item, now)
  const handed = item.kind === 'handoff' || item.kind === 'text'
  const canDone = !handed
  const { dx, handlers } = useSwipe(phone, (act) => (act === 'done' ? onDone(item) : onSkip ? onSkip(item) : onSnooze(item, 'tomorrow')), canDone)
  const strip = <SwipeStrip dx={dx} left={onSkip ? 'Skip' : undefined} />
  const slide = dx ? { transform: `translateX(${dx}px)` } : undefined
  const swipeCls = phone ? 'touch-pan-y select-none' : ''
  const tag = snoozeTag(item.snoozeCount)
  const tagChip = tag && <span data-snooze-tag className="flex-none rounded-full bg-warn-bg px-2 text-micro font-semibold text-warn-ink">{tag}</span>
  const name = item.contactId ? (
    <button type="button" onClick={() => openPerson(item.contactId)} className={`truncate text-left font-semibold hover:underline ${next ? 'text-white' : ''}`}>
      {item.name}
    </button>
  ) : (
    <span className={`truncate font-semibold ${next ? 'text-white' : ''}`}>{item.name}</span>
  )
  const sub = item.sub && <span data-reply-sub className="flex-none whitespace-nowrap text-dim">{item.sub}</span>
  const botChip = item.kind === 'handoff' && <span data-bot-chip className="flex-none rounded-full bg-[color:var(--chrome-soft)] px-2 text-micro font-semibold text-chrome">Bot</span>

  if (next && !handed) {
    return (
      <div data-row={item.key} data-next-up={item.key} className={`relative m-3 rounded-lg ${dx ? 'overflow-hidden' : ''} ${swipeCls}`} {...handlers}>
        {strip}
        <div className="relative flex flex-col gap-2 rounded-lg bg-night px-5 py-4 text-white" style={slide}>
          <div className="flex min-w-0 items-center gap-2">
            <span className="h-2 w-2 flex-none rounded-full" style={{ background: DOT[item.book] || 'var(--dim)' }} />
            <span className="min-w-0 truncate text-lead">{name}</span>
            {item.sub && <span data-reply-sub className="flex-none whitespace-nowrap text-body text-night-dim">{item.sub}</span>}
            {botChip}
            {tagChip}
            <span className="num ml-auto flex-none text-caption text-night-dim">{a.text}</span>
          </div>
          <div className="text-body text-night-soft">{item.why}</div>
          {context && <div className="text-caption text-night-dim">{context}</div>}
          <div className="flex flex-wrap gap-2">
            <PrimaryAction item={item} night />
            {item.kind === 'file' && (
              <button type="button" onClick={() => onOpen(item)} className={nightPill}>
                Open
              </button>
            )}
            {canDone && (
              <button type="button" aria-label={`Done: ${item.name}`} onClick={() => onDone(item)} className={nightPill}>
                Done
              </button>
            )}
            {onSkip ? (
              <button type="button" aria-label={`Skip: ${item.name}`} onClick={() => onSkip(item)} className={nightPill}>
                Skip
              </button>
            ) : (
              <SnoozeMenu night now={now} name={item.name} onPick={(c, p) => onSnooze(item, c, p)} />
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div data-row={item.key} className={`relative border-b border-line last:rounded-b-card last:border-b-0 ${dx ? 'overflow-hidden' : ''} ${swipeCls}`} {...handlers}>
      {strip}
      {/* Filled only while it slides over the strip, so the last row keeps the card's round corners. */}
      <div className={`relative flex items-center gap-3 px-4 py-3 ${dx ? 'bg-panel' : ''}`} style={slide}>
        <span className="h-2 w-2 flex-none rounded-full" style={{ background: DOT[item.book] || 'var(--dim)' }} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2 text-body">
            {name}
            {!phone && sub}
            {botChip}
            {!phone && tagChip}
          </div>
          {/* On a phone the tag moves down here, so a long name isn't cut to two letters. */}
          <div data-why className="flex min-w-0 items-center gap-2 text-body text-muted">
            {phone && tagChip}
            {phone && sub}
            <span className="truncate">{item.why}</span>
          </div>
        </div>
        <span className={`num flex-none text-caption ${toneCls[a.tone]}`}>{a.text}</span>
        <div className="flex flex-none items-center gap-1.5">
          <PrimaryAction item={item} onText={onText} />
          {item.kind === 'file' && (
            <button type="button" onClick={() => onOpen(item)} className={`${buttonClass({ variant: 'secondary', size: 'sm' })} min-h-[34px]`}>
              Open
            </button>
          )}
          {canDone && (
            <button type="button" aria-label={`Done: ${item.name}`} onClick={() => onDone(item)} className={round}>
              <Icon name="check" size={16} />
            </button>
          )}
          {onSkip ? (
            <button type="button" aria-label={`Skip: ${item.name}`} onClick={() => onSkip(item)} className={`${buttonClass({ variant: 'secondary', size: 'sm' })} min-h-[34px]`}>
              Skip
            </button>
          ) : (
            <SnoozeMenu now={now} name={item.name} onPick={(c, p) => onSnooze(item, c, p)} />
          )}
        </div>
      </div>
    </div>
  )
}
