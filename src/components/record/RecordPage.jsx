// One person, both books (spec 2026-12-10 record page). layout:
//   'panel' side panel (one column, command box pinned at the bottom)
//   'full'  /people/:id on desktop (two columns, Where it stands)
//   'phone' /people/:id on phone (one column, thumb bar)
// Data comes from useRecord; a part that failed to load marks its own block
// (failed[]) and the rest of the page still shows. The assistant login gets
// Call, Text and Email, read-only facts, notes and tasks in the command box,
// and no Where it stands (owner-only summaries). Kept from the old contact
// card: the CRM link and MPG's Log visit on the phone and email line (the
// action row is the same for both books), upcoming booked events under
// the next step, and (Bayway, before an Arive file) the lead form's scenario
// under Facts.
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useRecord } from '../../lib/useRecord'
import { useLeadRatings } from '../../lib/useLeadRatings'
import { usePriorityRules } from '../../lib/usePriorityQueue'
import { useBorrowerDocs } from '../../lib/useBorrowerDocs'
import { useLoanAgents } from '../../lib/loanAgents'
import { useContactDates } from '../../lib/occasionsData'
import { docRows } from '../../lib/docChecklist'
import { factsFor } from '../../lib/recordFacts'
import { loanView } from '../../lib/contactCard'
import { stageTrack } from '../../lib/stageTrack'
import { nextStepFor, botState, moveTargets, recordHealth, peopleFor } from '../../lib/recordState'
import { calendarDaysSince, humanTouchAt } from '../../lib/priorityQueue'
import { buildActionRequest, followUpDate, summarizeResult } from '../../lib/crmActions'
import { invokeCrmAction } from '../../lib/writeback'
import { telHref } from '../../lib/phone'
import { callAttrs } from '../../lib/pendingCall'
import { useSmsHref } from '../../lib/textStops'
import { speechSupported } from '../../lib/useSpeech'
import Button, { buttonClass } from '../ui/Button'
import { Loading, SkeletonLines } from '../ui/Skeleton'
import OutcomeSheet from '../OutcomeSheet'
import LogVisitDialog from '../LogVisitDialog'
import { UpcomingEvents } from '../ScheduleEvent'
import { RecordHeader, NextStepCard, StageTrack, FactsBlock, KeyDatesBlock, LeadFormBlock, PeopleBlock, DocsBlock, TextStop, WhereItStands } from './RecordBlocks'
import { Timeline, CommandBox } from './RecordTimeline'

