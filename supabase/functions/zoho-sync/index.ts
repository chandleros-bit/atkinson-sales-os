// Scheduled Zoho CRM (MPG) sync.
// Triggered every 15 minutes by pg_cron (see docs/phase5-zoho-setup.md).
// Read-only against Zoho: only GETs from Zoho, writes to our own Supabase tables.

import { serviceClient, logSync, fetchAll } from '../_shared/db.ts'
import { denyUnlessCron } from '../_shared/cron-auth.ts'
import {
  getAccessToken,
  fetchDealStages,
  fetchLeads,
  fetchContacts,
  fetchDeals,
  isExcludedLead,
  mapStage,
  mapContact,
  mapDeal,
} from '../_shared/zoho.ts'
import { serveMonitored } from '../_shared/monitor.ts'

serveMonitored('zoho-sync', async (req) => {
  const denied = await denyUnlessCron(req)
  if (denied) return denied
  const db = serviceClient()
  let upserted = 0

  try {
    const { accessToken, apiHost } = await getAccessToken({ db })

    // 1. Deal stages first, so deals can resolve stage_id on insert.
    const stages = await fetchDealStages(apiHost, accessToken)
    const stageRows = stages.map((s, i) => mapStage(s, i))
    if (stageRows.length) {
      const { error } = await db
        .from('stages')
        .upsert(stageRows, { onConflict: 'business_id,external_id' })
      if (error) throw new Error(`stage upsert: ${error.message}`)
      upserted += stageRows.length
    }

    const { data: stageMapRows } = await db
      .from('stages')
      .select('id, external_id, is_won, is_lost')
      .eq('business_id', 'mpg')
    const stageIndex = new Map(
      (stageMapRows || []).map((r) => [
        r.external_id,
        { id: r.id, status: r.is_won ? 'won' : r.is_lost ? 'lost' : 'open' },
      ]),
    )

    // 2. Incremental since the last successful zoho run.
    const { data: lastOk } = await db
      .from('sync_log')
      .select('ran_at')
      .eq('source', 'zoho')
      .eq('status', 'ok')
      .order('ran_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    const since = lastOk?.ran_at || null

    // 3. Leads + Contacts -> contacts.
    const [leads, contacts] = await Promise.all([
      fetchLeads(apiHost, accessToken, since),
      fetchContacts(apiHost, accessToken, since),
    ])
    // "Initial lead" leads stay out of the OS. One that moved back into that
    // status is removed (migration 0044's remove_zoho_contacts).
    const excludedIds = leads.filter(isExcludedLead).map((r) => String(r.id))
    if (excludedIds.length) {
      const { error } = await db.rpc('remove_zoho_contacts', { ext_ids: excludedIds })
      if (error) throw new Error(`initial lead removal: ${error.message}`)
    }
    const contactRows = [
      ...leads.filter((r) => !isExcludedLead(r)).map((r) => mapContact(r, 'Leads')),
      ...contacts.map((r) => mapContact(r, 'Contacts')),
    ]
    if (contactRows.length) {
      const { error } = await db
        .from('contacts')
        .upsert(contactRows, { onConflict: 'source_crm,external_id' })
      if (error) throw new Error(`contact upsert: ${error.message}`)
      upserted += contactRows.length
    }

    // Paginate past the 1000-row cap and fail loud on error — see fub-sync.
    // MPG's Zoho book is tiny today, but the map must not truncate if it grows.
    let contactMapRows
    try {
      contactMapRows = await fetchAll(() =>
        db.from('contacts').select('id, external_id').eq('source_crm', 'zoho'),
      )
    } catch (e) {
      throw new Error(`contact map: ${e?.message || e}`)
    }
    const contactIdByExternal = new Map(contactMapRows.map((r) => [r.external_id, r.id]))

    // 4. Deals, resolving contact_id and stage_id.
    const deals = await fetchDeals(apiHost, accessToken, since)
    const dealRows = deals.map((d) => mapDeal(d, contactIdByExternal, stageIndex))
    if (dealRows.length) {
      const { error } = await db
        .from('deals')
        .upsert(dealRows, { onConflict: 'source_crm,external_id' })
      if (error) throw new Error(`deal upsert: ${error.message}`)
      upserted += dealRows.length
    }

    await logSync(db, 'zoho', 'ok', upserted)
    return new Response(JSON.stringify({ ok: true, upserted }), {
      headers: { 'content-type': 'application/json' },
    })
  } catch (err) {
    await logSync(db, 'zoho', 'error', upserted, String(err?.message || err))
    return new Response(JSON.stringify({ ok: false, error: String(err?.message || err) }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    })
  }
})
