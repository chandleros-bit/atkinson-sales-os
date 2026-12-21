// Weekly partner updates (Updog specs 03-workflows.md §6, M6). Thursdays
// (0101): one email draft per referral partner who shares an open Bayway loan,
// into bot_drafts as bot 'weekly_partner'. Each client is first name and last
// initial, stage in plain words and the closing day; never amounts or rates.
// The LO approves each in Drafts, which opens Outlook and notes the partner in
// FUB. Nothing is sent from here. Safe to run twice in a week. Off when
// settings.updog_m6_partner_updates = false. Only pg_cron (x-cron-secret)
// gets in. Logs 'partner-updates'.

import { serviceClient, logSync, fetchAll } from '../_shared/db.ts'
import { denyUnlessCron } from '../_shared/cron-auth.ts'
import { serveMonitored } from '../_shared/monitor.ts'
import { centralDate } from '../_shared/client-update.ts'
import { BOT, buildPartnerUpdates } from '../_shared/partner-update.ts'

serveMonitored('partner-updates', async (req) => {
  const denied = await denyUnlessCron(req)
  if (denied) return denied
  const db = serviceClient()
  try {
    const { data: flag } = await db.from('settings').select('value').eq('key', 'updog_m6_partner_updates').maybeSingle()
    if (flag?.value === false) {
      await logSync(db, 'partner-updates', 'ok', 0, 'off (updog_m6_partner_updates = false)')
      return Response.json({ ok: true, off: true })
    }
    const week = centralDate(new Date())

    const loans = await fetchAll(() =>
      db.from('loans')
        .select('id, business_id, stage, stage_group, borrower_first, borrower_name, firm_closing_on, scenario_auto, scenario_override, buyer_agent_name, buyer_agent_email, buyer_agent_phone, seller_agent_name, seller_agent_email, seller_agent_phone')
        .eq('business_id', 'bay').in('stage_group', ['prospect', 'processing', 'closing'])
        .order('id'))
    const ids = loans.map((l) => l.id as string)
    const parties: Record<string, unknown>[] = []
    for (let i = 0; i < ids.length; i += 300) {
      parties.push(...(await fetchAll(() =>
        db.from('loan_parties').select('loan_id, role, partner_id, contact_id, name, email, phone')
          .in('loan_id', ids.slice(i, i + 300)).order('loan_id'))))
    }
    const partners = await fetchAll(() =>
      db.from('partner_profiles').select('id, contact_id, name, email, phone, hidden').order('id'))
    const existing = await fetchAll(() =>
      db.from('bot_drafts').select('status, meta').eq('bot', BOT).order('id'))

    // deno-lint-ignore no-explicit-any
    const { rows, skipped } = buildPartnerUpdates({ loans: loans as any, parties: parties as any, partners: partners as any, existing: existing as any, week })
    if (rows.length) {
      const { error } = await db.from('bot_drafts').insert(rows)
      if (error) throw new Error(`bot_drafts write: ${error.message}`)
    }
    const msg = `week ${week}: ${rows.length} drafts, ${skipped.no_email} agents with no email, ${skipped.already_drafted} already drafted`
    await logSync(db, 'partner-updates', 'ok', rows.length, msg)
    return Response.json({ ok: true, week, drafts: rows.length, skipped })
  } catch (err) {
    await logSync(db, 'partner-updates', 'error', 0, String(err?.message || err))
    return Response.json({ ok: false, error: String(err?.message || err) }, { status: 500 })
  }
})
