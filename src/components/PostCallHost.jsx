// After a call placed from a contact's tel: link (callAttrs), the OS asks how
// the call went and offers a text through Messages (iMessage when the other
// person has it). Mounted once in Layout, like ReminderHost.
//
// A web page can't see the call end. Tapping the link saves the call
// (pendingCall.js); the tab going hidden marks it under way; the tab coming
// back, or the page reloading, opens this sheet. The sheet is the outcome form
// (OutcomeForm: Talked, Voicemail, No answer, Bad number -> crm-action
// log_call), the same one the Dialer and the record page use. Logging the call
// is what moves a lead on the call cadence to its next attempt and counts
// toward the day's calls; on the cadence an unanswered call keeps the
// cadence's timing ("Next call attempt"), so No answer + Log call is two taps,
// and the fifth try parks the lead in Nurture with a toast saying so. The
// contact's oldest task due today is completed with the call. A text opened
// from here is added to the note as "Texted: ...". Skip drops it. The
// assistant login can't log calls, so it gets the old note-only sheet
// (add_note).
// iOS never lets a page send a text on its own: the Text button opens
// Messages filled in, and Chandler taps Send.
import { useCallback, useEffect, useState } from 'react'
import { Sheet, quickActionTone, inputCls } from './QuickActions'
import { OutcomeForm } from './OutcomeSheet'
import { showToast } from './Toaster'
import { invokeCrmAction } from '../lib/writeback'
import { buildActionRequest, summarizeResult } from '../lib/crmActions'
import { loadCallTask } from '../lib/callTask'
import { announceCallLogged } from '../lib/callLogged'
import { formatPhone } from '../lib/phone'
import { textFor } from '../lib/dialTexts'
import { useSmsHref } from '../lib/textStops'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { firstWord } from '../lib/names'
import { quickActionsFor } from '../lib/roles'
import { dialItem } from '../lib/dialList'
import { cadenceOf } from '../lib/todayQueue'
import { callFromTarget, savePendingCall, readPendingCall, markCallLeft, clearPendingCall, postCallNote } from '../lib/pendingCall'
import { Loading, SkeletonLines } from './ui/Skeleton'

const quiet = 'min-h-[40px] rounded-lg border border-line2 px-3 text-body font-semibold text-ink2'
const TEMPLATES = [
  { key: 'after_missed', label: 'No answer' },
  { key: 'after_talked', label: 'Talked' },
]

export default function PostCallHost() {
  const [call, setCall] = useState(null)

  // A reload (iOS often reloads a backgrounded tab) reopens a fresh call.
  const check = useCallback((reloaded) => {
    const pending = readPendingCall()
    if (pending && (pending.left || reloaded)) setCall((c) => (c?.id === pending.id && c?.at === pending.at ? c : pending))
  }, [])

  useEffect(() => {
    check(true)
    const onClick = (e) => {
      const c = callFromTarget(e.target)
      if (c) savePendingCall(c)
    }
    const onVisibility = () => (document.visibilityState === 'hidden' ? markCallLeft() : check(false))
    const onShow = (e) => e.persisted && check(false)
    document.addEventListener('click', onClick, true)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pageshow', onShow)
    return () => {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', onShow)
    }
  }, [check])

  const close = useCallback(() => {
    clearPendingCall()
    setCall(null)
  }, [])

  if (!call) return null
  return <PostCallSheet key={`${call.id}-${call.at}`} call={call} onClose={close} />
}

// What dialItem() (dialList.js) needs to place the lead on the cadence.
const DIAL_COLS = 'id, business_id, stage, stage_since, crm_created_at, outbound_calls, first_outbound_call_at, last_outbound_call_at, connected_at, tags, outbound_calls_since_stage'

// The lead's board stage and v_dial_contacts row (Bayway's
// stage is derived from FUB), else the contact's own stage; and the oldest
// open task due today or earlier, which the call completes. undefined while
// loading; stage null when unknown.
function useCallInfo(contactId) {
  const [info, setInfo] = useState(undefined)
  useEffect(() => {
    let alive = true
    if (!supabase) {
      setInfo({ stage: null, dial: null, task: null })
      return undefined
    }
    const one = (q) => Promise.resolve(q).then(({ data }) => data?.[0] || null, () => null)
    Promise.all([
      one(supabase.from('v_dial_contacts').select(DIAL_COLS).eq('id', contactId).limit(1)),
      one(supabase.from('contacts').select('person_stage').eq('id', contactId).limit(1)),
      loadCallTask(contactId),
    ]).then(
      ([dial, contact, task]) =>
        alive && setInfo({ stage: dial?.stage ?? contact?.person_stage ?? null, dial, task }),
    )
    return () => {
      alive = false
    }
  }, [contactId])
  return info
}

