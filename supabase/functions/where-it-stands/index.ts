// Writes "Where it stands" (contact_summaries) for the record page.
//   pg_cron, nightly: every on-board Bayway and MPG contact (cap 200).
//   The owner's app, after a call: POST { contact_id } for one person.
// The owner may only ask for one person (a valid UUID); the all-contacts run
// calls the paid Anthropic API, so it needs the cron secret.
// Env: ANTHROPIC_API_KEY (optional; template sentences without it),
// WHERE_MODEL (default claude-haiku-5-5).
import { serviceClient, logSync, fetchAll } from '../_shared/db.ts'
import { denyUnlessCron, safeEqual } from '../_shared/cron-auth.ts'
import { serveMonitored } from '../_shared/monitor.ts'
import { withCors } from '../_shared/cors.ts'
import { systemPrompt, userPrompt, cleanSummary, templateSummary, pickCandidates, decideWrite, runBudgeted, type StandFacts } from '../_shared/where-it-stands.ts'
import { pickLoan, LOAN_PICK_COLUMNS } from '../_shared/loan-pick.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX = 200
const CONCURRENCY = 4
const BUDGET_MS = 100_000 // stop starting contacts after ~100 s (the job's timeout is 150 s)
const DAY = 86_400_000
const days = (iso: string | null, now: number) => (iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY)) : null)
const latest = (...xs: (string | null | undefined)[]) =>
  xs.reduce<string | null>((a, b) => (!b ? a : !a || new Date(b) > new Date(a) ? b : a), null)

