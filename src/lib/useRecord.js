// Everything the record page shows about one person, in one load: the
// v_people row, the board row (stage, health, docs, source), touch times, the
// matched Arive loan, quick facts, the lead form's first note (Bayway), the
// Zoho record (MPG), Where it stands,
// recent bot drafts, stage events, open tasks and recent activity. Plus the
// two fact writers. Reloads after any crm-action and when this contact's
// summary is rewritten.
//
// Only the v_people row is essential. Every other read settles on its own: a
// failure leaves that part empty and its name in `failed`, never a blank page.
// Two reads carry a "known" flag because their emptiness means something:
// touchKnown (no quiet pill when the touch read failed) and draftsKnown (a
// failed draft read must not look like "no bot"). The owner-only tables
// (lead_quick_facts, contact_summaries, contact_stage_events, bot_drafts)
// come back empty, not as errors, for the assistant login; that is normal.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { demoPerson } from './demoData'
import { friendlyError } from './friendlyError'
import { LOAN_COLUMNS } from './loansData'
import { fetchContactTouch } from './touches'
import { matchLoan, quickFactsMap, zohoValue, MPG_FIELDS, QUICK_FIELDS } from './recordFacts'
import { invokeCrmAction } from './writeback'
import { buildActionRequest, summarizeResult } from './crmActions'

const HEALTH = 'id, stage, stage_since, crm_created_at, last_outbound_call_at, open_task_count, oldest_open_due_at, lead_source'
const DOCS = ', docs_tracked, docs_outstanding, docs_oldest_requested_at, doc_notes'
const BOARD = { bay: { view: 'v_active_pipeline', columns: HEALTH + DOCS }, mpg: { view: 'v_mpg_contacts', columns: HEALTH } }
const TYPES = ['call', 'text', 'email', 'note', 'appointment', 'bot_note']
const BOT_DAYS = 14

const EMPTY = {
  forId: null, status: 'loading', error: null, failed: [], touchKnown: true, draftsKnown: true,
  person: null, board: null, signal: null, loan: null, quick: {}, raw: {}, firstNote: null,
  summary: null, drafts: [], stageEvents: [], tasks: [], activity: [],
}

// Runs one read to { data, error }; a throw or rejection becomes an error.
const settle = (run) => {
  try {
    return Promise.resolve(run()).then((r) => r || { data: null, error: null }, (error) => ({ data: null, error }))
  } catch (error) {
    return Promise.resolve({ data: null, error })
  }
}
const READ_ONLY = "Not saved: the assistant login can't edit facts"
const none = () => Promise.resolve({ data: null, error: null })

