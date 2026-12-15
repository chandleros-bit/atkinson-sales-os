// FollowUpBoss webhook receiver.
// Register this function's URL in FollowUpBoss under Admin -> API -> Webhooks
// for the "peopleUpdated" / "peopleCreated" and "dealUpdated" / "dealCreated"
// events, with ?secret=... appended (see docs/phase2-fub-setup.md). It also
// handles "emailsCreated" / "emailsUpdated" if the FUB account owner registers
// them (see docs/phase-activity-fub-setup.md).
//
// VERIFY BEFORE RELYING ON THIS: FUB's webhook payloads are "thin" - they
// notify that a resource changed and identify it, rather than including the
// full record. This handler re-fetches the resource from the API before
// upserting so it works either way, but confirm the actual field names
// (e.g. "eventId", "uri", or "personId"/"dealId") against the payload FUB
// sends to your account on first delivery, and adjust the parsing below.

import { serviceClient, logSync, fetchAll } from '../_shared/db.ts'
import { myFubUserId, isMine } from '../_shared/fub-owner.ts'
import {
  fetchPersonById,
  fetchDealById,
  PEOPLE_FIELDS,
  mapContact,
  mapDeal,
} from '../_shared/fub.ts'
import { isEmailEvent, fetchEmailById, mapActivity, myEmailsFrom } from '../_shared/fub-activity.ts'
import { serveMonitored } from '../_shared/monitor.ts'

serveMonitored('fub-webhook', async (req) => {
  const url = new URL(req.url)
  const expected = Deno.env.get('FUB_WEBHOOK_SECRET')
  // Fail closed: with no secret configured, reject everything rather than
  // accept unauthenticated writes from anyone who finds the URL.
  if (!expected || url.searchParams.get('secret') !== expected) {
    return new Response('unauthorized', { status: 401 })
  }

  const db = serviceClient()

  try {
    const body = await req.json()
    const event = body.event || body.type || ''
    const resourceIds = body.resourceIds || (body.personId ? [body.personId] : body.dealId ? [body.dealId] : [])

    let upserted = 0

    if (isEmailEvent(event)) {
      // A reply in Today within a minute (spec 2026-12-10 Replies). Only the
      // FUB account owner can register this webhook; without it the
      // 15-minute pass in fub-activity-sync finds the same email.
      const contactMapRows = await fetchAll(() => db.from('contacts').select('id, external_id').eq('source_crm', 'fub'))
      const contactIdByExternal = new Map(contactMapRows.map((r) => [r.external_id, r.id]))
      const myEmails = myEmailsFrom((k) => Deno.env.get(k))
      const rows = []
      // Email events carry their ids in resourceIds only; the personId /
      // dealId fallback above is for people and deal events. A repeated id
      // would fail the upsert (see dedupeByExternalId).
      const emailIds = Array.isArray(body.resourceIds) ? body.resourceIds : []
      for (const id of new Set(emailIds.map(String))) {
        const json = await fetchEmailById(id)
        const rec = json?.email || json
        const row = mapActivity(rec, 'email', contactIdByExternal, { myEmails })
        if (row.contact_id) rows.push(row) // only his people (the map holds only his book)
      }
      if (rows.length) {
        const { error } = await db.from('activities').upsert(rows, { onConflict: 'source_crm,external_id' })
        if (error) throw new Error(`email upsert: ${error.message}`)
      }
      await logSync(db, 'fub-webhook', 'ok', rows.length, `event: ${event}`)
      return new Response(JSON.stringify({ ok: true, upserted: rows.length }), {
        headers: { 'content-type': 'application/json' },
      })
    }

    if (event.toLowerCase().includes('deal')) {
      for (const id of resourceIds) {
        const deal = await fetchDealById(id)
        const { data: stageMapRows } = await db
          .from('stages')
          .select('id, external_id')
          .eq('business_id', 'bay')
        const stageIdByExternal = new Map((stageMapRows || []).map((r) => [r.external_id, r.id]))
        // Paginate: past 1000 contacts a bare .select() truncates silently and
        // the webhook'd deal resolves a null contact_id — see fub-sync. The
        // stages map above stays bare: a pipeline has a handful of stages, so
        // that table is bounded-small and can never approach the cap.
        const contactMapRows = await fetchAll(() =>
          db.from('contacts').select('id, external_id').eq('source_crm', 'fub'),
        )
        const contactIdByExternal = new Map(contactMapRows.map((r) => [r.external_id, r.id]))

        const row = mapDeal(deal, contactIdByExternal, stageIdByExternal)
        const { error } = await db.from('deals').upsert(row, { onConflict: 'source_crm,external_id' })
        if (error) throw new Error(`deal upsert: ${error.message}`)
        upserted += 1
      }
    } else {
      const myId = myFubUserId((k) => Deno.env.get(k))
      for (const id of resourceIds) {
        const person = await fetchPersonById(id, { fields: PEOPLE_FIELDS })
        // Another agent's lead (or one reassigned away): keep it out.
        if (!isMine(person, myId)) {
          const { error } = await db.rpc('remove_fub_contacts', { ext_ids: [String(person.id ?? id)] })
          if (error) throw new Error(`remove other owner's contact: ${error.message}`)
          continue
        }
        const row = mapContact(person)
        const { error } = await db.from('contacts').upsert(row, { onConflict: 'source_crm,external_id' })
        if (error) throw new Error(`contact upsert: ${error.message}`)
        upserted += 1
      }
    }

    await logSync(db, 'fub-webhook', 'ok', upserted, `event: ${event || 'unknown'}`)
    return new Response(JSON.stringify({ ok: true, upserted }), {
      headers: { 'content-type': 'application/json' },
    })
  } catch (err) {
    await logSync(db, 'fub-webhook', 'error', 0, String(err?.message || err))
    // Still return 200 so FUB does not disable the webhook after retries;
    // the error is visible on the Sync Status screen instead.
    return new Response(JSON.stringify({ ok: false, error: String(err?.message || err) }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  }
})
