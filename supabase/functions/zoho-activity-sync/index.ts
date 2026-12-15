// Scheduled Zoho CRM (MPG) ACTIVITY sync (calls, plus a per-lead emails pass). Separate
// from zoho-sync / zoho-task-sync so it runs on its own cadence and logs its
// own sync_log line ('zoho-activity'). Read-only against Zoho: only GETs, never
// writes back. Until the ZOHO_CLIENT_ID / ZOHO_CLIENT_SECRET /
// ZOHO_REFRESH_TOKEN secrets are set this logs a "credentials not set" error
// row each run — expected, and visible on Sync Status exactly like zoho-sync.
// See docs/phase-activity-zoho-setup.md.

import { serviceClient, logSync, fetchAll } from '../_shared/db.ts'
import { denyUnlessCron } from '../_shared/cron-auth.ts'
import { getAccessToken } from '../_shared/zoho.ts'
import {
  fetchCalls,
  mapActivity,
  fetchLeadEmails,
  mapZohoEmail,
  emailCheckList,
  emailPassSkipped,
  myZohoEmailsFrom,
  leadEmailError,
  leadFailureSummary,
  emailLogLine,
  activityRunFailed,
} from '../_shared/zoho-activity.ts'
import { serveMonitored } from '../_shared/monitor.ts'

const NINETY_DAYS_MS = 90 * 86_400_000

