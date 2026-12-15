// Scheduled FollowUpBoss ACTIVITY sync (calls, texts, emails, notes,
// appointments). Separate from fub-sync so it runs on its own cadence and logs
// its own sync_log line ('fub-activity'). Read-only against FUB: only GETs,
// never writes back. See docs/phase-activity-fub-setup.md.

import { serviceClient, logSync, fetchAll, linkFubOrphans } from '../_shared/db.ts'
import { denyUnlessCron } from '../_shared/cron-auth.ts'
import { fetchPersonById } from '../_shared/fub.ts'
import { draftsFromBotNotes } from '../_shared/bot-draft.ts'
import { myFubUserId, unresolvedPersonIds, keepActivityRecord } from '../_shared/fub-owner.ts'
import {
  fetchCalls,
  fetchTextsForContact,
  fetchNotes,
  fetchAppointments,
  fetchEmailsForContact,
  mapActivity,
  dedupeByExternalId,
  emailPassPlan,
  isWidePass,
  nextEmailPassState,
  failureSummary,
  isNotFoundError,
  wideBudgetSpent,
  myEmailsFrom,
} from '../_shared/fub-activity.ts'
import { serveMonitored } from '../_shared/monitor.ts'

const NINETY_DAYS_MS = 90 * 86_400_000
// Owner lookups per run for people not in our contacts (see below).
const MAX_OWNER_LOOKUPS = 200

