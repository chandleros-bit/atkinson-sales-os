// Scheduled FollowUpBoss TASK sync. Separate from fub-sync and
// fub-activity-sync so it runs on its own cadence and logs its own sync_log
// line ('fub-tasks'). Read-only against FUB: only GETs, never writes back.
// See docs/phase-tasks-setup.md.

import { serviceClient, logSync, fetchAll, linkFubOrphans } from '../_shared/db.ts'
import { denyUnlessCron } from '../_shared/cron-auth.ts'
import { fetchOpenTasks, fetchTasksUpdatedSince, mapTask, reconcileCompleted } from '../_shared/fub-tasks.ts'
import { myFubUserId, partitionByOwner, isMine } from '../_shared/fub-owner.ts'
import { serveMonitored } from '../_shared/monitor.ts'

// Re-scan window applied to the incremental cursor — see the `since` comment.
const OVERLAP_MS = 10 * 60_000
// Upsert in batches so one oversized request can't fail a whole first run.
const BATCH = 500

serveMonitored('fub-task-sync', async (req) => {
  const denied = await denyUnlessCron(req)
  if (denied) return denied
  const db = serviceClient()
  let upserted = 0

  try {
    // FUB person id -> our contacts.id, and FUB deal id -> our deals.id, so
    // tasks resolve their contact and (optionally) their deal.
    // Fail loud on a map query error: an empty map silently upserts every task
    // with contact_id null, which looks like a healthy run but quietly wrecks
    // the screen's contact column.
    // Paginate: a bare .select() truncates at PostgREST's 1000-row cap without
    // erroring, and a short contact map silently upserts tasks with contact_id
    // null — exactly the "healthy-looking run that wrecks the column" this
    // comment warns about. fetchAll also throws on error, keeping the fail-loud.
    let contactMapRows
    try {
      contactMapRows = await fetchAll(() =>
        db.from('contacts').select('id, external_id').eq('source_crm', 'fub'),
      )
    } catch (e) {
      throw new Error(`contact map: ${e?.message || e}`)
    }
    const contactIdByExternal = new Map(contactMapRows.map((r) => [r.external_id, r.id]))

    let dealMapRows
    try {
      dealMapRows = await fetchAll(() =>
        db.from('deals').select('id, external_id').eq('source_crm', 'fub'),
      )
    } catch (e) {
      throw new Error(`deal map: ${e?.message || e}`)
    }
    const dealIdByExternal = new Map(dealMapRows.map((r) => [r.external_id, r.id]))

    // Incremental since the last successful run. First run (no prior ok run)
    // pulls OPEN tasks only, so we never drag in the completed history.
    const { data: lastOk } = await db
      .from('sync_log')
      .select('ran_at')
      .eq('source', 'fub-tasks')
      .eq('status', 'ok')
      .order('ran_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    // sync_log.ran_at is stamped when the run FINISHES, so a task updated
    // mid-run — after its page was fetched, before the log row landed — would
    // never be seen again by a strict updatedAfter cursor. A completion lost
    // that way strands the task on the board forever. Re-scanning an overlap
    // window is free: the upsert is idempotent on (source_crm, external_id).
    const since = lastOk?.ran_at
      ? new Date(new Date(lastOk.ran_at).getTime() - OVERLAP_MS).toISOString()
      : null

    const records = since ? await fetchTasksUpdatedSince(since) : await fetchOpenTasks()
    // An id-less record would map to external_id "undefined" and two of them
    // would collide on unique (source_crm, external_id), silently overwriting
    // each other. Drop them and count them instead.
    const identified = records.filter((rec) => rec.id != null)
    const skippedNoId = records.length - identified.length
    // Only tasks assigned to Chandler (see _shared/fub-owner.ts). A task
    // reassigned to another agent since the last run is removed.
    const myId = myFubUserId((k) => Deno.env.get(k))
    const { mine, others } = partitionByOwner(identified, myId)
    let removedOthers = 0
    if (others.length) {
      const otherIds = others.map((rec) => String(rec.id))
      for (let i = 0; i < otherIds.length; i += BATCH) {
        const { error, count } = await db
          .from('tasks')
          .delete({ count: 'exact' })
          .eq('source_crm', 'fub')
          .in('external_id', otherIds.slice(i, i + BATCH))
        if (error) throw new Error(`remove other owners' tasks: ${error.message}`)
        removedOthers += count || 0
      }
    }
    let rows = mine.map((rec) => mapTask(rec, contactIdByExternal, dealIdByExternal))
    // Defensive: if FUB ignores the isCompleted filter on the first run, drop
    // completed rows here rather than importing history. Counted, because a
    // nonzero number here is exactly the signal that the filter was ignored.
    let droppedCompleted = 0
    if (!since) {
      const open = rows.filter((r) => !r.is_completed)
      droppedCompleted = rows.length - open.length
      rows = open
    }

    for (let i = 0; i < rows.length; i += BATCH) {
      const batch = rows.slice(i, i + BATCH)
      const { error } = await db.from('tasks').upsert(batch, { onConflict: 'source_crm,external_id' })
      if (error) throw new Error(`task upsert: ${error.message}`)
      upserted += batch.length
    }

    // Reconcile completions FUB didn't hand back through the incremental window:
    // fetch the full set of currently-open FUB task ids and mark any of our
    // still-open fub rows not in that set completed, so they drop from v_tasks.
    // fetchOpenTasks -> fubGet throws on any non-2xx response, so an HTTP-level
    // FUB failure aborts this run before any reconciliation write. But a 200 with
    // an unexpected /tasks shape (the shape is unverified — see fub-tasks.ts) would
    // yield an EMPTY open set; trusting that would mass-complete the board. So we
    // reconcile only when the open set is non-empty OR we hold no open rows anyway.
    // A genuinely-emptied book is already handled by the incremental flag path
    // (those rows are upserted completed above, so ourOpen won't include them);
    // this guard bites only the suspicious "FUB says zero, but we still hold open
    // rows" case. On the first run `records` already IS the open-task list, reuse it.
    const openRecords = since ? await fetchOpenTasks() : records
    const openExternalIds = new Set(
      openRecords.filter((rec) => rec.id != null && isMine(rec, myId)).map((rec) => String(rec.id)),
    )
    // Paginate: a bare .select() truncates at PostgREST's 1000-row cap, which
    // would hide our >1000th still-open row from reconciliation forever. fetchAll
    // throws on error, keeping the same fail-loud as the maps above.
    let ourOpen
    try {
      ourOpen = await fetchAll(() =>
        db.from('tasks').select('id, external_id').eq('source_crm', 'fub').eq('is_completed', false),
      )
    } catch (e) {
      throw new Error(`open rows: ${e?.message || e}`)
    }

    const trustOpenSet = openExternalIds.size > 0 || ourOpen.length === 0
    let reconciled = 0
    if (trustOpenSet) {
      const staleIds = reconcileCompleted(openExternalIds, ourOpen || [])
      if (staleIds.length > 0) {
        const { error: reconcileErr } = await db
          .from('tasks')
          .update({ is_completed: true, updated_at: new Date().toISOString() })
          .in('id', staleIds)
        if (reconcileErr) throw new Error(`reconcile completed: ${reconcileErr.message}`)
        reconciled = staleIds.length
      }
    }

    const linked = await linkFubOrphans(db)
    const summary = [
      since ? 'incremental' : 'first run (open only)',
      `fetched:${records.length} upserted:${upserted}`,
      !trustOpenSet ? 'reconcile skipped: empty open set' : reconciled ? `reconciled-completed:${reconciled}` : '',
      skippedNoId ? `skipped ${skippedNoId} with no id` : '',
      droppedCompleted ? `dropped ${droppedCompleted} already-completed` : '',
      linked,
      myId ? `other agents' tasks: skipped ${others.length}, removed ${removedOthers}` : 'owner filter off',
    ]
      .filter(Boolean)
      .join(' | ')
    await logSync(db, 'fub-tasks', 'ok', upserted, summary)
    return new Response(JSON.stringify({ ok: true, upserted, fetched: records.length }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  } catch (err) {
    await logSync(db, 'fub-tasks', 'error', upserted, String(err?.message || err))
    return new Response(JSON.stringify({ ok: false, error: String(err?.message || err) }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    })
  }
})