serveMonitored('zoho-activity-sync', async (req) => {
  const denied = await denyUnlessCron(req)
  if (denied) return denied
  const db = serviceClient()
  let upserted = 0

  try {
    const { accessToken, apiHost } = await getAccessToken({ db })

    // Zoho record id -> our contacts.id, so activities resolve their contact.
    // Contacts are synced from both Zoho Leads and Contacts (see zoho.ts), so
    // Who_Id / Parent_Id ids land in this same map. Paginate past the 1000-row
    // cap and fail loud on error — a truncated map would silently null the
    // contact link on every activity beyond it (same as fub-activity-sync).
    let contactMapRows
    try {
      contactMapRows = await fetchAll(() =>
        db.from('contacts').select('id, external_id').eq('source_crm', 'zoho'),
      )
    } catch (e) {
      throw new Error(`contact map: ${e?.message || e}`)
    }
    const contactIdByExternal = new Map(contactMapRows.map((r) => [r.external_id, r.id]))

    // Incremental since the last successful run; first run is bounded to 90 days
    // so we don't pull the entire history at once. zohoList sends this as an
    // If-Modified-Since header (Zoho filters on Modified_Time).
    const { data: lastOk } = await db
      .from('sync_log')
      .select('ran_at')
      .eq('source', 'zoho-activity')
      .eq('status', 'ok')
      .order('ran_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const since = lastOk?.ran_at || new Date(Date.now() - NINETY_DAYS_MS).toISOString()

    // Calls only. Meetings (Events) and Notes are deferred: the sync user's
    // Zoho profile has no read access to the Meetings module, and the list-all
    // Notes API is admin-only. Both mappings still live in zoho-activity.ts, so
    // re-enabling is a one-line change here once permissions are granted (or a
    // per-contact Notes pass is added). See docs/phase-activity-zoho-setup.md.
    // Kept as a list so adding modules back stays a one-liner; the per-module
    // try/catch also isolates any future addition's failure.
    const fetchers = [['call', fetchCalls]]

    const rows = []
    const counts = []
    const skipped = []
    // Core fetchers that returned; the run's status comes from these only
    // (see activityRunFailed).
    let coreOk = 0
    for (const [type, fetchFn] of fetchers) {
      try {
        const records = await fetchFn(apiHost, accessToken, since)
        // An id-less record would map to external_id "<type>-undefined" and
        // collide under unique (source_crm, external_id) — drop it.
        for (const rec of records) {
          if (rec.id == null) continue
          rows.push(mapActivity(rec, type, contactIdByExternal))
        }
        counts.push(`${type}:${records.length}`)
        coreOk += 1
      } catch (e) {
        skipped.push(`${type} (${String(e?.message || e).slice(0, 100)})`)
      }
    }

    // Per-lead Emails pass (spec 2026-12-10 Replies). Zoho keeps email on each
    // lead's Emails related list once Chandler turns on Zoho's email sync. The
    // latest 'zoho-email' log row drives both the once-a-day "appears off" line
    // and the guard: after today's probe found sync off, skip the pass (up to
    // 150 API calls of empty lists) for the rest of the Central day.
    // The 'zoho-email' line is written after the upsert (emailLog), so a failed
    // upsert doesn't leave a line saying emails were stored.
    let emailLog = null
    try {
      const { data: lastEmailLog } = await db
        .from('sync_log')
        .select('ran_at, message')
        .eq('source', 'zoho-email')
        .order('ran_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (emailPassSkipped(lastEmailLog, new Date())) {
        counts.push('email:skipped (sync off)')
      } else {
        const leads = await fetchAll(() =>
          db
            .from('contacts')
            .select('id, external_id, person_stage, last_touch_at')
            .eq('business_id', 'mpg')
            .eq('source_crm', 'zoho'),
        )
        const checks = emailCheckList(leads, Date.now())
        const myEmails = myZohoEmailsFrom((k) => Deno.env.get(k))
        // One email can sit on two leads' lists; a repeated external_id in one
        // batch fails the whole upsert, so keep the first.
        const seen = new Set()
        let emailCount = 0
        let succeeded = 0
        const errors = []
        let stopped = false
        // One lead's failure doesn't end the pass (see leadEmailError): a
        // converted/deleted lead has no emails, 401/429 stop it, anything else
        // is counted and the next lead is tried.
        for (const l of checks) {
          let list
          try {
            list = await fetchLeadEmails(apiHost, accessToken, l.external_id)
          } catch (e) {
            const kind = leadEmailError(e)
            if (kind === 'gone') continue
            if (kind === 'stop') {
              skipped.push(`email (stopped: ${String(e?.message || e).slice(0, 100)})`)
              stopped = true
              break
            }
            errors.push(e)
            continue
          }
          succeeded += 1
          for (const rec of list) {
            const row = mapZohoEmail(rec, l.id, myEmails)
            if (!row || seen.has(row.external_id)) continue
            seen.add(row.external_id)
            rows.push(row)
            emailCount += 1
          }
        }
        counts.push(`email:${emailCount}`)
        const failures = leadFailureSummary(errors)
        if (failures) skipped.push(failures)
        emailLog = emailLogLine({
          succeeded,
          emailCount,
          lastLoggedAt: lastEmailLog?.ran_at || null,
          stopped,
          failed: errors.length,
        })
      }
    } catch (e) {
      skipped.push(`email (${String(e?.message || e).slice(0, 100)})`)
    }

    if (rows.length) {
      const { error } = await db
        .from('activities')
        .upsert(rows, { onConflict: 'source_crm,external_id' })
      if (error) throw new Error(`activity upsert: ${error.message}`)
      upserted += rows.length
    }
    if (emailLog) await logSync(db, 'zoho-email', 'ok', emailLog[0], emailLog[1])

    const summary = [counts.join(' '), skipped.length ? `skipped ${skipped.join('; ')}` : '']
      .filter(Boolean)
      .join(' | ')
    // Error when every core fetcher failed (the Calls fetch today), whatever
    // the email pass did: `since` is the last ok run, so logging ok over a
    // failed Calls fetch would lose that window's calls for good.
    const allFailed = activityRunFailed({ coreOk })
    await logSync(db, 'zoho-activity', allFailed ? 'error' : 'ok', upserted, summary || null)
    return new Response(JSON.stringify({ ok: !allFailed, upserted, counts, skipped }), {
      status: allFailed ? 500 : 200,
      headers: { 'content-type': 'application/json' },
    })
  } catch (err) {
    await logSync(db, 'zoho-activity', 'error', upserted, String(err?.message || err))
    return new Response(JSON.stringify({ ok: false, error: String(err?.message || err) }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    })
  }
})
