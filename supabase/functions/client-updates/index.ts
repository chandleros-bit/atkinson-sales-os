// Weekly client updates (Updog specs Release 1 #5). Fridays (0096): one email
// draft per Bayway borrower with an open loan and documents still needed in
// borrower_docs, into bot_drafts as bot 'weekly_client'. The LO approves it in
// Drafts; approving opens it in Outlook and logs a CA note, as for every bot.
// Nothing is sent from here. Safe to run twice in a week (one draft per
// borrower per week). Off when settings.updog_r1_client_updates = false.
// Deployed --no-verify-jwt like the other cron functions; only pg_cron
// (x-cron-secret) gets in. Logs 'client-updates'.

import { serviceClient, logSync, fetchAll } from '../_shared/db.ts'
import { denyUnlessCron } from '../_shared/cron-auth.ts'
import { serveMonitored } from '../_shared/monitor.ts'
import { BOT, buildClientUpdates, centralDate } from '../_shared/client-update.ts'

serveMonitored('client-updates', async (req) => {
  const denied = await denyUnlessCron(req)
  if (denied) return denied
  const db = serviceClient()
  try {
    const { data: flag } = await db.from('settings').select('value').eq('key', 'updog_r1_client_updates').maybeSingle()
    if (flag?.value === false) {
      await logSync(db, 'client-updates', 'ok', 0, 'off (updog_r1_client_updates = false)')
      return Response.json({ ok: true, off: true })
    }
    const week = centralDate(new Date())

    const loans = await fetchAll(() =>
      db.from('loans')
        .select('id, contact_id, stage, stage_group, borrower_first, borrower_name, borrower_email, property_address, scenario_auto, scenario_override')
        .eq('business_id', 'bay').in('stage_group', ['prospect', 'processing', 'closing']).not('contact_id', 'is', null)
        .order('id'))
    const ids = [...new Set(loans.map((l) => l.contact_id as string))]

    // deno-lint-ignore no-explicit-any
    const inIds = async (table: string, cols: string, extra: (q: any) => any = (q) => q) => {
      const out: Record<string, unknown>[] = []
      for (let i = 0; i < ids.length; i += 300) {
        out.push(...(await fetchAll(() => extra(db.from(table).select(cols).in(table === 'contacts' ? 'id' : 'contact_id', ids.slice(i, i + 300))).order('id'))))
      }
      return out
    }
    const contacts = await inIds('contacts', 'id, name, email')
    const tracking = await inIds('borrower_doc_tracking', 'id, contact_id', (q) => q.is('removed_at', null))
    const contactOf = new Map(tracking.map((t) => [t.id as number, t.contact_id as string]))
    const docs: { contact_id: string; doc_type: string }[] = []
    const tids = [...contactOf.keys()]
    for (let i = 0; i < tids.length; i += 300) {
      const rows = await fetchAll(() =>
        db.from('borrower_docs').select('tracking_id, doc_type')
          .in('tracking_id', tids.slice(i, i + 300)).eq('status', 'needed').is('removed_at', null).order('id'))
      for (const r of rows) docs.push({ contact_id: contactOf.get(r.tracking_id as number) as string, doc_type: r.doc_type as string })
    }
    const existing = await inIds('bot_drafts', 'contact_id, status, meta', (q) => q.eq('bot', BOT))

    const { rows, skipped } = buildClientUpdates({ loans, contacts, docs, existing, week })
    if (rows.length) {
      const { error } = await db.from('bot_drafts').insert(rows)
      if (error) throw new Error(`bot_drafts write: ${error.message}`)
    }
    const msg = `week ${week}: ${rows.length} drafts, ${skipped.nothing_owed} owe nothing, ${skipped.already_drafted} already drafted`
    await logSync(db, 'client-updates', 'ok', rows.length, msg)
    return Response.json({ ok: true, week, drafts: rows.length, skipped })
  } catch (err) {
    await logSync(db, 'client-updates', 'error', 0, String(err?.message || err))
    return Response.json({ ok: false, error: String(err?.message || err) }, { status: 500 })
  }
})
