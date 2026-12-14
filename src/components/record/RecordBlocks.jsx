// The record page's blocks (spec 2026-12-10 record page, sections 3 and 4;
// visual notes). Each takes plain props; RecordPage wires the data.
// A block whose data failed to load (useRecord's failed[]) gets failed={true}
// and shows a quiet "Couldn't load" line rather than wrong or empty data.
import { useState } from 'react'
import Button, { buttonClass } from '../ui/Button'
import { Pill } from '../HealthPills'
import TemperaturePicker from '../TemperaturePicker'
import { ScheduleButton } from '../ScheduleEvent'
import PersonLink from '../PersonLink'
import { formatPhone, telHref } from '../../lib/phone'
import { callAttrs } from '../../lib/pendingCall'
import { smsHref } from '../../lib/dialTexts'
import { TEMP_LABEL } from '../../lib/leadRatings'
import { AGENT_LABEL } from '../../lib/loanAgents'
import { docsReminderText } from '../../lib/recordState'
import { zohoValue } from '../../lib/recordFacts'
import { cardHealth } from '../../lib/cardHealth'

const BIZ = {
  bay: { soft: 'var(--bay-soft)', line: 'var(--bay-line)', ink: 'var(--bay-ink)', fill: 'var(--bay)' },
  mpg: { soft: 'var(--mpg-soft)', line: 'var(--mpg-line)', ink: 'var(--mpg-ink)', fill: 'var(--mpg)' },
}
const initials = (name) => String(name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
const secondary = `${buttonClass({ variant: 'secondary' })} rounded-full`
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

// The quiet and stuck pills for the header, from the board row and the real
// touches (v_contact_touches, merged into `signal` by useRecord). When the
// touch read failed, quiet is unknown: no pill, never "never touched".
// Quiet (red) wins over stuck (amber), as on the board.
export function recordHealth({ board, signal, rules, touchKnown, now = Date.now() }) {
  if (!board || !rules) return { quiet: null, stuck: null }
  const h = cardHealth({ ...board, ...(signal || {}) }, rules, now)
  return { quiet: touchKnown ? h.quiet : null, stuck: h.stuck }
}

// Name, subtitle, chips, actions, phone and email, bot chip.
// health: recordHealth() output. botFailed: the draft read failed, so the bot
// state is unknown rather than absent.
export function RecordHeader({ person, biz, subtitle, stageChip, rating, health, bot, botFailed, role, onMove, moveTargets, phone }) {
  const c = BIZ[biz] || BIZ.bay
  const [moving, setMoving] = useState(false)
  const tall = phone ? 'min-h-[44px]' : 'min-h-[40px]'
  const callLink = { ...callAttrs({ id: person.id, book: biz, name: person.name }) }
  return (
    <header className="flex flex-col gap-3" data-record-header>
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid h-12 w-12 flex-none place-items-center rounded-full text-ui font-semibold" style={{ background: c.soft, color: c.ink }}>
          {initials(person.name)}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-title font-semibold text-[color:var(--heading)]">{person.name || '(no name)'}</h1>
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
          <TemperaturePicker key={rating?.temperature || 'none'} contactId={person.id} businessId={biz} rating={rating} />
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
      </div>
      <div className="flex flex-wrap gap-2" data-actions>
        <a
          data-action="call"
          href={telHref(person.phone) || undefined}
          aria-disabled={!person.phone}
          {...callLink}
          className={`${buttonClass()} ${tall} rounded-full`}
        >
          Call
        </a>
        <a data-action="text" href={smsHref(person.phone, '') || undefined} aria-disabled={!person.phone} className={`${secondary} ${tall}`}>
          Text
        </a>
        <a data-action="email" href={person.email ? `mailto:${person.email}` : undefined} aria-disabled={!person.email} className={`${secondary} ${tall}`}>
          Email
        </a>
        {role !== 'assistant' && (
          <>
            <ScheduleButton variant="record" businessId={biz} contactId={person.id} contactName={person.name} className={tall} />
            <div className="relative">
              <button type="button" data-action="move" aria-expanded={moving} onClick={() => setMoving((v) => !v)} className={`${secondary} ${tall}`}>
                Move stage
              </button>
              {moving && (
                <ul role="menu" className="absolute left-0 top-full z-20 mt-1 w-64 rounded-lg border border-line bg-panel p-1 shadow-float">
                  {moveTargets.map((t) => (
                    <li key={t.key}>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoving(false)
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
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-body">
        {person.phone ? (
          <a href={telHref(person.phone)} {...callLink} className="font-semibold">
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
      </div>
    </header>
  )
}

// The dark card (task or cadence), or the amber "No next step" card.
export function NextStepCard({ step, person, biz, onTomorrow, onDone, onAdd, failed }) {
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
        <Button onClick={onAdd} className="rounded-full">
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
        <a
          href={telHref(person.phone) || undefined}
          {...callAttrs({ id: person.id, book: biz, name: person.name })}
          className="inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-body font-semibold text-night"
        >
          Call now
        </a>
        {step.kind === 'task' && (
          <button type="button" onClick={onTomorrow} className={outline}>
            Tomorrow
          </button>
        )}
        <button type="button" onClick={onDone} className={outline}>
          Done
        </button>
      </div>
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
// Never calls onSave when the value is unchanged (a legacy Zoho value that is
// not in the picklist is shown, and zohoValue would reject it) or, for Zoho
// facts, invalid. readOnly (the assistant) shows values, no inputs.
export function FactsBlock({ facts, onSave, readOnly, failed }) {
  const [errors, setErrors] = useState({})
  // A draft remembers the saved value it was typed over; once the saved value
  // changes (a reload) the draft is dropped and the new value shows.
  const [drafts, setDrafts] = useState({})
  const clearDraft = (key) => setDrafts((d) => ({ ...d, [key]: undefined }))
  const setError = (key, msg) => setErrors((e) => ({ ...e, [key]: msg }))

  const save = async (f, value) => {
    if (value === f.value) return clearDraft(f.key)
    if (facts.mode === 'zoho' && Number.isNaN(zohoValue(f.key, value))) {
      clearDraft(f.key)
      return setError(f.key, `Not saved: ${f.label} needs ${NEEDS(f)}`)
    }
    setError(f.key, null)
    let err
    try {
      err = await onSave(f.key, value)
    } catch (e) {
      err = `Not saved: ${e?.message || 'something went wrong'}`
    }
    setError(f.key, err || null)
    if (err) clearDraft(f.key)
  }
  const edit = (f, v) => setDrafts((d) => ({ ...d, [f.key]: { base: f.value, v } }))

  return (
    <Card title="Facts" data-facts={facts.mode}>
      {failed ? (
        <Failed block="facts" />
      ) : (
        <>
          <div data-facts-source className="mb-2 text-caption text-dim">
            {facts.note}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            {facts.items.map((f) => {
              const editable = f.editable && !readOnly
              const draft = drafts[f.key]
              const value = draft && draft.base === f.value ? draft.v : f.value
              const noBlank = f.type === 'bool'
              return (
                <div key={f.key} className="min-w-0">
                  <dt className="text-caption text-dim">{f.label}</dt>
                  <dd data-fact={f.key} className="mt-0.5 text-lead">
                    {!editable ? (
                      f.value || '—'
                    ) : f.options ? (
                      <select
                        data-fact-input={f.key}
                        aria-label={f.label}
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
                        data-fact-input={f.key}
                        aria-label={f.label}
                        value={value}
                        placeholder={f.placeholder || ''}
                        onChange={(e) => edit(f, e.target.value)}
                        onBlur={(e) => save(f, e.target.value)}
                        className="w-full rounded-lg border border-line2 bg-panel px-2 py-1.5 text-body"
                      />
                    )}
                    {errors[f.key] && (
                      <div data-fact-error={f.key} className="mt-1 text-caption text-neg-ink">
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

// people: [{ key, role, name, contactId?, phone? }]
export function PeopleBlock({ people }) {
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

export function peopleFor({ biz, loan, agents, raw }) {
  if (biz === 'mpg') {
    return [
      raw?.Company && { key: 'co', role: 'Business', name: raw.Company },
      raw?.Owner?.name && { key: 'owner', role: 'Zoho owner', name: raw.Owner.name },
    ].filter(Boolean)
  }
  return [
    ...(agents || []).map((a) => ({ key: `a-${a.id}`, role: AGENT_LABEL[a.kind] || 'Agent', name: a.matched_name || a.name, contactId: a.matched_contact_id || null })),
    loan?.title_company && { key: 'title', role: 'Title company', name: loan.title_company },
    loan?.co_borrower_name && { key: 'co', role: 'Co-borrower', name: loan.co_borrower_name },
  ].filter(Boolean)
}

// Bayway: outstanding docs (docRows), oldest in amber, one reminder text.
// MPG: Zoho's Statement status (Statement_Status; Zoho has no "reviewed"
// value). The reminder wording is Bayway-only.
export function DocsBlock({ biz, person, needed, statementStatus, failed }) {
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
        <div className="text-body">{statementStatus || 'Not asked yet'}</div>
      </Card>
    )
  }
  if (!needed.length) return null
  const oldest = Math.max(...needed.map((d) => d.days ?? 0))
  const href = smsHref(person.phone, docsReminderText(person.name, needed.map((d) => d.name)))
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
        <a href={href} data-docs-reminder className={`${secondary} mt-3`}>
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