function anthropicAsk(apiKey: string, model: string) {
  return async (system: string, user: string) => {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      signal: AbortSignal.timeout(20_000),
      // Thinking off: it counts against max_tokens and a note needs none (see opportunity-nightly).
      body: JSON.stringify({ model, max_tokens: 600, thinking: { type: 'disabled' }, system, messages: [{ role: 'user', content: user }] }),
    })
    if (!res.ok) throw new Error(`anthropic ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const j = await res.json()
    if (j.stop_reason === 'max_tokens') throw new Error('reply cut off at max_tokens')
    return (j.content ?? []).map((c: { text?: string }) => c.text ?? '').join('')
  }
}

// Live people in both books, no summary first then oldest summary, the cap
// split fairly between the books (pickCandidates).
// deno-lint-ignore no-explicit-any
async function activeIds(db: any): Promise<string[]> {
  const [bay, mpg, sums] = await Promise.all([
    fetchAll(() => db.from('v_active_pipeline').select('id, stage').eq('business_id', 'bay').order('id')),
    fetchAll(() => db.from('v_mpg_contacts').select('id, stage').order('id')),
    fetchAll(() => db.from('contact_summaries').select('contact_id, generated_at, attempted_at').order('contact_id')),
  ])
  // The last try counts, so a contact whose model call keeps failing doesn't
  // sit at the front of the line every night.
  const generatedAt = new Map<string, string>(
    sums.map((r: { contact_id: string; generated_at: string; attempted_at: string | null }) => [r.contact_id, latest(r.generated_at, r.attempted_at) as string]),
  )
  return pickCandidates({ bay, mpg, generatedAt, cap: MAX })
}


// deno-lint-ignore no-explicit-any
async function loadFacts(db: any, id: string, now: number): Promise<StandFacts | null> {
  const { data: c, error: cErr } = await db.from('contacts').select('id, name, business_id, stage_key, stage_since').eq('id', id).maybeSingle()
  if (cErr) throw new Error(`contacts: ${cErr.message}`)
  if (!c) return null
  const [touches, acts, tasks, loans, board] = await Promise.all([
    // v_contact_touches covers every contact; v_lead_signals drops snoozed,
    // nurture, partner and inactive leads and would read as "no touch".
    db.from('v_contact_touches').select('last_outbound_at, last_inbound_at, crm_last_activity_at').eq('id', id).maybeSingle(),
    db.from('activities').select('type, occurred_at, direction, notes').eq('contact_id', id)
      .in('type', ['call', 'text', 'email', 'note', 'appointment']).order('occurred_at', { ascending: false }).limit(5),
    db.from('v_tasks').select('title, due_at').eq('contact_id', id).order('due_at', { ascending: true }).limit(1),
    c.business_id === 'bay'
      ? db.from('loans').select(`${LOAN_PICK_COLUMNS}, stage, firm_closing_on, lock_expires_on`).eq('contact_id', id).limit(50)
      : { data: [] },
    c.business_id === 'bay' ? db.from('v_active_pipeline').select('docs_outstanding').eq('id', id).maybeSingle() : { data: null },
  ])
  for (const [name, r] of [['v_contact_touches', touches], ['activities', acts], ['v_tasks', tasks], ['loans', loans], ['v_active_pipeline', board]] as const) {
    if (r.error) throw new Error(`${name}: ${r.error.message}`)
  }
  const t = touches.data
  const touch = latest(t?.last_outbound_at, t?.last_inbound_at, t?.crm_last_activity_at)
  const task = tasks.data?.[0]
  const l = pickLoan(loans.data, id)
  return {
    firstName: String(c.name || '').split(/\s+/)[0] || 'This lead',
    book: c.business_id,
    stage: c.stage_key,
    daysInStage: days(c.stage_since, now),
    lastTouchDays: days(touch, now),
    nextTask: task ? { title: task.title, due: task.due_at ? String(task.due_at).slice(0, 10) : null } : null,
    // Note text is cut to 200 characters: enough to say what happened.
    recent: (acts.data ?? []).map((a: { type: string; occurred_at: string; direction: string | null; notes: string | null }) => ({
      type: a.type, date: String(a.occurred_at).slice(0, 10), dir: a.direction, text: String(a.notes || '').slice(0, 200),
    })),
    loan: l ? { stage: l.stage, closing: l.firm_closing_on, lockExpires: l.lock_expires_on } : null,
    docsNeeded: Array.isArray(board.data?.docs_outstanding) ? board.data.docs_outstanding : [],
  }
}

serveMonitored('where-it-stands', withCors(async (req) => {
  const requestStart = Date.now()
  const db = serviceClient()
  const denied = await denyUnlessCron(req, { db, allowOwner: true })
  if (denied) return denied
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {}
  const one = typeof body?.contact_id === 'string' && UUID_RE.test(body.contact_id) ? body.contact_id : null
  // denyUnlessCron lets the owner through too. Only the cron secret may run
  // the whole book; the owner's app asks about one person by UUID.
  const sent = req.headers.get('x-cron-secret')
  const isCron = safeEqual(sent, Deno.env.get('CRON_SECRET')) || safeEqual(sent, Deno.env.get('CRON_SECRET_PREVIOUS'))
  if (!isCron && !one) return Response.json({ ok: false, error: 'contact_id (a UUID) is required' }, { status: 400 })
  if (body?.contact_id != null && !one) return Response.json({ ok: false, error: 'contact_id must be a UUID' }, { status: 400 })
  const now = Date.now()
  let ids: string[]
  try {
    ids = one ? [one] : await activeIds(db)
  } catch (e) {
    // Only the batch writes sync_log; the after-call path writes nothing.
    if (!one) await logSync(db, 'where-it-stands', 'error', 0, (e as Error).message)
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 })
  }
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  const ask = apiKey ? anthropicAsk(apiKey, Deno.env.get('WHERE_MODEL') ?? 'claude-haiku-5-5') : null
  let written = 0
  let template = 0
  let failed = 0
  let firstError = ''
  const { left } = await runBudgeted(ids, async (id) => {
    try {
      const facts = await loadFacts(db, id, now)
      if (!facts) return
      let model: string | null = null
      if (ask) {
        try {
          model = cleanSummary(await ask(systemPrompt(), userPrompt(facts)), { allow: [facts.stage, facts.loan?.stage], book: facts.book })
        } catch (e) {
          console.error(`where-it-stands ${id}: ${(e as Error).message}`)
        }
      }
      const { data: row, error: rErr } = await db.from('contact_summaries').select('generated_at').eq('contact_id', id).maybeSingle()
      if (rErr) throw new Error(`contact_summaries: ${rErr.message}`)
      const nowIso = new Date().toISOString()
      const decision = decideWrite({ modelText: model, hasKey: !!ask, existingGeneratedAt: row?.generated_at ?? null, template: templateSummary(facts), now: Date.now() })
      if (decision.action === 'keep') {
        // The model failed and a recent summary stays; note the try.
        const { error } = await db.from('contact_summaries').update({ attempted_at: nowIso }).eq('contact_id', id)
        if (error) throw new Error(`contact_summaries: ${error.message}`)
        return
      }
      const text = decision.text
      const { error } = await db.from('contact_summaries').upsert(
        { contact_id: id, summary: text, source: one ? 'after_call' : 'nightly', generated_at: nowIso, attempted_at: nowIso },
        { onConflict: 'contact_id' },
      )
      if (error) throw new Error(`contact_summaries: ${error.message}`)
      written++
      if (decision.template) template++
    } catch (e) {
      failed++
      firstError ||= (e as Error).message
      console.error(`where-it-stands ${id}: ${(e as Error).message}`)
    }
  }, { concurrency: CONCURRENCY, budgetMs: BUDGET_MS, start: requestStart })
  const allFailed = ids.length > 0 && failed === ids.length
  if (!one) {
    await logSync(db, 'where-it-stands', allFailed ? 'error' : 'ok', written,
      `${written} written, ${template} template, ${failed} failed, ${left} left for tomorrow${firstError ? `; first error: ${firstError}` : ''}`)
  }
  return Response.json({ ok: !allFailed, written, template, failed, left }, { status: allFailed ? 500 : 200 })
}))