serveMonitored('fub-activity-sync', async (req) => {
  const denied = await denyUnlessCron(req)
  if (denied) return denied
  const db = serviceClient()
  let upserted = 0

  // Optional one-time backfill: POST { "since": "2026-01-17T00:00:00Z" } (or
  // ?since=...) widens the window for the globally-listable types so history
  // can be pulled in one pass. Absent => normal incremental behavior. The email
  // pass intentionally ignores this (it stays incremental) to avoid one /emails
  // call per contact across the whole book in a single invocation.
  let overrideSince = null
  try {
    overrideSince = new URL(req.url).searchParams.get('since')
    if (!overrideSince && req.method === 'POST') {
      const body = await req.json().catch(() => ({}))
      overrideSince = body?.since || null
    }
  } catch {
    // no request/body — run incrementally
  }

  try {
    // FUB person id -> our contacts.id, so activities resolve their contact.
    // Paginate past the 1000-row cap: a truncated map silently drops the
    // contact link on every activity beyond it. fetchAll also throws on error,
    // which this read previously swallowed — an empty map would have nulled
    // every activity's contact while logging ok.
    let contactMapRows
    try {
      contactMapRows = await fetchAll(() =>
        db.from('contacts').select('id, external_id').eq('source_crm', 'fub'),
      )
    } catch (e) {
      throw new Error(`contact map: ${e?.message || e}`)
    }
    const contactIdByExternal = new Map(contactMapRows.map((r) => [r.external_id, r.id]))

    // Incremental since the last successful run; first run is bounded to 90 days
    // so we don't pull the entire history of an 800+ contact account at once.
    const { data: lastOk } = await db
      .from('sync_log')
      .select('ran_at')
      .eq('source', 'fub-activity')
      .eq('status', 'ok')
      .order('ran_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const since = lastOk?.ran_at || new Date(Date.now() - NINETY_DAYS_MS).toISOString()
    // Global (listable) types honor a backfill override; email pass keeps `since`.
    const globalSince = overrideSince || since

    // Each activity type is fetched independently so one endpoint's failure
    // can't abort the rest. Some FUB list endpoints can't be listed globally
    // (/emails and /textMessages require a personId filter and 400s otherwise);
    // those are fetched per contact in the pass below. We
    // skip those and record which ones in the sync_log message.
    const fetchers = [
      ['call', fetchCalls],
      ['note', fetchNotes],
      ['appointment', fetchAppointments],
    ]

    // His own addresses decide email direction when FUB sends no flag
    // (spec 2026-12-10 Replies; see myEmailsFrom).
    const myEmails = myEmailsFrom((k) => Deno.env.get(k))

    const rows = []
    const counts = []
    const skipped = []
    for (const [type, fetchFn] of fetchers) {
      try {
        const records = await fetchFn(globalSince)
        for (const rec of records) rows.push(mapActivity(rec, type, contactIdByExternal, { myEmails }))
        counts.push(`${type}:${records.length}`)
      } catch (e) {
        skipped.push(`${type} (${String(e?.message || e).slice(0, 100)})`)
      }
    }

    // Per-contact email pass. /emails won't list account-wide, so fetch by
    // personId. Every run: contacts touched since `since` (a new email bumps the
    // contact's lastActivity, so that set is the one most likely to have new
    // email). Every 15 minutes a "wide" round also checks every board contact,
    // every contact with an open task, and everyone he emailed in 30 days, from
    // the last wide round, so a reply that didn't bump lastActivity still lands.
    // A round that doesn't fit one run's time budget carries on next run from
    // a cursor (settings.fub_email_pass). See emailPassPlan / nextEmailPassState
    // and spec 2026-12-10 Replies. The backfill override doesn't apply here.
    let passState = null
    try {
      const passStart = Date.now()
      const { data: passRow } = await db.from('settings').select('value').eq('key', 'fub_email_pass').maybeSingle()
      const pass = passRow?.value || null
      // Bounded by `since`, but a first run reaches back 90 days and can return
      // the whole active book — paginate so it can't truncate. A throw here is
      // caught below and recorded as a skipped email pass, not a sync failure.
      const recent = await fetchAll(() =>
        db
          .from('contacts')
          .select('id, external_id')
          .eq('business_id', 'bay')
          .eq('source_crm', 'fub')
          .gte('last_touch_at', since),
      )
      let active = []
      let withTasks = []
      let emailed = []
      if (isWidePass(pass, passStart)) {
        const ids = new Set(
          (await fetchAll(() => db.from('v_active_pipeline').select('id').eq('business_id', 'bay'))).map((r) => r.id),
        )
        const taskIds = new Set(
          (await fetchAll(() => db.from('v_tasks').select('contact_id').eq('business_id', 'bay')))
            .map((r) => r.contact_id)
            .filter(Boolean),
        )
        // Emails stored before direction existed have direction null; count
        // them as his so this set isn't empty for the first month.
        const sent = new Set(
          (
            await fetchAll(() =>
              db
                .from('activities')
                .select('contact_id')
                .eq('business_id', 'bay')
                .eq('type', 'email')
                .or('direction.eq.outbound,direction.is.null')
                .gte('occurred_at', new Date(passStart - 30 * 86_400_000).toISOString()),
            )
          )
            .map((r) => r.contact_id)
            .filter(Boolean),
        )
        const want = [...new Set([...ids, ...taskIds, ...sent])]
        const rowsById = new Map()
        for (let i = 0; i < want.length; i += 300) {
          const { data, error } = await db.from('contacts').select('id, external_id').in('id', want.slice(i, i + 300))
          if (error) throw new Error(`email pass contacts: ${error.message}`)
          for (const r of data || []) rowsById.set(r.id, r)
        }
        active = [...ids].map((id) => rowsById.get(id)).filter(Boolean)
        withTasks = [...taskIds].map((id) => rowsById.get(id)).filter(Boolean)
        emailed = [...sent].map((id) => rowsById.get(id)).filter(Boolean)
      }
      const plan = emailPassPlan({ recent, active, withTasks, emailed, since, pass, now: passStart })
      let emailCount = 0
      let textCount = 0
      const errors = []
      // Text failures are counted on their own and never hold the email round:
      // texts are a side passenger on this pass.
      const textErrors = []
      // One contact's failure doesn't stop the pass; it's counted instead.
      const fetchOne = async (c) => {
        try {
          const emails = await fetchEmailsForContact(c.external_id, c.since)
          for (const rec of emails) {
            const row = mapActivity(rec, 'email', contactIdByExternal, { myEmails })
            if (!row.contact_id) row.contact_id = c.id // we fetched by this person
            rows.push(row)
          }
          emailCount += emails.length
        } catch (e) {
          // A person gone from FUB has nothing to fetch; anything else counts.
          if (!isNotFoundError(e)) errors.push(e)
        }
        try {
          const texts = await fetchTextsForContact(c.external_id, c.since)
          for (const rec of texts) {
            const row = mapActivity(rec, 'text', contactIdByExternal, { myEmails })
            if (!row.contact_id) row.contact_id = c.id
            rows.push(row)
          }
          textCount += texts.length
        } catch (e) {
          if (!isNotFoundError(e)) textErrors.push(e)
        }
      }
      // Recent contacts first and always: their window is lost if skipped.
      for (const c of plan.recent) await fetchOne(c)
      // Then the wide queue, serially (fubGet has no 429 retry), until the
      // budget runs out (at least one per run; see wideBudgetSpent). Started
      // fetches finish; no new ones start after it.
      let lastId = null
      let done = 0
      for (const c of plan.wideQueue) {
        if (wideBudgetSpent(done, Date.now() - passStart)) break
        await fetchOne(c)
        lastId = c.id
        done += 1
      }
      const finished = done === plan.wideQueue.length
      passState = nextEmailPassState({ prev: pass, wide: plan.wide, now: passStart, finished, lastId, failed: errors.length > 0 })
      const wideNote = plan.wide ? ` (wide ${plan.recent.length + done}/${plan.recent.length + plan.wideQueue.length}${finished ? '' : ', continues'})` : ''
      counts.push(`email:${emailCount}${wideNote}`)
      counts.push(`text:${textCount}`)
      const failures = failureSummary(errors)
      if (failures) skipped.push(failures)
      const textFailures = failureSummary(textErrors, 'text')
      if (textFailures) skipped.push(textFailures)
    } catch (e) {
      skipped.push(`email (${String(e?.message || e).slice(0, 100)})`)
    }

    // A repeated external_id in one batch fails the whole upsert (and, since
    // `since` only advances on an ok run, every run after it). See
    // dedupeByExternalId.
    // Chandler's book only (see _shared/fub-owner.ts). The contact map holds
    // only his people, so activity on anyone else's lead won't resolve. Look
    // each unknown person up once to tell another agent's lead (dropped) from
    // one of his the contact sync hasn't stored yet (kept: since only moves
    // forward, dropping it would lose that activity for good).
    const myId = myFubUserId((k) => Deno.env.get(k))
    let owned = rows
    if (myId) {
      const ownerByPersonId = new Map()
      for (const pid of unresolvedPersonIds(rows.map((r) => r.raw), contactIdByExternal).slice(0, MAX_OWNER_LOOKUPS)) {
        try {
          const p = await fetchPersonById(pid)
          ownerByPersonId.set(pid, p?.assignedUserId != null ? String(p.assignedUserId) : '')
        } catch {
          // No entry: kept (see keepActivityRecord).
        }
      }
      owned = rows.filter((r) => keepActivityRecord(r.raw, contactIdByExternal, ownerByPersonId, myId))
      if (owned.length < rows.length) counts.push(`other-agents:${rows.length - owned.length}`)
    }

    const unique = dedupeByExternalId(owned)
    if (unique.length < owned.length) counts.push(`dupes:${owned.length - unique.length}`)
    if (unique.length) {
      const { error } = await db
        .from('activities')
        .upsert(unique, { onConflict: 'source_crm,external_id' })
      if (error) throw new Error(`activity upsert: ${error.message}`)
      upserted += unique.length
    }
    // Record the email pass's progress only once its emails are stored, so a
    // failed upsert makes the next run repeat from the same point.
    if (passState) {
      const { error } = await db
        .from('settings')
        .upsert({ key: 'fub_email_pass', value: passState }, { onConflict: 'key' })
      if (error) skipped.push(`email pass mark (${error.message.slice(0, 100)})`)
    }
    const linked = await linkFubOrphans(db)

    // Duet's draft notes -> bot_drafts (spec 2026-12-10 Duet, section 3).
    // A sweep over stored bot_note activities, not just this run's batch, so a
    // note whose draft step failed, or whose contact wasn't linked yet (the
    // orphan link above fills contact_id), is picked up on a later run.
    // Idempotent: bot_drafts.fub_note_id is unique (0091) and we ignore
    // duplicates. A draft DELETED from bot_drafts within 14 days of its note
    // would be recreated; skipped/approved drafts stay in the table, so they
    // never come back. Errors are warnings in the run message, not failures.
    // Notes with no contact_id are not counted: that would cost another query
    // each run for a line nobody acts on.
    // Reported apart from `counts`: the allFailed test below reads counts, and
    // a sweep that re-sees old drafts every run says nothing about the fetch.
    let draftNote = ''
    try {
      const sinceDraft = new Date(Date.now() - 14 * 86_400_000).toISOString()
      const botNotes = await fetchAll(() =>
        db
          .from('activities')
          .select('id, external_id, contact_id, raw')
          .eq('business_id', 'bay')
          .eq('source_crm', 'fub')
          .eq('type', 'bot_note')
          .not('contact_id', 'is', null)
          .gte('occurred_at', sinceDraft)
          .order('id'),
      )
      if (botNotes.length) {
        const byId = new Map()
        const ids = [...new Set(botNotes.map((n) => n.contact_id))]
        for (let i = 0; i < ids.length; i += 300) {
          const { data, error } = await db.from('contacts').select('id, name, email').in('id', ids.slice(i, i + 300))
          if (error) throw new Error(`contacts: ${error.message}`)
          for (const c of data || []) byId.set(c.id, c)
        }
        const { drafts, skipped: bad } = draftsFromBotNotes(botNotes, byId)
        skipped.push(...bad)
        if (drafts.length) {
          const { error } = await db.from('bot_drafts').upsert(drafts, { onConflict: 'fub_note_id', ignoreDuplicates: true })
          if (error) throw new Error(`upsert: ${error.message}`)
          draftNote = `bot drafts checked:${drafts.length}`
        }
      }
    } catch (e) {
      skipped.push(`bot drafts (${String(e?.message || e).slice(0, 100)})`)
    }

    // Only a total wipeout (every endpoint failed) is an error; a partial run
    // still succeeds. The message keeps per-type counts + skips for diagnosis.
    const summary = [
      overrideSince ? `backfill since ${overrideSince}` : '',
      counts.join(' '),
      draftNote,
      linked,
      skipped.length ? `skipped ${skipped.join('; ')}` : '',
    ]
      .filter(Boolean)
      .join(' | ')
    // Error only on a total wipeout — nothing at all was fetched successfully
    // (counts gets an entry for every type that returned, including email).
    const allFailed = counts.length === 0
    await logSync(db, 'fub-activity', allFailed ? 'error' : 'ok', upserted, summary || null)
    return new Response(JSON.stringify({ ok: !allFailed, upserted, counts, skipped }), {
      status: allFailed ? 500 : 200,
      headers: { 'content-type': 'application/json' },
    })
  } catch (err) {
    await logSync(db, 'fub-activity', 'error', upserted, String(err?.message || err))
    return new Response(JSON.stringify({ ok: false, error: String(err?.message || err) }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    })
  }
})