const BOOK = { bay: 'Bayway', mpg: 'MPG' }
const CRM = { bay: 'FUB', mpg: 'Zoho' }
const ago = (n) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`)
const MSG_TONE = { error: 'text-neg-ink', partial: 'text-warn-ink', ok: 'text-dim' }
const roundBtn = `${buttonClass({ variant: 'secondary', size: 'sm' })} h-9 w-9 px-0`
const backBtn = buttonClass({ variant: 'secondary', size: 'sm' })

// Full page and phone: back to where the person was opened from.
function BackPill({ onClose }) {
  if (!onClose) return null
  return (
    <div>
      <button type="button" aria-label="Back" onClick={onClose} className={backBtn}>
        ← Back
      </button>
    </div>
  )
}

// The side panel's top bar (Expand, Close) around any state, so a panel that
// is loading or can't find the person can still be closed.
function PanelFrame({ onExpand, onClose, canExpand, children, footer }) {
  return (
    <div data-record-layout="panel" className="flex h-full flex-col">
      <div className="flex justify-end gap-2 border-b border-line px-4 py-2">
        {canExpand && (
          <button type="button" aria-label="Open full page" onClick={onExpand} className={roundBtn}>
            ⤢
          </button>
        )}
        <button type="button" aria-label="Close" onClick={onClose} className={roundBtn}>
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      {footer}
    </div>
  )
}

// headingId: the id for the person's name, so a host can label itself by it.
export default function RecordPage({ id, layout = 'panel', onClose, onExpand, headingId }) {
  const { role } = useAuth() || {}
  const limited = role === 'assistant'
  const rec = useRecord(id, { readOnly: limited })
  const ratings = useLeadRatings()
  // The board's quiet and stuck limits (settings.priority_rules), shared store.
  const rules = usePriorityRules()
  const ready = rec.status === 'ready' && rec.forId === id && !!rec.person
  const biz = ready ? rec.person.business_id : null
  const docs = useBorrowerDocs(biz === 'bay' ? id : null)
  const agents = useLoanAgents(biz === 'bay' ? [id] : [])
  const showDates = biz === 'bay' && !limited
  const dates = useContactDates(id, showDates)
  const smsHref = useSmsHref()
  const [outcome, setOutcome] = useState(null)
  const [visitOpen, setVisitOpen] = useState(false)
  const [msg, setMsg] = useState(null)
  const box = useRef(null)
  // The person on screen now, so a late result for the last one is dropped.
  const current = useRef(id)
  current.current = id

  // A sheet, dialog or result belongs to the person it was opened for.
  useEffect(() => {
    setOutcome(null)
    setVisitOpen(false)
    setMsg(null)
  }, [id])

  if (!ready) {
    // A record still showing the last id counts as loading.
    const loading = rec.status === 'loading' || rec.forId !== id || (rec.status === 'ready' && !rec.person)
    const state = loading ? (
      <Loading label="Loading">
        <SkeletonLines lines={6} />
      </Loading>
    ) : (
      <div className="flex flex-col items-start gap-3">
        <div className="text-body text-muted">{rec.status === 'missing' ? 'This person is not in Sales OS.' : rec.error || 'Couldn’t load this person.'}</div>
        {rec.status === 'error' && (
          <Button variant="secondary" size="sm" onClick={() => rec.reload?.()}>
            Try again
          </Button>
        )}
      </div>
    )
    if (layout === 'panel') {
      return (
        <PanelFrame onClose={onClose} onExpand={onExpand} canExpand={false}>
          {state}
        </PanelFrame>
      )
    }
    return (
      <div data-record-layout={layout} className="flex flex-col gap-4 p-5">
        <BackPill onClose={onClose} />
        {state}
      </div>
    )
  }

  const now = Date.now()
  const { person } = rec
  const failed = rec.failed || []
  const failedPart = (k) => failed.includes(k)
  const stage = rec.board?.stage || person.stage
  const health = recordHealth({ board: rec.board, signal: rec.signal, rules, touchKnown: rec.touchKnown, now })
  const daysIn = calendarDaysSince(rec.board?.stage_since, now)
  const step = nextStepFor({ tasks: rec.tasks, stage, biz, now })
  const taskId = step.kind === 'task' ? step.taskId : null
  // dueAt (before any push) lets a timed reschedule find this task's calendar entry.
  const nextTask = taskId ? { id: taskId, title: step.title, dueAt: step.dueAt || null } : null
  const facts = factsFor({ biz, loan: rec.loan, quick: rec.quick, raw: rec.raw, source: rec.signal?.lead_source, now })
  const track = stageTrack(biz, stage, rec.loan)
  const bot = botState({
    drafts: rec.drafts,
    lastTouchAt: rec.signal && rules ? humanTouchAt(rec.signal, rules) : null,
    name: person.name,
    now,
    touchKnown: rec.touchKnown,
  })
  const needed = docRows(docs.docs || [], now).filter((d) => d.status === 'needed')
  const targets = moveTargets(biz)
  const statementStatus = biz === 'mpg' ? facts.items.find((f) => f.key === 'Statement_Status')?.value || '' : undefined
  const subtitle = [biz === 'mpg' ? person.company : rec.loan?.loan_type, rec.raw?.City || rec.loan?.property_state, `${BOOK[biz] || ''} · ${CRM[biz] || ''}`]
    .filter(Boolean)
    .join(' · ')

  // Which load failures make each block wrong rather than just empty.
  // Bayway facts depend on the loan (Arive or quick mode) and, in quick mode,
  // lead_quick_facts; MPG facts, people and statements on the Zoho record.
  const factsFailed = biz === 'mpg' ? failedPart('raw') : failedPart('loan') || (facts.mode === 'quick' && failedPart('quick'))
  const peopleFailed = biz === 'mpg' ? failedPart('raw') : failedPart('loan')
  const docsFailed = biz === 'mpg' ? failedPart('raw') : !!docs.error

  const send = async (form) => {
    const startedFor = id
    const mine = () => current.current === startedFor
    setMsg(null)
    try {
      const sum = summarizeResult(await invokeCrmAction(buildActionRequest(form)), biz)
      if (sum.tone !== 'ok' && mine()) setMsg(sum)
    } catch (e) {
      if (mine()) setMsg({ tone: 'error', text: `Not saved: ${e?.message || 'something went wrong'}` })
    }
  }
  const move = (t) => send({ action: 'set_stage', contactId: id, target: t.key })
  const tomorrow = () => taskId && send({ action: 'push_task', taskId, dueDate: followUpDate('tomorrow') })
  // Done asks how the call went. The assistant's sheet notes the outcome and
  // completes the task, so she needs a task to press it.
  const done = () => setOutcome({ completeTaskId: taskId || undefined })
  const saveFact = (key, value) => (biz === 'mpg' ? rec.saveZoho(key, value) : rec.saveQuick(key, value))

  const links = (
    <>
      <TextStop key={id} person={person} canEdit={biz === 'bay' && !limited} onResult={(m) => current.current === id && setMsg(m)} />
      {biz === 'mpg' && !limited && (
        <button type="button" onClick={() => setVisitOpen(true)} className="font-semibold text-link">
          Log visit
        </button>
      )}
      {person.crm_profile_url && (
        <a href={person.crm_profile_url} target="_blank" rel="noreferrer" className="font-semibold text-link">
          Open in {CRM[biz]} ↗
        </a>
      )}
    </>
  )
  const header = (
    <RecordHeader
      person={person}
      biz={biz}
      subtitle={subtitle}
      stageChip={stage ? `${stage}${daysIn != null ? ` · day ${daysIn}` : ''}` : null}
      rating={ratings.get(id) || null}
      health={health}
      bot={bot}
      botFailed={!rec.draftsKnown}
      role={role}
      onMove={move}
      moveTargets={targets}
      phone={layout === 'phone'}
      heading={layout === 'panel' ? 'h2' : 'h1'}
      headingId={headingId}
      links={links}
      occasions={showDates ? dates.chips : []}
    />
  )
  // Always in the page (a live region), but out of the layout while empty.
  const status = (
    <div role="status" data-record-status className={msg ? `text-caption ${MSG_TONE[msg.tone] || 'text-dim'}` : 'sr-only'}>
      {msg?.text || ''}
    </div>
  )
  const next = (
    <NextStepCard
      step={step}
      person={person}
      biz={biz}
      onTomorrow={limited ? undefined : tomorrow}
      onDone={done}
      onAdd={() => box.current?.focus('add task: ')}
      failed={failedPart('tasks')}
      doneDisabled={limited && !taskId ? 'No task to complete here' : null}
    />
  )
  const quiet = health.quiet
  const quietLine = quiet ? `Quiet limit for this stage: ${quiet.limit} days. Last touch ${ago(quiet.daysSinceTouch)}.` : null
  const stageBlock = <StageTrack track={track} biz={biz} quietLine={layout === 'full' ? quietLine : null} failed={failedPart('board')} />
  const factsBlock = <FactsBlock facts={facts} onSave={saveFact} readOnly={limited} failed={factsFailed} />
  // Keyed by person: a half-typed birthday never carries over to the next one.
  const datesBlock = showDates ? <KeyDatesBlock key={id} dates={dates} /> : null
  // Bayway before an Arive file: the lead form's scenario, under Facts.
  const leadBlock = biz === 'bay' && facts.mode !== 'arive' ? <LeadFormBlock lead={loanView({ firstNote: rec.firstNote })} failed={failedPart('firstNote')} /> : null
  const peopleBlock = <PeopleBlock people={peopleFor({ biz, loan: rec.loan, agents: agents.byContact.get(id), raw: rec.raw, name: person.name })} failed={peopleFailed} />
  const docsBlock = <DocsBlock biz={biz} person={person} needed={needed} statementStatus={statementStatus} failed={docsFailed} />
  const upcoming = <UpcomingEvents contactId={id} />
  // A doc marked in Files changes the docs block too.
  const docsChanged = () => {
    rec.reload()
    docs.reload?.()
  }
  const timeline = <Timeline rec={rec} biz={biz} onDocsChange={docsChanged} />
  const command = <CommandBox ref={box} rec={rec} biz={biz} nextTask={nextTask} targets={targets} limited={limited} />
  const sheet = (
    <>
      {outcome && <OutcomeSheet person={{ id, name: person.name, biz, stage, phone: person.phone }} completeTaskId={outcome.completeTaskId} onClose={() => setOutcome(null)} />}
      {visitOpen && (
        <LogVisitDialog
          onClose={() => setVisitOpen(false)}
          preset={{
            type: 'contact', id: person.id, name: person.company || person.name,
            phone: person.phone, email: person.email, contactName: person.company ? person.name : null,
          }}
        />
      )}
    </>
  )

  if (layout === 'full') {
    return (
      <div data-record-layout="full" className="mx-auto flex max-w-[1200px] flex-col gap-5">
        <BackPill onClose={onClose} />
        {header}
        {status}
        <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            {factsBlock}
            {datesBlock}
            {leadBlock}
            {stageBlock}
            {docsBlock}
            {peopleBlock}
          </div>
          <div className="flex flex-col gap-4">
            {next}
            {upcoming}
            {!limited && <WhereItStands summary={rec.summary} failed={failedPart('summary')} />}
            {timeline}
            {command}
          </div>
        </div>
        {sheet}
      </div>
    )
  }

  const body = (
    <div className="flex flex-col gap-4">
      {header}
      {status}
      {next}
      {upcoming}
      {stageBlock}
      {factsBlock}
      {datesBlock}
      {leadBlock}
      {peopleBlock}
      {docsBlock}
      {timeline}
    </div>
  )

  if (layout === 'phone') {
    const thumb = 'min-h-[52px] flex-1 rounded-full'
    return (
      <div data-record-layout="phone" className="flex flex-col gap-4 pb-28">
        <BackPill onClose={onClose} />
        {body}
        {command}
        <nav data-thumb-bar aria-label="Record actions" className="fixed inset-x-0 bottom-0 z-nav flex gap-2 bg-panel px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-float">
          <a href={telHref(person.phone) || undefined} aria-disabled={!person.phone} {...callAttrs({ id, book: biz, name: person.name })} className={`${buttonClass()} ${thumb}`}>
            Call
          </a>
          <a href={smsHref(person.phone, '', id) || undefined} aria-disabled={!smsHref(person.phone, '', id)} className={`${buttonClass({ variant: 'secondary' })} ${thumb} ${smsHref(person.phone, '', id) ? '' : 'opacity-50'}`}>
            Text
          </a>
          <button type="button" onClick={() => box.current?.focus()} className={`${buttonClass({ variant: 'secondary' })} ${thumb}`}>
            Note
          </button>
          {speechSupported() && (
            <button type="button" onClick={() => box.current?.listen()} className={`${buttonClass({ variant: 'secondary' })} ${thumb}`}>
              Say it
            </button>
          )}
        </nav>
        {sheet}
      </div>
    )
  }

  // Side panel: header bar with Expand and Close, body scrolls, command box pinned.
  return (
    <PanelFrame onClose={onClose} onExpand={onExpand} canExpand footer={<div className="border-t border-line bg-panel p-4">{command}</div>}>
      {body}
      {sheet}
    </PanelFrame>
  )
}
