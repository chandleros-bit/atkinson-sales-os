// One text waiting in Today (Updog specs M6): read or edit it, open it in
// Messages, then say whether it went. Sales OS never sends it. Marking it sent
// comes first and the FollowUpBoss note second, so a failed note can't put the
// text back in line to be sent twice.
import { useState } from 'react'
import Modal from '../ui/Modal'
import Button, { buttonClass } from '../ui/Button'
import { showToast } from '../Toaster'
import { useAuth } from '../../context/AuthContext'
import { firstWord } from '../../lib/names'
import { formatPhone } from '../../lib/phone'
import { useSmsHref } from '../../lib/textStops'
import { fillMe, textingWindow } from '../../lib/textOutbox'
import { markOpened, markSent, noteText, skipText } from '../../lib/textOutboxData'
import { friendlyError } from '../../lib/friendlyError'

const MAX = 1000
const GONE = 'This text was already sent, skipped or expired.'

// text: the text_outbox row; hours: resolveTexting(). onDone(line): it left the list.
export default function TextSheet({ text, hours, phone, now = Date.now(), onDone, onClose }) {
  const me = firstWord(useAuth()?.userName)
  const href = useSmsHref()
  const [body, setBody] = useState(() => fillMe(text.body, me))
  const [opened, setOpened] = useState(!!text.opened_at)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  const [unnoted, setUnnoted] = useState(false)
  const name = text.contacts?.name || 'this person'
  const window_ = textingWindow(text.to_phone_e164, hours, now)
  const clean = body.trim()
  const link = window_.ok && clean ? href(text.to_phone_e164, clean, text.contact_id) : null
  const stopped = !href(text.to_phone_e164, 'x', text.contact_id)

  // Remembered, so coming back later asks "did it send?" instead of offering it fresh.
  const open = () => {
    setOpened(true)
    markOpened(text.id).catch(() => {})
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(clean)
      showToast({ tone: 'ok', text: 'Message copied' })
      open()
    } catch {
      setProblem("Couldn't copy. Select the message and copy it by hand.")
    }
  }
  const run = async (work) => {
    setBusy(true)
    setProblem(null)
    try {
      await work()
    } catch (e) {
      setProblem(friendlyError(e))
    }
    setBusy(false)
  }
  const note = async () => {
    const err = await noteText(text.contact_id, clean)
    if (err) {
      setUnnoted(true)
      return setProblem(`Marked sent, but the FollowUpBoss note didn't save: ${err}`)
    }
    showToast({ tone: 'ok', text: 'Marked sent and noted in FollowUpBoss' })
    return onDone()
  }
  const sent = () => run(async () => {
    if (!(await markSent(text.id, clean))) throw new Error(GONE)
    await note()
  })
  const skip = () => run(async () => {
    if (!(await skipText(text.id))) throw new Error(GONE)
    showToast({ tone: 'ok', text: 'Text skipped' })
    onDone()
  })
  const leave = () => (unnoted ? onDone() : onClose())

  return (
    <Modal variant="sheet" label={`Text ${name}`} onClose={leave} dismissible={!busy}>
      <div data-text-sheet className="flex flex-col gap-4">
        <div>
          <h2 className="text-lead font-semibold">Text {name}</h2>
          <p className="text-body text-muted">{[formatPhone(text.to_phone_e164), text.label].filter(Boolean).join(' · ')}</p>
        </div>
        <label>
          <span className="mb-1 block text-caption font-semibold text-muted">Message</span>
          <textarea rows={5} maxLength={MAX} value={body} disabled={busy || unnoted} onChange={(e) => setBody(e.target.value)}
            className="w-full rounded-lg border border-line2 bg-panel px-3 py-2 text-lead sm:text-body text-[color:var(--text)]" />
        </label>
        {stopped ? (
          <p data-text-blocked className="rounded-lg bg-warn-bg px-3 py-2 text-body text-warn-ink">They asked not to be texted. Skip this one.</p>
        ) : !window_.ok && (
          <p data-text-blocked className="rounded-lg bg-warn-bg px-3 py-2 text-body text-warn-ink">{window_.reason}</p>
        )}
        {problem && <p role="alert" className="rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-caption text-neg-ink">{problem}</p>}
        {unnoted ? (
          <div className="flex justify-end gap-2">
            <Button variant="secondary" disabled={busy} onClick={onDone}>Close</Button>
            <Button disabled={busy} onClick={() => run(note)}>Try the note again</Button>
          </div>
        ) : (
          <>
            {opened && <p data-text-opened className="text-body">Did it send?</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" disabled={busy} onClick={skip}>Skip</Button>
              <span className="flex-1" />
              {link && (phone
                ? <a href={link} onClick={open} className={buttonClass({ variant: opened ? 'secondary' : 'primary' })}>{opened ? 'Open again' : 'Open in Messages'}</a>
                : <Button variant={opened ? 'secondary' : 'primary'} disabled={busy} onClick={copy}>{opened ? 'Copy again' : 'Copy message'}</Button>)}
              {opened && <Button disabled={busy || !clean} onClick={sent}>Mark sent</Button>}
            </div>
            {!phone && link && !opened && <p className="text-caption text-muted">Texts open in Messages on your phone. Here, copy it and send it from there.</p>}
          </>
        )}
      </div>
    </Modal>
  )
}
