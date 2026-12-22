// One lead at a time (spec: The dialer). Calls go out on Chandler's phone or
// in the CRM; this logs the outcome through crm-action and offers the text
// for the step. items: [...dueNow, ...laterToday] at the moment dialing began.
// Outcomes follow the same rules as everywhere else (outcomes.js): a lead on
// the cadence keeps its timing on No answer and Voicemail, and the fifth try
// without Talked parks it in Nurture. Talked opens the shared OutcomeForm.
// agents / agentsChecked (useLoanAgents): a Tuesday loan's buyer's and
// seller's agents, shown under the borrower.
import { useState } from 'react'
import { Sheet, quickActionTone } from './QuickActions'
import { OutcomeForm } from './OutcomeSheet'
import BizBadge from './BizBadge'
import { Pips } from './DialList'
import AgentCalls from './AgentCalls'
import { invokeCrmAction } from '../lib/writeback'
import { buildActionRequest, summarizeResult, CRM_LABEL } from '../lib/crmActions'
import { outcomeRequest, fiveTryLine, stopsAfter } from '../lib/outcomes'
import { formatPhone, telHref } from '../lib/phone'
import { textFor } from '../lib/dialTexts'
import { useSmsHref } from '../lib/textStops'
import { useAuth } from '../context/AuthContext'
import { firstWord } from '../lib/names'
import { flagBadNumber, shouldFlagBadNumber } from '../lib/badNumbers'
import { announceCallLogged } from '../lib/callLogged'
import { cadenceOf } from '../lib/todayQueue'

// Lead cadence kinds (dialList.js); theme calls (dialThemes.js) never park or lose anyone.
const LEAD_KINDS = new Set(['attempt', 'move_nurture', 'nurture', 'cold', 'credit_repair'])
const quiet = 'min-h-[40px] rounded-lg border border-line2 px-3 text-body font-semibold text-ink2'