function PostCallSheet({ call, onClose }) {
  const { role } = useAuth() || {}
  const allowed = quickActionsFor(role, undefined)
  const canLogCall = !allowed || allowed.includes('call')
  const [texted, setTexted] = useState(null)
  const info = useCallInfo(call.id)
  const [saving, setSaving] = useState(false)
  const t = quickActionTone(call.book)

  const texts = <TextTemplates call={call} texted={texted} onText={setTexted} />
  // The dial list's own rules: the next try for this lead, if it's on the
  // cadence (an attempt, or move to Nurture as the last try).
  const { cadence, attempt } = cadenceOf(info?.dial ? dialItem({ business_id: call.book, ...info.dial, id: call.id }) : null)

  return (
    <Sheet title={`After the call with ${call.name || 'contact'}`} subtitle={formatPhone(call.phone) || call.phone} t={t} onClose={onClose}>
      {!canLogCall ? (
        <NoteOnly call={call} texted={texted} t={t} onClose={onClose}>{texts}</NoteOnly>
      ) : info === undefined ? (
        <Loading label="Loading" className="py-6"><SkeletonLines lines={3} /></Loading>
      ) : (
        <>
          {info.task && <div className="mb-3 text-caption text-dim">Completes: {info.task.title || 'the task due today'}</div>}
          <OutcomeForm
            person={{ id: call.id, name: call.name, biz: call.book, stage: info.stage, phone: call.phone }}
            completeTaskId={info.task?.id}
            onCadence={cadence}
            attempt={attempt}
            noteSuffix={texted ? `Texted: ${texted}` : ''}
            onLogged={({ summary, line, outcome }) => {
              showToast(line ? { tone: 'ok', text: line } : summary)
              // Today clears this contact's call rows.
              announceCallLogged(call.id, line, outcome)
            }}
            onClose={onClose}
            onBusy={setSaving}
          >
            <div className="mt-2">{texts}</div>
          </OutcomeForm>
          <button type="button" disabled={saving} className={`${quiet} mt-2 w-full`} onClick={onClose}>Skip</button>
        </>
      )}
    </Sheet>
  )
}

function TextTemplates({ call, texted, onText }) {
  const smsHref = useSmsHref()
  const me = firstWord(useAuth()?.userName)
  // No number, or they asked not to be texted.
  if (!smsHref(call.phone, '', call.id)) return null
  return (
    <>
      <div className="text-caption font-semibold text-dim">Send a text</div>
      <div className="mt-1.5 flex flex-col gap-2">
        {TEMPLATES.map(({ key, label }) => {
          const text = textFor(call.book, key, call.name, { me })
          const href = text && smsHref(call.phone, text, call.id)
          if (!href) return null
          return (
            <div key={key} data-post-call-text={key} className="rounded-lg bg-panel2 px-3 py-2">
              <div className="text-caption font-semibold text-muted">{label}</div>
              <div className="mt-0.5 text-body">{text}</div>
              <a href={href} onClick={() => onText(text)} className={`${quiet} mt-2 grid place-items-center bg-panel`}>
                {texted === text ? 'Opened in Messages' : 'Text in Messages'}
              </a>
            </div>
          )
        })}
      </div>
    </>
  )
}

// Note-only sheet for logins that can't log calls (the assistant).
function NoteOnly({ call, texted, t, onClose, children }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const body = postCallNote(note, texted)

  const save = async () => {
    setBusy(true)
    setError(null)
    const res = await invokeCrmAction(buildActionRequest({ action: 'add_note', contactId: call.id, body }))
    const summary = summarizeResult(res, call.book)
    setBusy(false)
    if (summary.tone === 'error') return setError(summary.text)
    showToast(summary)
    onClose()
  }

  return (
    <>
      <label className="text-caption font-semibold text-dim" htmlFor="post-call-note">Notes</label>
      <textarea
        id="post-call-note"
        rows={4}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="What happened on the call?"
        className={`${inputCls} mt-1.5`}
      />
      <div className="mt-4">{children}</div>
      {error && (
        <div role="alert" className="mt-3 rounded-lg border px-3 py-2 text-body" style={{ borderColor: 'var(--neg-line)', background: 'var(--neg-bg)', color: 'var(--neg-ink)' }}>
          {error}
        </div>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" className={quiet} onClick={onClose}>Skip</button>
        <button
          type="button"
          disabled={busy || !body}
          onClick={save}
          className="min-h-[40px] rounded-lg text-body font-bold text-white disabled:opacity-50"
          style={{ background: t.accent }}
        >
          {busy ? 'Saving…' : 'Save note'}
        </button>
      </div>
    </>
  )
}