// readOnly (the assistant login): both fact writers refuse up front. Her RLS
// would turn a delete into a silent 0-row no-op, so don't let it look saved.
export function useRecord(id, { readOnly = false } = {}) {
  const [s, setS] = useState(EMPTY)
  const seq = useRef(0)

  const load = useCallback(async () => {
    if (!id) return
    const my = ++seq.current
    const fresh = () => my === seq.current
    if (isDemoMode) {
      const p = demoPerson(id)
      return setS({ ...EMPTY, forId: id, status: p ? 'ready' : 'missing', person: p || null })
    }
    try {
      const { data: person, error } = await supabase.from('v_people').select('*').eq('id', id).maybeSingle()
      if (!fresh()) return
      if (error) throw error
      if (!person) return setS({ ...EMPTY, forId: id, status: 'missing' })
      const biz = person.business_id
      const cfg = person.on_board ? BOARD[biz] : null
      const since = new Date(Date.now() - BOT_DAYS * 86_400_000).toISOString()
      const [board, touch, signal, loans, quick, raw, firstNote, summary, drafts, stageEvents, tasks, activity] = await Promise.all([
        cfg ? settle(() => supabase.from(cfg.view).select(cfg.columns).eq('id', id).maybeSingle()) : none(),
        settle(() => fetchContactTouch(id)),
        settle(() => supabase.from('v_lead_signals').select('lead_source, crm_created_at').eq('id', id).maybeSingle()),
        biz === 'bay' ? settle(() => supabase.from('loans').select(LOAN_COLUMNS).eq('contact_id', id).order('updated_at', { ascending: false }).limit(10)) : none(),
        biz === 'bay' ? settle(() => supabase.from('lead_quick_facts').select('field, value').eq('contact_id', id).limit(10)) : none(),
        biz === 'mpg' ? settle(() => supabase.from('contacts').select('raw').eq('id', id).maybeSingle()) : none(),
        // The lead form note (fub-sync fills contacts.first_note for Bayway only).
        // Read here, not from activity: that list is capped and often never had it.
        biz === 'bay' ? settle(() => supabase.from('contacts').select('first_note').eq('id', id).maybeSingle()) : none(),
        settle(() => supabase.from('contact_summaries').select('summary, generated_at').eq('contact_id', id).maybeSingle()),
        settle(() => supabase.from('bot_drafts').select('id, bot, created_at, status').eq('contact_id', id).gte('created_at', since)),
        settle(() => supabase.from('contact_stage_events').select('id, from_stage, to_stage, at').eq('contact_id', id).order('at', { ascending: false }).order('id', { ascending: false }).limit(50)),
        settle(() => supabase.from('v_tasks').select('id, title, due_at').eq('contact_id', id).order('due_at', { ascending: true }).limit(50)),
        settle(() => supabase.from('activities').select('id, type, occurred_at, notes, direction, excerpt:raw->>bodyExcerpt, content:raw->>content').eq('contact_id', id).in('type', TYPES)
          .order('occurred_at', { ascending: false }).limit(60)),
      ])
      if (!fresh()) return
      const parts = { board, touches: touch, signals: signal, loan: loans, quick, raw, firstNote, summary, drafts, stageEvents, tasks, activity }
      const failed = Object.keys(parts).filter((k) => parts[k].error)
      const touchKnown = !touch.error
      const t = touchKnown ? touch.data : null
      const sig = signal.data || {}
      setS({
        forId: id,
        status: 'ready',
        error: null,
        failed,
        touchKnown,
        draftsKnown: !drafts.error,
        person,
        board: board.data || null,
        // Touch times come only from v_contact_touches; lead_source and
        // crm_created_at from the lead signal row, else the board row.
        signal: {
          lead_source: sig.lead_source ?? board.data?.lead_source ?? null,
          crm_created_at: sig.crm_created_at ?? board.data?.crm_created_at ?? null,
          last_outbound_at: t?.last_outbound_at ?? null,
          last_inbound_at: t?.last_inbound_at ?? null,
          crm_last_activity_at: t?.crm_last_activity_at ?? null,
        },
        loan: matchLoan(loans.data, id),
        quick: quickFactsMap(quick.data),
        raw: raw.data?.raw || {},
        firstNote: firstNote.data?.first_note || null,
        summary: summary.data || null,
        drafts: drafts.data || [],
        stageEvents: stageEvents.data || [],
        tasks: tasks.data || [],
        activity: activity.data || [],
      })
    } catch (e) {
      if (!fresh()) return
      // Keep what is on screen on a failed reload; say what happened.
      setS((x) => (x.forId === id && x.person ? { ...x, status: 'ready', error: friendlyError(e) } : { ...EMPTY, forId: id, status: 'error', error: friendlyError(e) }))
    }
  }, [id])

  useEffect(() => {
    if (!id) {
      setS({ ...EMPTY, status: 'missing' })
      return undefined
    }
    setS(EMPTY)
    load()
    return () => {
      seq.current += 1 // a late answer for this id is dropped
    }
  }, [id, load])

  useEffect(() => {
    // A done event names its contact; reload for ours, or when it names none
    // (a complete_task by task id) and so could be anyone's.
    const again = (e) => {
      const d = e.detail
      const named = d?.contact_id || d?.contact_ids
      if (!named || d.contact_id === id || d.contact_ids?.includes?.(id)) load()
    }
    const mine = (e) => {
      if (e.detail?.contactId === id) load()
    }
    window.addEventListener('crm-action:done', again)
    window.addEventListener('summary:refreshed', mine)
    return () => {
      window.removeEventListener('crm-action:done', again)
      window.removeEventListener('summary:refreshed', mine)
    }
  }, [id, load])

  // Bayway quick field: '' deletes it. Returns an error string or null.
  const saveQuick = async (field, value) => {
    if (readOnly) return READ_ONLY
    if (isDemoMode) return 'Not saved: demo mode keeps nothing'
    if (!QUICK_FIELDS.some((f) => f.key === field)) return `Not saved: ${field} isn't a quick field`
    const v = String(value || '').trim()
    const q = v
      ? supabase.from('lead_quick_facts').upsert({ contact_id: id, field, value: v, updated_at: new Date().toISOString() }, { onConflict: 'contact_id,field' })
      : supabase.from('lead_quick_facts').delete().eq('contact_id', id).eq('field', field)
    const { error } = await q
    if (error) return friendlyError(error)
    setS((x) => (x.forId === id ? { ...x, quick: { ...x.quick, [field]: v || undefined } } : x))
    return null
  }

  // MPG Zoho field through crm-action. Nothing is kept locally on failure.
  // Invalid input and read-only fields are refused here, before any call.
  const saveZoho = async (field, shown) => {
    if (readOnly) return READ_ONLY
    if (isDemoMode) return 'Not saved: demo mode keeps nothing'
    const f = MPG_FIELDS.find((x) => x.key === field)
    if (!f || f.readOnly) return `Not saved: ${f?.label || field} can't be changed here`
    const v = zohoValue(field, shown)
    if (typeof v === 'number' && Number.isNaN(v)) return `Not saved: ${f.label} needs ${f.type === 'money' ? 'a dollar amount' : 'one of the listed choices'}`
    if (f.type === 'bool' && v == null) return `Not saved: ${f.label} needs a choice`
    try {
      const res = await invokeCrmAction(buildActionRequest({ action: 'set_fields', contactId: id, fields: { [field]: v } }))
      // The page reloads from the crm-action:done event for this contact.
      if (res?.status === 'ok') return null
      return summarizeResult(res, 'mpg').text || "Couldn't save to Zoho, try again"
    } catch (e) {
      return `Not saved: ${e.message}`
    }
  }

  // Until this id's own load lands, show the loading state, never the last id's page.
  const view = s.forId === id || (!id && s.status === 'missing') ? s : EMPTY
  return { ...view, reload: load, saveQuick, saveZoho }
}
