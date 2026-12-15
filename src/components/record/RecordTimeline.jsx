// Timeline (Conversation, Notes, Tasks, Files) and the command box, which
// saves a note or runs one confirmed command for this person. Every write goes
// through crm-action (invokeCrmAction), so the server's own checks apply: a
// "move to <stage>" is a set_stage request, never a direct stage write.
import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from 'react'
import Button, { buttonClass } from '../ui/Button'
import ContactTasks from '../ContactTasks'
import DocsChecklist from '../DocsChecklist'
import { TABS, timelineItems, visibleItems } from '../../lib/timeline'
import { parseRecordCommand } from '../../lib/voiceTask'
import { buildActionRequest, summarizeResult } from '../../lib/crmActions'
import { invokeCrmAction } from '../../lib/writeback'
import { followUpEventRow, insertContactEvent, moveFollowUpEvent, notifyContactEventsChanged } from '../../lib/contactEvents'
import { speechSupported, useSpeech } from '../../lib/useSpeech'

const when = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// onDocsChange: a doc marked in Files; the page reloads the record and its
// docs block. Without it the record reloads.
export function Timeline({ rec, biz, onDocsChange }) {
  const [tab, setTab] = useState('conversation')
  const [showSync, setShowSync] = useState(false)
  const items = timelineItems({ activities: rec.activity, stageEvents: rec.stageEvents })
  const view = visibleItems(items, tab, showSync)
  const failed = rec.failed || []
  const activityFailed = failed.includes('activity')
  const uid = useId()
  const tabId = (k) => `${uid}-tab-${k}`
  const panelId = `${uid}-panel`
  const onTabKey = (e, i) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = TABS[(i + step + TABS.length) % TABS.length]
    setTab(next.key)
    document.getElementById(tabId(next.key))?.focus()
  }
  return (
    <section aria-label="Timeline" data-timeline>
      <div role="tablist" className="flex gap-4 border-b border-line">
        {TABS.map((t, i) => (
          <button
            key={t.key}
            id={tabId(t.key)}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            aria-controls={panelId}
            tabIndex={tab === t.key ? 0 : -1}
            onClick={() => setTab(t.key)}
            onKeyDown={(e) => onTabKey(e, i)}
            className={`-mb-px min-h-[40px] border-b-2 text-body ${tab === t.key ? 'border-[color:var(--chrome)] font-semibold text-[color:var(--text)]' : 'border-transparent text-muted'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(tab)} className="pt-3">
        {tab === 'tasks' &&
          (failed.includes('tasks') ? (
            <div data-timeline-failed className="text-body text-muted">Couldn't load the tasks. Reload the page to try again.</div>
          ) : (
            <ContactTasks businessId={biz} contactId={rec.person.id} contactName={rec.person.name} tasks={{ tasks: rec.tasks, loading: false, reload: rec.reload }} />
          ))}
        {tab === 'files' && (biz === 'bay' ? <DocsChecklist contactId={rec.person.id} onChange={onDocsChange || rec.reload} /> : <div className="text-body text-muted">Statements and files live in Zoho.</div>)}
        {(tab === 'conversation' || tab === 'notes') && (
          <>
            {tab === 'conversation' && view.syncCount > 0 && (
              <label className="mb-2 flex items-center gap-2 text-caption text-dim">
                <input type="checkbox" checked={showSync} onChange={(e) => setShowSync(e.target.checked)} />
                Show sync events ({view.syncCount})
              </label>
            )}
            {activityFailed && (
              <div data-timeline-failed className="mb-2 text-body text-muted">Couldn't load the calls, notes and messages. Reload the page to try again.</div>
            )}
            {view.items.length === 0 && !activityFailed && <div className="text-body text-muted">Nothing logged yet.</div>}
            <ol className="flex flex-col gap-2">
              {view.items.map((i) =>
                i.kind === 'bubble' ? (
                  <li key={i.id} data-item="bubble" data-dir={i.dir} className={`flex ${i.dir === 'out' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[80%] rounded-lg px-3 py-2 text-body ${
                        i.dir === 'out' ? 'rounded-br-md bg-[color:var(--chrome)] text-white' : 'rounded-bl-md bg-panel2'
                      }`}
                    >
                      {i.subject && i.subject !== i.text && (
                        <div className={`mb-0.5 text-caption font-semibold ${i.dir === 'out' ? 'text-white' : 'text-[color:var(--text)]'}`}>{i.subject}</div>
                      )}
                      <div className="line-clamp-6 whitespace-pre-line break-words">{i.text}</div>
                      <div className={`mt-1 text-caption ${i.dir === 'out' ? 'text-white/80' : 'text-dim'}`}>
                        {i.label} · {when(i.at)}
                      </div>
                    </div>
                  </li>
                ) : (
                  <li key={i.id} data-item={i.kind} className="flex gap-3 rounded-lg border border-line px-3 py-2 text-body">
                    <span className="w-20 flex-none text-caption font-semibold text-dim">{i.label}</span>
                    <span className="min-w-0 flex-1 break-words">{i.text}</span>
                    <span className="num flex-none text-caption text-dim">{when(i.at)}</span>
                  </li>
                ),
              )}
            </ol>
          </>
        )}
      </div>
    </section>
  )
}

const MSG_TONE = { error: 'text-neg-ink', partial: 'text-warn-ink', ok: 'text-dim' }

// ref: { focus(prefill?), listen() } for the phone thumb bar.
// targets: moveTargets(biz). limited (the assistant): notes and tasks only.
export const CommandBox = forwardRef(function CommandBox({ rec, biz, nextTask, targets, limited }, ref) {
  const [text, setText] = useState('')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const input = useRef(null)
  // A ref, not the state: two Enters or clicks in one tick must send once.
  const working = useRef(false)
  const speech = useSpeech({ onFinal: (t) => setText((x) => `${x ? `${x} ` : ''}${t}`.trim()) })

  const contactId = rec.person.id
  const current = useRef(contactId)
  current.current = contactId
  useImperativeHandle(ref, () => ({
    focus: (prefill) => {
      if (prefill) {
        setText(prefill)
        setPreview(null)
      }
      input.current?.focus()
    },
    listen: () => {
      if (speechSupported()) speech.start()
    },
  }))

  // A typed command and its preview belong to one person and one next step.
  useEffect(() => {
    setText('')
    setPreview(null)
    setMsg(null)
  }, [contactId])
  useEffect(() => {
    setPreview(null)
  }, [nextTask?.id])

  const send = async (req) => summarizeResult(await invokeCrmAction(req), biz)

  const run = async (cmd) => {
    if (working.current) return
    working.current = true
    const startedFor = contactId
    // True once the person on screen is no longer the one this save was for.
    const moved = () => current.current !== startedFor
    setBusy(true)
    setMsg(null)
    try {
      if (limited && cmd.kind !== 'note' && cmd.kind !== 'task') throw new Error('That is not available on this login')
      // A time said out loud also becomes a timed follow-up on the calendar.
      // Build it first: a time that has passed must stop the whole command,
      // not leave a task saved without its calendar entry.
      const timed = cmd.time && (cmd.kind === 'task' || cmd.kind === 'reschedule')
      const row = timed ? followUpEventRow({ businessId: biz, contactId, dayKey: cmd.dueOn, time: cmd.time, title: cmd.title }) : null
      let req
      if (cmd.kind === 'note') req = buildActionRequest({ action: 'add_note', contactId, body: cmd.body })
      else if (cmd.kind === 'task') req = buildActionRequest({ action: 'create_task', contactId, title: cmd.title, dueDate: cmd.dueOn })
      else if (cmd.kind === 'reschedule') req = buildActionRequest({ action: 'push_task', taskId: cmd.taskId, dueDate: cmd.dueOn })
      else if (cmd.kind === 'temperature') req = buildActionRequest({ action: 'set_temperature', contactId, temperature: cmd.temperature })
      else if (cmd.kind === 'stage') req = buildActionRequest({ action: 'set_stage', contactId, target: cmd.target })
      else throw new Error('Unknown command')
      let sum = await send(req)
      const crmOk = sum.tone === 'ok'
      if (crmOk && row) {
        // The CRM write is done, so a calendar failure is reported, not retried.
        // A reschedule moves the task's own calendar entry; with none to move
        // (or none she may change), it adds one and says so.
        const resched = cmd.kind === 'reschedule'
        const dueAt = nextTask?.id === cmd.taskId ? nextTask.dueAt : undefined
        const { error, moved: movedEntry } = resched ? await moveFollowUpEvent(row, { dueAt }) : await insertContactEvent(row)
        if (error) sum = { ...sum, tone: 'partial', text: `${sum.text}. It is not on the calendar: ${error.message || 'could not save it'}.` }
        else {
          if (resched && !movedEntry) sum = { ...sum, text: `${sum.text}. No calendar entry to move, so it was added to the calendar.` }
          notifyContactEventsChanged()
        }
      }
      if (moved()) return
      setMsg(sum)
      // The box clears once the CRM write went through, even if the calendar
      // entry then failed: leaving the text would invite a duplicate task.
      if (crmOk) {
        setText('')
        setPreview(null)
      }
    } catch (e) {
      if (!moved()) setMsg({ tone: 'error', text: `Not saved: ${e?.message || 'something went wrong'}` })
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  const submit = () => {
    if (!text.trim() || working.current) return
    if (preview) return run(preview)
    const cmd = parseRecordCommand(text, { nextTask, targets, limited })
    if (cmd.kind === 'note') return run(cmd)
    setPreview(cmd)
  }

  return (
    <div data-command-box className="flex flex-col gap-2">
      {preview && (
        <div data-command-preview className="flex flex-wrap items-center gap-2 rounded-lg bg-[color:var(--chrome-soft)] px-3 py-2 text-body">
          <span className="min-w-0 flex-1">{preview.preview}</span>
          {preview.ambiguous && (
            <button type="button" disabled={busy} className="text-caption font-semibold text-link" onClick={() => run({ kind: 'note', body: text.trim() })}>
              Save as note instead
            </button>
          )}
          <Button size="sm" onClick={() => run(preview)} disabled={busy}>
            Confirm
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPreview(null)} disabled={busy}>
            Cancel
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        <input
          ref={input}
          aria-label="Add a note or a command"
          placeholder={limited ? 'Add a note, or: task: call him Friday' : 'Add a note, or: push the lock call to Friday 10am'}
          value={speech.listening && speech.interim ? `${text} ${speech.interim}` : text}
          onChange={(e) => {
            setText(e.target.value)
            setPreview(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submit()
            }
            // Cancelling a preview uses the key, so the side panel stays open.
            if (e.key === 'Escape' && preview) {
              e.preventDefault()
              setPreview(null)
            }
          }}
          className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-line2 bg-panel px-3 text-body"
        />
        {speechSupported() && (
          <button
            type="button"
            aria-label={speech.listening ? 'Stop, listening' : 'Mic, say it'}
            aria-pressed={speech.listening}
            onClick={() => (speech.listening ? speech.stop() : speech.start())}
            className={`${buttonClass({ variant: 'secondary' })} min-h-[44px]`}
          >
            {speech.listening ? 'Stop' : 'Mic'}
          </button>
        )}
        <Button onClick={submit} disabled={busy || !text.trim()} className="min-h-[44px]">
          Send
        </Button>
      </div>
      <div role="status" className={`text-caption ${msg ? MSG_TONE[msg.tone] || 'text-dim' : speech.error ? 'text-neg-ink' : 'text-dim'}`}>
        {msg?.text || speech.error || ''}
      </div>
    </div>
  )
})
