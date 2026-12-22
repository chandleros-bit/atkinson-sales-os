// The record page's blocks (spec 2026-12-10 record page, sections 3 and 4;
// visual notes). Each takes plain props; RecordPage wires the data.
// A block whose data failed to load (useRecord's failed[]) gets failed={true}
// and shows a quiet "Couldn't load" line rather than wrong or empty data.
import { useEffect, useRef, useState } from 'react'
import Button, { buttonClass } from '../ui/Button'
import { Pill } from '../HealthPills'
import TemperaturePicker from '../TemperaturePicker'
import { ScheduleButton } from '../ScheduleEvent'
import PersonLink from '../PersonLink'
import { formatPhone, telHref } from '../../lib/phone'
import { callAttrs } from '../../lib/pendingCall'
import { setStop, useSmsHref, useTextStops } from '../../lib/textStops'
import { TEMP_LABEL } from '../../lib/leadRatings'
import { docsReminderText } from '../../lib/recordState'
import { zohoValue } from '../../lib/recordFacts'
import { birthdayText, chipText } from '../../lib/occasions'

const BIZ = {
  bay: { soft: 'var(--bay-soft)', line: 'var(--bay-line)', ink: 'var(--bay-ink)', fill: 'var(--bay)' },
  mpg: { soft: 'var(--mpg-soft)', line: 'var(--mpg-line)', ink: 'var(--mpg-ink)', fill: 'var(--mpg)' },
}
const initials = (name) => String(name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
const secondaryBtn = buttonClass({ variant: 'secondary' })
const LABEL = 'text-micro font-semibold uppercase tracking-[.5px] text-dim'

function Failed({ block }) {
  return (
    <div data-block-failed={block} className="text-caption text-dim">
      Couldn't load
    </div>
  )
}

export function Card({ title, children, className = '', ...rest }) {
  return (
    <section className={`cc-card rounded-card border border-line bg-panel p-4 shadow-card ${className}`} {...rest}>
      {title && <h2 className={`${LABEL} mb-2`}>{title}</h2>}
      {children}
    </section>
  )
}

// Name, subtitle, chips, actions, phone and email, bot chip.
// health: recordHealth() output. botFailed: the draft read failed, so the bot
// state is unknown rather than absent. heading: 'h1' on a page, 'h2' in the
// side panel. links: extra links for the phone and email line (the CRM link,
// Log visit), kept out of the fixed action row.
export function RecordHeader({ person, biz, subtitle, stageChip, rating, health, bot, botFailed, role, onMove, moveTargets, phone, heading = 'h1', headingId, links, occasions = [] }) {
  const c = BIZ[biz] || BIZ.bay
  const text = useSmsHref()(person.phone, '', person.id)
  const Name = heading === 'h2' ? 'h2' : 'h1'
  const [moving, setMoving] = useState(false)
  const menuRef = useRef(null)
  const triggerRef = useRef(null)
  // One height from buttonClass, no competing min-h: 48px on a phone, 40px otherwise.
  const size = phone ? 'lg' : 'md'
  const secondary = buttonClass({ variant: 'secondary', size })
  const close = (refocus) => {
    setMoving(false)
    if (refocus) triggerRef.current?.focus()
  }
  useEffect(() => {
    if (!moving) return undefined
    menuRef.current?.querySelector('[role="menuitem"]')?.focus()
    const away = (e) => {
      if (!menuRef.current?.contains(e.target) && !triggerRef.current?.contains(e.target)) setMoving(false)
    }
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [moving])
  const onMenuKey = (e) => {
    const items = [...menuRef.current.querySelectorAll('[role="menuitem"]')]
    const at = items.indexOf(document.activeElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      close(true)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      items[(at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
    }
  }
  return (
    <header className="flex flex-col gap-3" data-record-header>
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid h-12 w-12 flex-none place-items-center rounded-full text-ui font-semibold" style={{ background: c.soft, color: c.ink }}>
          {initials(person.name)}
        </span>
        <div className="min-w-0">
          <Name id={headingId} className="truncate text-title font-semibold text-[color:var(--heading)]">{person.name || '(no name)'}</Name>
          <div className="truncate text-body text-muted">{subtitle}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {stageChip && (
          <span data-stage-chip className="rounded-full border px-3 py-1 text-caption font-semibold" style={{ background: c.soft, borderColor: c.line, color: c.ink }}>
            {stageChip}
          </span>
        )}
        {role === 'assistant' ? (
          rating?.temperature ? <span className="text-caption text-muted">{TEMP_LABEL[rating.temperature]}</span> : null
        ) : (
          <TemperaturePicker key={`${rating?.temperature || 'none'}|${rating?.est_amount ?? ''}|${rating?.close_month ?? ''}`} contactId={person.id} businessId={biz} rating={rating} />
        )}
        {health?.quiet ? (
          <Pill tone="neg" data-health="quiet">
            {health.quiet.text}
          </Pill>
        ) : health?.stuck ? (
          <Pill tone="warn" data-health="stuck">
            {health.stuck.text}
          </Pill>
        ) : null}
        {bot ? (
          <span data-bot-chip={bot.state} className="rounded-full bg-[color:var(--chrome-soft)] px-3 py-1 text-caption font-semibold text-[color:var(--chrome)]">
            {bot.text}
          </span>
        ) : botFailed ? (
          <span data-bot-chip="error" className="text-caption text-dim">
            Couldn't check the bot
          </span>
        ) : null}
        {occasions.map((o) => (
          <span key={o.key} data-occasion-chip={o.kind} className="rounded-full border border-line2 px-3 py-1 text-caption font-semibold">
            {chipText(o)}
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" data-actions>
        <a
          data-action="call"
          href={telHref(person.phone) || undefined}
          aria-disabled={!person.phone}
          {...callAttrs({ id: person.id, book: biz, name: person.name })}
          className={buttonClass({ size })}
        >
          Call
        </a>
        <a data-action="text" href={text || undefined} aria-disabled={!text} className={`${secondary} ${text ? '' : 'opacity-50'}`}>
          Text
        </a>
        <a data-action="email" href={person.email ? `mailto:${person.email}` : undefined} aria-disabled={!person.email} className={secondary}>
          Email
        </a>
        {role !== 'assistant' && (
          <>
            <ScheduleButton variant="record" businessId={biz} contactId={person.id} contactName={person.name} size={size} />
            <div className="relative">
              <button ref={triggerRef} type="button" data-action="move" aria-haspopup="menu" aria-expanded={moving} onClick={() => setMoving((v) => !v)} className={secondary}>
                Move stage
              </button>
              {moving && (
                <ul ref={menuRef} role="menu" onKeyDown={onMenuKey} className="absolute left-0 top-full z-20 mt-1 w-64 rounded-lg border border-line bg-panel p-1 shadow-float">
                  {moveTargets.map((t) => (
                    <li key={t.key}>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          close(true)
                          onMove(t)
                        }}
                        className="w-full rounded-md px-3 py-2 text-left text-body hover:bg-hoverbg"
                      >
                        {t.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
      <div data-contact-line className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body">
        {person.phone ? (
          <a href={telHref(person.phone)} {...callAttrs({ id: person.id, book: biz, name: person.name })} className="font-semibold">
            {formatPhone(person.phone)}
          </a>
        ) : (
          <span className="text-muted">No phone</span>
        )}
        {person.email && (
          <a href={`mailto:${person.email}`} className="text-link">
            {person.email}
          </a>
        )}
        {links}
      </div>
    </header>
  )
}

// The STOP list for this person: says when they're on it, and lets the owner
// (canEdit) add or lift it. onResult({ tone, text }) shows on the page.
export function TextStop({ person, canEdit, onResult }) {
  const { stopped, ready } = useTextStops()
  const [busy, setBusy] = useState(false)
  if (!ready || !person.phone) return null
  const on = stopped(person.phone, person.id)
  const change = async () => {
    setBusy(true)
    try {
      const { warning } = await setStop(!on, { phone: person.phone, contactId: person.id })
      const text = on ? 'Okay to text again' : 'Added to the STOP list'
      onResult(warning ? { tone: 'partial', text: `${text}, but ${warning}.` } : { tone: 'ok', text: `${text}.` })
    } catch (e) {
      onResult({ tone: 'error', text: `Not saved: ${e?.message || 'something went wrong'}` })
    }
    setBusy(false)
  }
  return (
    <>
      {on && <span data-text-stopped className="font-semibold text-warn-ink">Asked not to be texted</span>}
      {canEdit && (
        <button type="button" data-text-stop disabled={busy} onClick={change} className="font-semibold text-link disabled:opacity-50">
          {on ? 'Allow texts' : 'Stop texting'}
        </button>
      )}
    </>
  )
}

// The dark card (task or cadence), or the amber "No next step" card.
// doneDisabled: a short reason string; Done is disabled and the reason shows.
// Tomorrow shows only with an onTomorrow handler (not for the assistant).
export function NextStepCard({ step, person, biz, onTomorrow, onDone, onAdd, failed, doneDisabled }) {
  if (failed) {
    return (
      <section className="rounded-card border border-line bg-panel px-5 py-4">
        <Failed block="next-step" />
      </section>
    )
  }
  if (step.kind === 'none') {
    return (
      <section data-next-step="none" className="flex items-center justify-between gap-3 rounded-card border border-[color:var(--warn-line)] bg-[color:var(--warn-bg)] px-5 py-4">
        <div className="text-ui font-semibold text-[color:var(--warn-ink)]">No next step</div>
        <Button onClick={onAdd}>
          Add one
        </Button>
      </section>
    )
  }
  const outline = 'min-h-[40px] rounded-full border border-night-edge px-4 text-body font-semibold text-white hover:bg-white/10'
  return (
    <section data-next-step={step.kind} className="flex flex-col gap-3 rounded-card bg-night px-5 py-4 text-white">
      <div className="text-caption text-night-dim">Next step</div>
      <div className="text-lead font-semibold">{step.title}</div>
      <div className={`text-body ${step.overdue ? 'text-[color:var(--warn-line)]' : 'text-night-soft'}`}>{step.label}</div>
      <div className="flex flex-wrap gap-2">
        {person.phone ? (
          <a
            data-call-now
            href={telHref(person.phone)}
            {...callAttrs({ id: person.id, book: biz, name: person.name })}
            className="inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-body font-semibold text-night"
          >
            Call now
          </a>
        ) : (
          <button type="button" data-call-now disabled title="No phone number" className="inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-body font-semibold text-night disabled:opacity-50">
            Call now
          </button>
        )}
        {step.kind === 'task' && onTomorrow && (
          <button type="button" onClick={onTomorrow} className={outline}>
            Tomorrow
          </button>
        )}
        <button type="button" onClick={onDone} disabled={!!doneDisabled} className={`${outline} disabled:opacity-50`}>
          Done
        </button>
      </div>
      {doneDisabled && <div className="text-caption text-night-dim">{doneDisabled}</div>}
    </section>
  )
}

export function StageTrack({ track, biz, quietLine, failed }) {
  const c = BIZ[biz] || BIZ.bay
  const color = (s) => (s.state === 'passed' ? c.fill : s.state === 'current' ? c.ink : 'var(--line)')
  if (failed) {
    return (
      <Card title="Stage" data-stage-track>
        <Failed block="stage" />
      </Card>
    )
  }
  return (
    <Card title="Stage" data-stage-track>
      <span className="sr-only">Current stage: {track.currentLabel || track.current || 'none'}</span>
      {track.offTrack && <div className="mb-2 text-body text-muted">Off the board: {track.current || 'no stage'}</div>}
      <div className="flex gap-3">
        {track.groups.map((g) => (
          <div key={g.key} className="min-w-0 flex-1">
            <div className="mb-1 text-caption text-dim">{g.label}</div>
            <div className="flex gap-1">
              {g.segments.map((s) => (
                <span key={s.stage} title={s.label} data-segment={s.state} className="h-1.5 flex-1 rounded-full" style={{ background: color(s) }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      {quietLine && <div className="mt-2 text-caption text-muted">{quietLine}</div>}
    </Card>
  )
}

// What a bad Zoho value needs, for the "Not saved" line.
const NEEDS = (f) => (f.type === 'money' ? 'a dollar amount like $25,000' : `one of: ${(f.options || []).join(', ')}`)

// facts: factsFor(); onSave(key, shownValue) -> Promise<error | null>.
// Never calls onSave while that field's save is in flight, when the value is
// unchanged (for Zoho facts compared as the value Zoho would store), or, for
// Zoho facts, invalid. readOnly (the assistant) shows values, no inputs.
export function FactsBlock({ facts, onSave, readOnly, failed }) {
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState({})
  const inFlight = useRef(new Set())
  // key -> { value, base }: the last value written and what was shown then.
  // Until a reload changes the shown value, writing it again is skipped.
  const lastSaved = useRef({})
  // A draft remembers the saved value it was typed over; once the saved value
  // changes (a reload) the draft is dropped and the new value shows.
  const [drafts, setDrafts] = useState({})
  const clearDraft = (key, only) => setDrafts((d) => (only !== undefined && d[key]?.v !== only ? d : { ...d, [key]: undefined }))
  const setError = (key, msg) => setErrors((e) => ({ ...e, [key]: msg }))

  const save = async (f, value) => {
    if (inFlight.current.has(f.key)) return
    if (value === f.value) {
      setError(f.key, null)
      return clearDraft(f.key, value)
    }
    const last = lastSaved.current[f.key]
    if (last && last.value === value && last.base === f.value) return
    if (facts.mode === 'zoho') {
      const next = zohoValue(f.key, value)
      if (Number.isNaN(next)) {
        clearDraft(f.key, value)
        return setError(f.key, `Not saved: ${f.label} needs ${NEEDS(f)}`)
      }
      const prev = zohoValue(f.key, f.value)
      if (!Number.isNaN(prev) && prev === next) {
        setError(f.key, null)
        return clearDraft(f.key, value)
      }
    } else if (value === f.value) {
      return clearDraft(f.key, value)
    }
    setError(f.key, null)
    inFlight.current.add(f.key)
    setBusy((b) => ({ ...b, [f.key]: true }))
    let err
    try {
      err = await onSave(f.key, value)
    } catch (e) {
      err = `Not saved: ${e?.message || 'something went wrong'}`
    }
    inFlight.current.delete(f.key)
    setBusy((b) => ({ ...b, [f.key]: false }))
    setError(f.key, err || null)
    if (err) clearDraft(f.key, value)
    else lastSaved.current[f.key] = { value, base: f.value }
  }
  const edit = (f, v) => setDrafts((d) => ({ ...d, [f.key]: { base: f.value, v } }))

  return (
    <Card title="Facts" data-facts={facts.mode}>
      {failed ? (
        <Failed block="facts" />
      ) : (
        <>
          {!readOnly && (
            <div data-facts-source className="mb-2 text-caption text-dim">
              {facts.note}
            </div>
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            {facts.items.map((f) => {
              const editable = f.editable && !readOnly
              const draft = drafts[f.key]
              const value = draft && draft.base === f.value ? draft.v : f.value
              const noBlank = f.type === 'bool'
              const errId = `fact-error-${f.key}`
              const a11y = {
                'data-fact-input': f.key,
                'aria-label': f.label,
                'aria-describedby': errors[f.key] ? errId : undefined,
                'aria-busy': busy[f.key] ? 'true' : undefined,
                disabled: !!busy[f.key],
              }
              return (
                <div key={f.key} className="min-w-0">
                  <dt className="text-caption text-dim">{f.label}</dt>
                  <dd data-fact={f.key} className="mt-0.5 text-lead">
                    {!editable ? (
                      f.value || '—'
                    ) : f.options ? (
                      <select
                        {...a11y}
                        value={value}
                        onChange={(e) => {
                          edit(f, e.target.value)
                          save(f, e.target.value)
                        }}
                        className="w-full rounded-lg border border-line2 bg-panel px-2 py-1.5 text-body"
                      >
                        {noBlank ? value === '' && <option value="" disabled>—</option> : <option value="">—</option>}
                        {f.options.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        {...a11y}
                        value={value}
                        placeholder={f.placeholder || ''}
                        onChange={(e) => edit(f, e.target.value)}
                        onBlur={(e) => save(f, e.target.value)}
                        className="w-full rounded-lg border border-line2 bg-panel px-2 py-1.5 text-body"
                      />
                    )}
                    {errors[f.key] && (
                      <div id={errId} role="alert" data-fact-error={f.key} className="mt-1 text-caption text-neg-ink">
                        {errors[f.key]}
                      </div>
                    )}
                  </dd>
                </div>
              )
            })}
          </dl>
        </>
      )}
    </Card>
  )
}

// The lead form's first note (Bayway, no Arive file yet): the scenario the
// lead asked about (Credit, Loan type, State, Amount), or a short snippet when
// the note has no labelled facts. lead: loanView({ firstNote }) from contactCard.
// Bayway, owner only: the birthday (typed in, kept in Sales OS only) and the
// closing date the anniversary runs from. dates: useContactDates().
export function KeyDatesBlock({ dates }) {
  const saved = birthdayText(dates.birthday)
  const [draft, setDraft] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const save = async () => {
    if (busy || draft == null) return
    if (draft.trim() === saved) {
      setError(null)
      return setDraft(null)
    }
    setBusy(true)
    let err
    try {
      err = await dates.save(draft)
    } catch (e) {
      err = `Not saved: ${e?.message || 'something went wrong'}`
    }
    setBusy(false)
    setError(err)
  }
  // What was typed stays on screen until the saved date loads, then shows as stored.
  useEffect(() => setDraft(null), [saved])
  const closed = dates.closedOn && new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${dates.closedOn}T00:00:00Z`))
  return (
    <Card title="Key dates" data-key-dates>
      {dates.error ? (
        <Failed block="key-dates" />
      ) : (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <div className="min-w-0">
            <dt className="text-caption text-dim">Birthday</dt>
            <dd className="mt-0.5 text-lead">
              <input
                data-birthday
                aria-label="Birthday"
                aria-describedby={error ? 'birthday-error' : undefined}
                aria-busy={busy ? 'true' : undefined}
                disabled={busy || dates.loading}
                value={draft ?? saved}
                placeholder="3/14 or 3/14/1985"
                onChange={(e) => setDraft(e.target.value)}
                onBlur={save}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                className="w-full rounded-lg border border-line2 bg-panel px-2 py-1.5 text-body"
              />
              {error && (
                <div id="birthday-error" role="alert" className="mt-1 text-caption text-neg-ink">
                  {error}
                </div>
              )}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-caption text-dim">Last closing</dt>
            <dd data-closed-on className="mt-0.5 text-lead">{closed || '—'}</dd>
          </div>
        </dl>
      )}
    </Card>
  )
}

export function LeadFormBlock({ lead, failed }) {
  if (!failed && !lead?.facts?.length && !lead?.snippet) return null
  return (
    <Card title="Lead form" data-lead-form>
      {failed ? (
        <Failed block="lead-form" />
      ) : lead.facts.length ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
          {lead.facts.map((f) => (
            <div key={f.k} className="min-w-0">
              <dt className="text-caption text-dim">{f.k}</dt>
              <dd data-lead-fact className="mt-0.5 text-lead">
                {f.v}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="whitespace-pre-line break-words text-body">{lead.snippet}</p>
      )}
    </Card>
  )
}

// people: [{ key, role, name, contactId?, phone? }]
export function PeopleBlock({ people, failed }) {
  if (failed) {
    return (
      <Card title="People on the deal">
        <Failed block="people" />
      </Card>
    )
  }
  if (!people.length) return null
  return (
    <Card title="People on the deal">
      <ul className="flex flex-col gap-2">
        {people.map((p) => (
          <li key={p.key} className="flex items-baseline justify-between gap-3 text-body">
            <span className="text-dim">{p.role}</span>
            {p.contactId ? (
              <PersonLink id={p.contactId} className="truncate font-semibold">
                {p.name}
              </PersonLink>
            ) : (
              <span className="truncate font-semibold">{p.name}</span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}

// Zoho gives '-None-', blank or a picklist object when nothing is set.
const statementLabel = (x) => {
  const v = x && typeof x === 'object' ? (x.name ?? x.value) : x
  return typeof v === 'string' && v.trim() && v !== '-None-' ? v : 'Not asked yet'
}

// Bayway: outstanding docs (docRows), oldest in amber, one reminder text.
// MPG: Zoho's Statement status (Statement_Status; Zoho has no "reviewed"
// value). The reminder wording is Bayway-only.
export function DocsBlock({ biz, person, needed, statementStatus, failed }) {
  const smsHref = useSmsHref()
  if (failed) {
    return (
      <Card title={biz === 'mpg' ? 'Statements' : 'Docs'} data-docs-failed>
        <Failed block="docs" />
      </Card>
    )
  }
  if (biz === 'mpg') {
    return (
      <Card title="Statements">
        <div className="text-body">{statementLabel(statementStatus)}</div>
      </Card>
    )
  }
  if (!needed.length) return null
  const oldest = Math.max(...needed.map((d) => d.days ?? 0))
  const href = smsHref(person.phone, docsReminderText(person.name, needed.map((d) => d.name)), person.id)
  return (
    <section data-docs className="rounded-lg border border-[color:var(--warn-line)] bg-[color:var(--warn-bg)] p-4">
      <h2 className={`${LABEL} mb-2`}>Docs outstanding</h2>
      <ul className="flex flex-col gap-1 text-body">
        {needed.map((d) => (
          <li key={d.id} className="flex justify-between gap-3">
            <span>{d.name}</span>
            <span className={`num ${d.days === oldest ? 'font-semibold text-[color:var(--warn-ink)]' : 'text-dim'}`}>{d.label}</span>
          </li>
        ))}
      </ul>
      {href && (
        <a href={href} data-docs-reminder className={`${secondaryBtn} mt-3`}>
          Text a reminder
        </a>
      )}
    </section>
  )
}

export function WhereItStands({ summary, failed }) {
  return (
    <section data-where-it-stands className="rounded-lg bg-panel2 p-4">
      <h2 className={`${LABEL} mb-1`}>Where it stands</h2>
      {failed ? (
        <Failed block="summary" />
      ) : summary ? (
        <>
          <p className="text-ui">{summary.summary}</p>
          <div className="mt-1 text-caption text-dim">
            Updated {new Date(summary.generated_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </div>
        </>
      ) : (
        <p className="text-body text-muted">No summary yet. One is written tonight, or right after the next call you log here.</p>
      )}
    </section>
  )
}