export default function Dialer({ items, start = 0, onClose, skipToday, agents = null, agentsChecked = false }) {
  const { userName, role } = useAuth() || {}
  const me = firstWord(userName)
  const smsHref = useSmsHref()
  const [queue, setQueue] = useState(() => items.slice(start).concat(items.slice(0, start)))
  const [pos, setPos] = useState(0)
  const [phase, setPhase] = useState('call') // call | after | bad | log
  const [busy, setBusy] = useState(false)
  const [formBusy, setFormBusy] = useState(false) // the Talked form is saving
  const [error, setError] = useState(null)
  const [stats, setStats] = useState({ calls: 0, connected: 0, texts: 0 })
  const [line, setLine] = useState(null) // "Sam moved to nurture after 5 tries."
  const it = queue[pos]
  const r = it?.row || {}
  const t = quickActionTone(it?.book || 'bay')

  const next = () => {
    setPhase('call')
    setError(null)
    setLine(null)
    setPos((p) => p + 1)
  }

  const send = async (request, after) => {
    setBusy(true)
    setError(null)
    const res = await invokeCrmAction(request)
    const summary = summarizeResult(res, it.book)
    setBusy(false)
    if (summary.tone === 'error') {
      setError({ text: summary.text, retry: () => send(request, after) })
      return
    }
    after(summary)
  }

  // The three quick outcomes, through the same rules as everywhere else
  // (cadence timing, the 5-try stop). key: 'no_answer' | 'voicemail' | 'bad_number'
  const logOutcome = (key) => {
    // An attempt, or "move to Nurture" as the last try (todayQueue's cadenceOf).
    const { cadence: onCadence, attempt } = cadenceOf(it)
    let request
    try {
      request = outcomeRequest({ outcome: key, contactId: it.id, name: r.name, biz: it.book, stage: r.stage, onCadence, attempt })
    } catch (e) {
      setError({ text: e.message })
      return undefined
    }
    return send(request, (summary) => {
      // A clean Bad number flags the number so the dial lists skip it. A
      // failed flag is ignored on purpose: the call is logged, and the worst
      // case is the lead showing on the dial list again.
      if (shouldFlagBadNumber({ outcome: key, role, summary })) void flagBadNumber(it.id, r.phone)
      const stopped = onCadence && stopsAfter({ outcome: key, attempt })
      setStats((s) => ({ ...s, calls: s.calls + 1 }))
      if (stopped) setLine(fiveTryLine(r.name))
      // Today clears this contact's call rows (callLogged.js).
      announceCallLogged(it.id, stopped ? fiveTryLine(r.name) : null, key)
      // A stopped lead is already in Nurture: no Nurture/Lost offer.
      setPhase(key === 'bad_number' && !stopped ? 'bad' : 'after')
    })
  }

  const move = (target, reason) => send(buildActionRequest({ action: 'set_stage', contactId: it.id, target, reason }), next)

  if (!it) {
    return (
      <Sheet title="Done for now" subtitle="Dial list" t={t} onClose={onClose}>
        <div className="text-ui">{stats.calls} calls · {stats.connected} connected · {stats.texts} texts</div>
        <button type="button" onClick={onClose} className={`${quiet} mt-4 w-full`}>Close</button>
      </Sheet>
    )
  }

  // A loan's buyer's agent: the log form drafts them the update.
  const buyer = agents?.get(it.id)?.find((a) => a.kind === 'buyer_agent')
  const buyerAgent = buyer ? { name: buyer.name, phone: buyer.phone || buyer.matched_phone } : null
  const text = textFor(it.book, it.textKey, r.name, { me })
  const isLead = LEAD_KINDS.has(it.kind)
  const held = busy || formBusy
  const parkPrompt = isLead && it.book === 'bay' && it.kind === 'move_nurture'

  return (
    <Sheet title={r.name || '(no name)'} subtitle={`${pos + 1} of ${queue.length} · ${it.label}`} t={t} onClose={onClose}>
      <div className="flex items-center gap-2 text-body text-muted">
        <BizBadge biz={it.book} /> <span>{r.stage}</span> {r.lead_source && <span>· {r.lead_source}</span>}
      </div>
      <div className="mt-2 flex items-center gap-2 text-body text-muted">
        <Pips item={it} /> <span>{[it.label, it.hint].filter(Boolean).join(' · ')}</span>
      </div>
      <div className="num mt-3 text-title font-bold">{formatPhone(r.phone) || 'No phone'}</div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {telHref(r.phone) && <a href={telHref(r.phone)} className={`${quiet} grid place-items-center`}>Call on phone</a>}
        {r.crm_profile_url && <a href={r.crm_profile_url} target="_blank" rel="noreferrer" className={`${quiet} grid place-items-center`}>Open {CRM_LABEL[it.book]}</a>}
      </div>

      {error && (
        <div role="alert" className="mt-3 rounded-lg border px-3 py-2 text-body" style={{ borderColor: 'var(--neg-line)', background: 'var(--neg-bg)', color: 'var(--neg-ink)' }}>
          {error.text}
          {error.retry && <button type="button" onClick={error.retry} className="ml-2 font-semibold underline">Retry</button>}
        </div>
      )}

      {phase === 'call' && (
        <>
          {it.kind === 'move_nurture' && (
            <button type="button" disabled={busy} onClick={() => move('nurture')} className="mt-4 min-h-[42px] w-full rounded-lg text-body font-bold text-white" style={{ background: t.accent }}>Move to Nurture</button>
          )}
          <div className="mt-4 text-caption font-semibold text-dim">How did it go?</div>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            <button type="button" disabled={busy} className={quiet} onClick={() => logOutcome('no_answer')}>No answer</button>
            <button type="button" disabled={busy} className={quiet} onClick={() => logOutcome('voicemail')}>Left voicemail</button>
            <button type="button" disabled={busy} className={quiet} onClick={() => setPhase('log')} style={{ color: 'var(--pos-ink)' }}>Talked</button>
            <button type="button" disabled={busy} className={quiet} onClick={() => logOutcome('bad_number')}>Bad number</button>
          </div>
        </>
      )}

      {phase === 'log' && (
        <div className="mt-4">
          <OutcomeForm
            key={it.id}
            person={{ id: it.id, name: r.name, biz: it.book, stage: r.stage, phone: r.phone }}
            onCadence={cadenceOf(it).cadence}
            attempt={cadenceOf(it).attempt}
            preset="talked"
            agent={buyerAgent}
            onLogged={({ line, outcome } = {}) => {
              setStats((s) => ({ ...s, calls: s.calls + 1, connected: s.connected + 1 }))
              announceCallLogged(it.id, line, outcome)
            }}
            onClose={next}
            onBusy={setFormBusy}
          />
        </div>
      )}

      {phase === 'after' && (
        <div className="mt-4 flex flex-col gap-2">
          {line && <div role="status" className="rounded-lg bg-panel2 px-3 py-2 text-body">{line}</div>}
          {parkPrompt && !line && <button type="button" disabled={busy} onClick={() => move('nurture')} className="min-h-[42px] rounded-lg text-body font-bold text-white" style={{ background: t.accent }}>Move to Nurture</button>}
          {text && smsHref(r.phone, text, it.id) && (
            <>
              <div className="rounded-lg bg-panel2 px-3 py-2 text-body">{text}</div>
              <div className="grid grid-cols-2 gap-2">
                <a href={smsHref(r.phone, text, it.id)} className={`${quiet} grid place-items-center`}>Text</a>
                <button type="button" disabled={busy} className={quiet} onClick={() => send(buildActionRequest({ action: 'add_note', contactId: it.id, body: `Texted: ${text}` }), () => setStats((s) => ({ ...s, texts: s.texts + 1 })))}>Log text</button>
              </div>
            </>
          )}
        </div>
      )}

      {phase === 'bad' && isLead && it.book === 'bay' && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} className={quiet} onClick={() => move('nurture')}>Move to Nurture</button>
          <button type="button" disabled={busy} className={quiet} onClick={() => move('lost', 'Unreachable')}>Mark Lost</button>
        </div>
      )}

      {phase !== 'log' && it.kind === 'loan_status' && (
        <AgentCalls key={it.id} agents={agents?.get(it.id)} checked={agentsChecked} borrowerId={it.id} borrowerName={r.name} />
      )}

      {/* Also under the Talked form: Next or Skip leaves it unlogged. Held
          while anything saves, so a save landing late can't skip a lead. */}
      <div className="mt-4 flex gap-2 border-t border-line pt-3">
        <button type="button" disabled={held} className={quiet} onClick={() => { setQueue((q) => [...q.slice(0, pos), ...q.slice(pos + 1), it]); setPhase('call'); setError(null); setLine(null) }}>Skip</button>
        <button type="button" disabled={held} className={quiet} onClick={async () => { await skipToday(it.id); next() }}>Not today</button>
        <button type="button" disabled={held} className={`${quiet} ml-auto`} onClick={next}>Next</button>
      </div>
    </Sheet>
  )
}
