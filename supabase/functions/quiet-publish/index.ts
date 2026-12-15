// Publishes Bayway quiet deals to FollowUpBoss for Claude Duet (spec
// 2026-12-10 Duet, section 1): tag CA Quiet and field CA Quiet Info on quiet
// contacts, removed when they're no longer quiet. Touches nothing else.
// pg_cron weekdays 12:30 UTC (migration 0092): 6:30 AM CST / 7:30 AM CDT.
import { serviceClient, logSync, fetchAll } from '../_shared/db.ts'
import { denyUnlessCron } from '../_shared/cron-auth.ts'
import { fubGet, fubSend } from '../_shared/fub.ts'
import { serveMonitored } from '../_shared/monitor.ts'
import { quietDeals } from '../_shared/quiet-core.ts'
import { INFO_LABEL, fieldNameFor, publishPlan, withLoanStages, retagQuiet } from '../_shared/quiet-publish.ts'

// The same defaults as DEFAULT_RULES in src/lib/priorityQueue.js, for a
// settings row missing a key (migration 0084 seeds quiet_days_by_stage).
const FALLBACK = { quiet_days: 7, quiet_days_by_stage: {}, use_crm_last_activity_fallback: false }

serveMonitored('quiet-publish', async (req: Request) => {
  const db = serviceClient()
  const denied = await denyUnlessCron(req, { db, allowOwner: true })
  if (denied) return denied
  try {
    const { data: setting, error: setErr } = await db.from('settings').select('value').eq('key', 'priority_rules').maybeSingle()
    if (setErr) throw new Error(`settings: ${setErr.message}`)
    const rules = { ...FALLBACK, ...(setting?.value || {}) }

    // The same rows Today's "Going quiet" runs quietDeals over: select('*'),
    // so every column the rule reads (stage, stage_since, crm_created_at,
    // last_outbound_at, last_inbound_at, crm_last_activity_at) comes along.
    const signals = await fetchAll(() => db.from('v_lead_signals').select('*').eq('business_id', 'bay'))
    const loans = await fetchAll(() => db.from('loans').select('contact_id, stage_group').in('stage_group', ['processing', 'closing']))
    const quiet = quietDeals(withLoanStages(signals, loans), rules, Date.now())

    const contacts = (await fetchAll(() =>
      db.from('contacts').select('id, external_id, tags:raw->tags').eq('business_id', 'bay').eq('source_crm', 'fub'),
    )).map((c: { tags: unknown }) => ({ ...c, tags: Array.isArray(c.tags) ? c.tags : [] }))

    const fields = await fubGet('/customFields', { limit: 100 })
    const field = fieldNameFor(fields.customfields || fields.customFields || [], INFO_LABEL)

    // The synced tags decide who to write; FUB's live tags decide what to
    // send, since PUT /people replaces the whole list and the copy can lag.
    // One person failing does not stop the rest.
    const plan = publishPlan({ quiet, contacts, field })
    let written = 0
    const failures: string[] = []
    for (const op of plan) {
      try {
        const person = await fubGet(`/people/${op.externalId}`)
        await fubSend('PUT', `/people/${op.externalId}`, { tags: retagQuiet(person.tags, op.quiet), [field]: op.body[field] })
        written++
      } catch (e) {
        failures.push(`${op.externalId}: ${String((e as Error).message || e).slice(0, 120)}`)
      }
    }

    const allFailed = plan.length > 0 && written === 0
    const message =
      `${quiet.length} quiet, ${written}/${plan.length} written` +
      (failures.length ? `, ${failures.length} failed (${failures.slice(0, 3).join('; ')})` : '')
    await logSync(db, 'quiet-publish', allFailed ? 'error' : 'ok', written, message)
    return Response.json({ ok: !allFailed, quiet: quiet.length, planned: plan.length, written, failed: failures.length }, { status: allFailed ? 500 : 200 })
  } catch (e) {
    await logSync(db, 'quiet-publish', 'error', 0, String((e as Error).message || e))
    return Response.json({ ok: false, error: String((e as Error).message || e) }, { status: 500 })
  }
})
