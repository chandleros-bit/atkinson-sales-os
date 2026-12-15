# Duet routines and bot drafts through FUB Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sales OS publishes quiet Bayway deals to FollowUpBoss (`CA Quiet` tag, `CA Quiet Info` field) every weekday at 6:30 AM. Claude Duet reads them and writes follow-up drafts back as `[CA bot draft]` FUB notes. Sales OS turns those notes into `bot_drafts` rows that show in Today's **Handed to you**, and stores them as `bot_note` so they never reset the quiet clock. Duet's nightly past-client enrichment results (`CA Enrich Status`, `CA Enrich Checked`) show as one line in Today's Bot block.

**Architecture:**
- **One quiet rule, shared by browser and edge function.** The pure quiet functions move to `supabase/functions/_shared/quiet-core.ts`; `src/lib/quiet.js` re-exports them, the same way `pipeline.js` already imports `bay-stages.ts`.
- **A new edge function,** `quiet-publish`, computes the plan with pure helpers (`_shared/quiet-publish.ts`) and writes only the `CA` tag and field.
- **Bot-draft notes** are recognized in `mapActivity` (`_shared/bot-draft.ts` parser), so every path that mirrors FUB notes agrees. `fub-activity-sync` inserts the drafts, idempotent on a generated `fub_note_id` column.
- **Migrations:** 0091 (`bot_drafts.fub_note_id`, `v_enrich_progress`) and 0092 (the cron job).

**Spec:** `docs/superpowers/specs/2026-12-10-duet-bot-drafts-design.md` (visual notes and the routine text included). **Needs:**
- the pipeline plan (`quiet.js`, `DEFAULT_RULES.quiet_days_by_stage`, migration 0084);
- the Today plan (Handed to you, Bot block);
- the record page plan (bot chip, timeline).

**Decisions made while planning (in addition to the spec):**
- **FUB custom fields must be requested.** FUB only returns custom fields on `/people` when asked for `fields=allFields`. `fetchPeople` and `fetchPersonById` now ask, so `CA Enrich Status` / `CA Enrich Checked` (and the Database Opportunity Agent fields) land in `contacts.raw`.
- **Field API names:**
  - `quiet-publish` looks up `CA Quiet Info` by its label through `GET /customFields`, so its API name doesn't matter.
  - The enrichment view reads `customCAEnrichStatus` and `customCAEnrichChecked`, FUB's naming for those labels. Task 7 checks the real names after the fields are created, before 0091 is applied.
- **Bot notes are recognized where notes are mapped** (`mapActivity`): sync, crm-action mirrors and the contact card refresh all agree.
  - `external_id` stays `note-<id>`, so no path makes a second row.
  - Only `type` becomes `bot_note`.
  - Every place that reads human touches already filters `type = 'note'` (`v_lead_signals.last_outbound_at`, `contactNotes.js`, Priority Leads scoring), so nothing else changes there.
  - The record page's Notes tab drops bot notes; Conversation still shows them as a "Bot note" row.
- **Unknown `bot` keys** now show as "Bot" (`botLabel`), not the raw key.
- **Quiet-publish population:**
  - Bayway rows from `v_lead_signals`.
  - A contact whose Arive loan is in processing or closing takes that board stage (Processing, Clear to Close), so closing-stage limits apply.
  - Tags are read-then-PUT, like Move stage, because FUB's `PUT /people` replaces the whole tag list.

**Tech Stack:** Deno edge functions, FUB REST API, Postgres, React 18, Vitest.

---

## Files

- **Create:** `supabase/functions/_shared/quiet-core.ts`, `supabase/functions/_shared/quiet-core.test.js`. **Modify:** `src/lib/quiet.js`
- **Create:** `supabase/functions/_shared/quiet-publish.ts`, `supabase/functions/_shared/quiet-publish.test.js`
- **Create:**
  - `supabase/functions/quiet-publish/index.ts`
  - `supabase/migrations/0091_bot_drafts_fub_note.sql`, `supabase/migrations/0092_quiet_publish_cron.sql`
  - `src/lib/duetMigration.test.js`
- **Modify:** `supabase/functions/deploy.json`
- **Create:** `supabase/functions/_shared/bot-draft.ts`, `supabase/functions/_shared/bot-draft.test.js`
- **Modify:**
  - `supabase/functions/_shared/fub-activity.ts` (+ test)
  - `supabase/functions/_shared/fub.ts` (+ test)
  - `supabase/functions/fub-activity-sync/index.ts`
- **Modify:**
  - `src/lib/drafts.js` (+ test), `src/lib/timeline.js` (+ test)
- **Create:** `src/lib/enrichProgress.js` (+ test). **Modify:**
  - `src/lib/useTodayData.js`, `src/components/today/RightColumn.jsx`, `src/components/today/QueueRow.jsx`
  - `src/pages/Today.render.test.jsx`, `src/pages/SyncStatus.jsx`
- **Create:** `docs/duet-setup.md`

Commands: `npx vitest run <path>`, `npx vitest run`, `npx vite build`.

---

### Task 1: One quiet rule for the browser and the edge

**Files:** Create `supabase/functions/_shared/quiet-core.ts`, `supabase/functions/_shared/quiet-core.test.js`; Modify `src/lib/quiet.js`

- [ ] **Step 1: Write the failing test** (`supabase/functions/_shared/quiet-core.test.js`)

```js
// The quiet rule in one place: the edge function and the app run the same code.
import { describe, it, expect } from 'vitest'
import { quietLimitFor, lastTouchAt, quietFor, quietDeals, centralDaysBetween } from './quiet-core.ts'

const rules = { quiet_days: 7, quiet_days_by_stage: { 'Application Received': 5, 'Clear to Close': 2 }, use_crm_last_activity_fallback: false }
const NOW = Date.parse('2026-12-10T15:00:00Z') // 9 AM Central

describe('quiet-core', () => {
  it('counts Central calendar days, not UTC days', () => {
    // 05:30 UTC on Dec 9 is 11:30 PM Central on Dec 8: two Central days to
    // 9 AM Dec 10, though only one UTC day.
    expect(centralDaysBetween('2026-12-09T05:30:00Z', NOW)).toBe(2)
  })
  it('limits by stage, falls back, honors null', () => {
    expect(quietLimitFor('Application Received', rules)).toBe(5)
    expect(quietLimitFor('Open', rules)).toBe(7)
    expect(quietLimitFor('X', { ...rules, quiet_days_by_stage: { X: null } })).toBeNull()
  })
  it('takes the latest touch, the stage move counting', () => {
    expect(lastTouchAt({ last_outbound_at: '2026-12-01T15:00:00Z', stage_since: '2026-12-05T15:00:00Z' }, rules)).toBe('2026-12-05T15:00:00Z')
  })
  it('flags a deal past its limit and sorts the list', () => {
    const rows = [
      { id: 'a', business_id: 'bay', stage: 'Application Received', last_outbound_at: '2026-12-04T15:00:00Z' },
      { id: 'b', business_id: 'bay', stage: 'Clear to Close', last_outbound_at: '2026-12-01T15:00:00Z' },
    ]
    expect(quietFor(rows[0], rules, NOW)).toMatchObject({ daysSinceTouch: 6, limit: 5, over: 1 })
    expect(quietDeals(rows, rules, NOW).map((q) => q.contactId)).toEqual(['b', 'a'])
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run supabase/functions/_shared/quiet-core.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`supabase/functions/_shared/quiet-core.ts`)

```ts
// Quiet deals (spec 2026-12-10 pipeline quiet limits): days since the last
// human touch past the stage's limit. Pure, no imports, so the app
// (src/lib/quiet.js) and edge functions (quiet-publish) run the same rule.
// Days are Central calendar days, Chandler's day.

// Lost stages. src/lib/pipeline.js reads this list too (LOST_KEYWORDS).
export const LOST_WORDS = ['lost', 'dead', 'disengaged', 'withdrawn', 'denied', 'junk', 'unqualified', 'not qualified', 'non-compatible']
const isLost = (stage) => LOST_WORDS.some((k) => String(stage || '').toLowerCase().includes(k))
const ms = (iso) => (iso ? new Date(iso).getTime() : NaN)
const later = (a, b) => (!a ? b || null : !b ? a : ms(a) >= ms(b) ? a : b)
const centralKey = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(t))

export function centralDaysBetween(fromIso, now = Date.now()) {
  if (!fromIso || Number.isNaN(ms(fromIso))) return null
  return Math.round((Date.parse(`${centralKey(now)}T00:00:00Z`) - Date.parse(`${centralKey(fromIso)}T00:00:00Z`)) / 86_400_000)
}

export function quietLimitFor(stage, rules) {
  const by = rules?.quiet_days_by_stage || {}
  return Object.prototype.hasOwnProperty.call(by, stage) ? by[stage] : rules?.quiet_days ?? null
}

// Calls, notes, appointments and inbound calls (as humanTouchAt in
// priorityQueue.js), the CRM's last activity when that rule is on, a stage
// move, and email either way. Bot notes are type 'bot_note' and never reach
// last_outbound_at.
export function lastTouchAt(row, rules) {
  const logged = later(row.last_outbound_at || null, row.last_inbound_at || null)
  const human = rules?.use_crm_last_activity_fallback ? later(logged, row.crm_last_activity_at || null) : logged
  return later(later(human, row.stage_since || null), row.last_email_at || null)
}

export function quietFor(row, rules, now = Date.now()) {
  if (!row || isLost(row.stage)) return null
  const limit = quietLimitFor(row.stage, rules)
  if (limit == null) return null
  const days = centralDaysBetween(lastTouchAt(row, rules) || row.crm_created_at || null, now)
  if (days == null || days <= limit) return null
  return { daysSinceTouch: days, limit, over: days - limit, text: `Quiet ${days}d / limit ${limit}` }
}

export function quietDeals(rows, rules, now = Date.now()) {
  const out = []
  for (const r of rows || []) {
    const q = quietFor(r, rules, now)
    if (q) out.push({ contactId: r.id, biz: r.business_id, stage: r.stage, daysSinceTouch: q.daysSinceTouch, limit: q.limit, over: q.over })
  }
  return out.sort((a, b) => b.over - a.over)
}
```

Replace the top of `src/lib/quiet.js` (everything above `withSignals`) with:

```js
// Quiet deals: the rule lives in supabase/functions/_shared/quiet-core.ts so
// the quiet-publish edge function runs the same code (spec 2026-12-10 Duet).
export { quietLimitFor, lastTouchAt, quietFor, quietDeals } from '../../supabase/functions/_shared/quiet-core.ts'
```

Keep `withSignals` and its `TOUCH_KEYS` as they are.

Then make `src/lib/pipeline.js` read the same list, so the two can't drift. Add `import { LOST_WORDS } from '../../supabase/functions/_shared/quiet-core.ts'` and replace the whole `export const LOST_KEYWORDS = [ … ]` array with `export const LOST_KEYWORDS = LOST_WORDS`. Its importers don't change.

- [ ] **Step 4: Run both suites**

Run: `npx vitest run supabase/functions/_shared/quiet-core.test.js src/lib/quiet.test.js src/lib/cardHealth.test.js src/lib/pipeline.test.js`
Expected: PASS. The pipeline plan's `quiet.test.js` uses 09:00 local fixtures, so Central and local day counts agree whatever zone the tests run in.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/quiet-core.ts supabase/functions/_shared/quiet-core.test.js src/lib/quiet.js src/lib/pipeline.js
git commit -m "refactor(duet): one quiet rule for the app and edge functions"
```

---

### Task 2: The quiet-publish plan

**Files:** Create `supabase/functions/_shared/quiet-publish.ts`, `supabase/functions/_shared/quiet-publish.test.js`

- [ ] **Step 1: Write the failing tests**

```js
import { describe, it, expect } from 'vitest'
import { QUIET_TAG, INFO_LABEL, infoLine, fieldNameFor, publishPlan, withLoanStages, retagQuiet } from './quiet-publish.ts'

describe('quiet-publish helpers', () => {
  it('writes one plain info line', () => {
    expect(infoLine({ stage: 'Application Received', daysSinceTouch: 6, limit: 5 })).toBe('Application Received · 6d without a touch · limit 5')
  })
  it('finds the custom field by its label', () => {
    expect(fieldNameFor([{ label: 'CA Quiet Info', name: 'customCAQuietInfo' }], INFO_LABEL)).toBe('customCAQuietInfo')
    expect(() => fieldNameFor([], INFO_LABEL)).toThrow('Create the FUB custom field "CA Quiet Info" first')
  })
  it('tags quiet contacts, refreshes the line, and untags the rest; other tags untouched', () => {
    const contacts = [
      { id: 'a', external_id: '1', tags: ['Working Estimate'] },
      { id: 'b', external_id: '2', tags: ['CA Quiet', 'Hot'] },
      { id: 'c', external_id: '3', tags: ['ca quiet', 'Application Received'] },
      { id: 'd', external_id: '4', tags: ['Attempted'] },
    ]
    const quiet = [
      { contactId: 'a', stage: 'Contacted/Working', daysSinceTouch: 7, limit: 5 },
      { contactId: 'b', stage: 'Pre-Approved', daysSinceTouch: 10, limit: 8 },
    ]
    expect(publishPlan({ quiet, contacts, field: 'customCAQuietInfo' })).toEqual([
      { externalId: '1', quiet: true, body: { tags: ['Working Estimate', QUIET_TAG], customCAQuietInfo: 'Contacted/Working · 7d without a touch · limit 5' } },
      { externalId: '2', quiet: true, body: { tags: ['CA Quiet', 'Hot'], customCAQuietInfo: 'Pre-Approved · 10d without a touch · limit 8' } },
      { externalId: '3', quiet: false, body: { tags: ['Application Received'], customCAQuietInfo: '' } },
    ])
  })
  it('retags against the live list', () => {
    expect(retagQuiet(['Hot'], true)).toEqual(['Hot', QUIET_TAG])
    expect(retagQuiet(['Hot', 'CA QUIET'], false)).toEqual(['Hot'])
    expect(retagQuiet(null, false)).toEqual([])
  })
  it('gives contacts in Arive processing or closing their board stage', () => {
    const rows = withLoanStages([{ id: 'a', stage: 'Disclosed' }, { id: 'b', stage: 'Disclosed' }], [
      { contact_id: 'a', stage_group: 'closing' },
      { contact_id: 'b', stage_group: 'prospect' },
    ])
    expect(rows.map((r) => r.stage)).toEqual(['Clear to Close', 'Disclosed'])
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run supabase/functions/_shared/quiet-publish.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement** (`supabase/functions/_shared/quiet-publish.ts`)

```ts
// What quiet-publish writes to FUB (spec 2026-12-10 Duet, section 1). Pure.
// Only the CA Quiet tag and the CA Quiet Info field are ever touched; every
// other tag is sent back exactly as FUB had it (PUT /people replaces tags).
export const QUIET_TAG = 'CA Quiet'
export const INFO_LABEL = 'CA Quiet Info'

export const infoLine = (q) => `${q.stage} · ${q.daysSinceTouch}d without a touch · limit ${q.limit}`

export function fieldNameFor(customFields, label) {
  const f = (customFields || []).find((x) => String(x.label || '').trim().toLowerCase() === label.toLowerCase())
  if (!f?.name) throw new Error(`Create the FUB custom field "${label}" first`)
  return f.name
}

const isQuietTag = (t) => String(t).trim().toLowerCase() === QUIET_TAG.toLowerCase()

// A tag list with CA Quiet on or off; every other tag kept as it was.
export function retagQuiet(tags, on) {
  const list = Array.isArray(tags) ? tags : []
  if (on) return list.some(isQuietTag) ? list : [...list, QUIET_TAG]
  return list.filter((t) => !isQuietTag(t))
}

// quiet: quietDeals() for Bayway; contacts: { id, external_id, tags } for
// every Bayway contact. -> [{ externalId, body }] PUTs, quiet ones first.
export function publishPlan({ quiet, contacts, field }) {
  const byId = new Map(contacts.map((c) => [c.id, c]))
  const quietIds = new Set(quiet.map((q) => q.contactId))
  const out = []
  for (const q of quiet) {
    const c = byId.get(q.contactId)
    if (!c?.external_id) continue
    const tags = c.tags || []
    out.push({ externalId: c.external_id, quiet: true, body: { tags: retagQuiet(tags, true), [field]: infoLine(q) } })
  }
  for (const c of contacts) {
    if (quietIds.has(c.id) || !c.external_id || !(c.tags || []).some(isQuietTag)) continue
    out.push({ externalId: c.external_id, quiet: false, body: { tags: retagQuiet(c.tags, false), [field]: '' } })
  }
  return out
}

const LOAN_STAGE = { processing: 'Processing', closing: 'Clear to Close' }
export function withLoanStages(rows, loans) {
  const byContact = new Map()
  for (const l of loans || []) if (l.contact_id && LOAN_STAGE[l.stage_group]) byContact.set(l.contact_id, LOAN_STAGE[l.stage_group])
  return rows.map((r) => (byContact.has(r.id) ? { ...r, stage: byContact.get(r.id) } : r))
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run supabase/functions/_shared/quiet-publish.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/quiet-publish.ts supabase/functions/_shared/quiet-publish.test.js
git commit -m "feat(duet): quiet-publish plan (CA tag and field only)"
```

---

### Task 3: The `quiet-publish` function, migrations 0091 and 0092

**Files:**
- Create `supabase/functions/quiet-publish/index.ts`
- Create `supabase/migrations/0091_bot_drafts_fub_note.sql`, `supabase/migrations/0092_quiet_publish_cron.sql`, `src/lib/duetMigration.test.js`
- Modify `supabase/functions/deploy.json`, `src/pages/SyncStatus.jsx`

- [ ] **Step 1: Write the failing migration test** (`src/lib/duetMigration.test.js`)

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (f) => readFileSync(fileURLToPath(new URL(`../../supabase/migrations/${f}`, import.meta.url)), 'utf8')

describe('migrations 0091 and 0092', () => {
  it('makes FUB note ids unique on bot_drafts', () => {
    const sql = read('0091_bot_drafts_fub_note.sql')
    expect(sql).toMatch(/add column if not exists fub_note_id text generated always as \(meta->>'fub_note_id'\) stored/)
    expect(sql).toMatch(/create unique index if not exists bot_drafts_fub_note_id_key on public\.bot_drafts \(fub_note_id\)/)
  })
  it('adds the enrichment progress view', () => {
    const sql = read('0091_bot_drafts_fub_note.sql')
    expect(sql).toMatch(/create or replace view public\.v_enrich_progress\s+with \(security_invoker = on\)/)
    expect(sql).toMatch(/customCAEnrichChecked/)
  })
  it('schedules quiet-publish weekdays at 6:30 AM Central through invoke_edge', () => {
    const sql = read('0092_quiet_publish_cron.sql')
    expect(sql).toMatch(/'quiet-publish-weekdays'/)
    expect(sql).toMatch(/'30 12 \* \* 1-5'/)
    expect(sql).toMatch(/private\.invoke_edge/)
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/duetMigration.test.js`
Expected: FAIL.

- [ ] **Step 3: Write the migrations**

`supabase/migrations/0091_bot_drafts_fub_note.sql`:

```sql
-- Duet drafts through FUB (spec 2026-12-10 Duet). Drafts arrive as FUB notes;
-- fub-activity-sync inserts them with meta.fub_note_id. A generated column
-- lets the insert skip a note it already turned into a draft.
alter table public.bot_drafts
  add column if not exists fub_note_id text generated always as (meta->>'fub_note_id') stored;
create unique index if not exists bot_drafts_fub_note_id_key on public.bot_drafts (fub_note_id);

-- Today's Bot block: Duet's nightly past-client enrichment, from the FUB
-- custom fields CA Enrich Status / CA Enrich Checked (synced into
-- contacts.raw). Field API names checked in plan Task 7 before applying.
create or replace view public.v_enrich_progress
with (security_invoker = on) as
with pc as (
  select raw
  from public.contacts
  where business_id = 'bay' and source_crm = 'fub' and lower(coalesce(raw->>'source', '')) = 'past client'
),
last as (
  select max(nullif(raw->>'customCAEnrichChecked', '')) as d from pc
)
select
  (select count(*) from pc)::int as total,
  (select count(*) from pc where coalesce(raw->>'customCAEnrichChecked', '') <> '')::int as checked,
  (select d from last) as last_date,
  (select count(*) from pc, last where raw->>'customCAEnrichChecked' = last.d)::int as last_checked,
  (select count(*) from pc, last where raw->>'customCAEnrichChecked' = last.d and lower(raw->>'customCAEnrichStatus') = 'matched')::int as last_matched,
  (select count(*) from pc, last where raw->>'customCAEnrichChecked' = last.d and lower(raw->>'customCAEnrichStatus') = 'needs title rep')::int as last_title_rep;
```

`supabase/migrations/0092_quiet_publish_cron.sql`:

```sql
-- quiet-publish weekdays at 12:30 UTC: 6:30 AM Central in winter (CST),
-- 7:30 AM in summer (CDT). docs/duet-setup.md sets Duet's Routine 2 to 7:45 AM
-- in summer so it always reads fresh tags.
select cron.schedule(
  'quiet-publish-weekdays',
  '30 12 * * 1-5',
  format('select private.invoke_edge(%L, %s);', 'quiet-publish', 60000)
);
```

- [ ] **Step 4: Write the function** (`supabase/functions/quiet-publish/index.ts`)

```ts
// Publishes Bayway quiet deals to FollowUpBoss for Claude Duet (spec
// 2026-12-10 Duet, section 1): tag CA Quiet and field CA Quiet Info on quiet
// contacts, removed when they're no longer quiet. Touches nothing else.
// pg_cron weekdays 6:30 AM Central (migration 0092).
import { serviceClient, logSync, fetchAll } from '../_shared/db.ts'
import { denyUnlessCron } from '../_shared/cron-auth.ts'
import { fubGet, fubSend } from '../_shared/fub.ts'
import { serveMonitored } from '../_shared/monitor.ts'
import { quietDeals } from '../_shared/quiet-core.ts'
import { INFO_LABEL, fieldNameFor, publishPlan, withLoanStages, retagQuiet } from '../_shared/quiet-publish.ts'

// The same defaults as DEFAULT_RULES in src/lib/priorityQueue.js, for a
// settings row missing a key (migration 0084 seeds quiet_days_by_stage).
const FALLBACK = { quiet_days: 7, quiet_days_by_stage: {}, use_crm_last_activity_fallback: false }

serveMonitored('quiet-publish', async (req) => {
  const db = serviceClient()
  const denied = await denyUnlessCron(req, { db, allowOwner: true })
  if (denied) return denied
  try {
    const { data: setting } = await db.from('settings').select('value').eq('key', 'priority_rules').maybeSingle()
    const rules = { ...FALLBACK, ...(setting?.value || {}) }
    const signals = await fetchAll(() =>
      db.from('v_lead_signals')
        .select('id, business_id, stage, stage_since, crm_created_at, last_outbound_at, last_inbound_at, crm_last_activity_at')
        .eq('business_id', 'bay'),
    )
    const loans = await fetchAll(() => db.from('loans').select('contact_id, stage_group').in('stage_group', ['processing', 'closing']))
    const quiet = quietDeals(withLoanStages(signals, loans), rules, Date.now())

    const contacts = (await fetchAll(() =>
      db.from('contacts').select('id, external_id, tags:raw->tags').eq('business_id', 'bay').eq('source_crm', 'fub'),
    )).map((c) => ({ ...c, tags: Array.isArray(c.tags) ? c.tags : [] }))

    const fields = await fubGet('/customFields', { limit: 100 })
    const field = fieldNameFor(fields.customfields || fields.customFields || [], INFO_LABEL)

    // The synced tags decide who to write; FUB's live tags decide what to
    // send, since PUT /people replaces the whole list and the copy can lag.
    let written = 0
    for (const op of publishPlan({ quiet, contacts, field })) {
      const person = await fubGet(`/people/${op.externalId}`)
      await fubSend('PUT', `/people/${op.externalId}`, { tags: retagQuiet(person.tags, op.quiet), [field]: op.body[field] })
      written++
    }
    await logSync(db, 'quiet-publish', 'ok', written, `${quiet.length} quiet, ${written} written`)
    return Response.json({ ok: true, quiet: quiet.length, written })
  } catch (e) {
    await logSync(db, 'quiet-publish', 'error', 0, String((e as Error).message || e))
    return Response.json({ ok: false, error: String((e as Error).message || e) }, { status: 500 })
  }
})
```

In `supabase/functions/deploy.json` add:

```json
    "quiet-publish": { "verifyJwt": false, "caller": "pg_cron (x-cron-secret) or the owner's Run now; denyUnlessCron with allowOwner" },
```

In `src/pages/SyncStatus.jsx` `SOURCE_LABELS` add: `'quiet-publish': { label: 'Quiet deals to FUB (for Duet)', biz: 'bay' },`.

- [ ] **Step 5: Run the checks**

Run: `npx vitest run src/lib/duetMigration.test.js supabase/functions/deploy.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase/functions/quiet-publish supabase/functions/deploy.json supabase/migrations/0091_bot_drafts_fub_note.sql supabase/migrations/0092_quiet_publish_cron.sql src/lib/duetMigration.test.js src/pages/SyncStatus.jsx
git commit -m "feat(duet): quiet-publish to FUB, bot_drafts note id, enrichment view"
```

---

### Task 4: Bot-draft notes become drafts (and never human touches)

**Files:**
- Create `supabase/functions/_shared/bot-draft.ts`, `supabase/functions/_shared/bot-draft.test.js`
- Modify `supabase/functions/_shared/fub-activity.ts`, `fub-activity.test.js`, `supabase/functions/_shared/fub.ts`
- Modify `supabase/functions/fub-activity-sync/index.ts`

- [ ] **Step 1: Write the failing tests**

`supabase/functions/_shared/bot-draft.test.js`:

```js
import { describe, it, expect } from 'vitest'
import { BOT_MARKER, isBotDraftBody, parseBotDraft, draftRow } from './bot-draft.ts'

const body = `[CA bot draft]\nbot: quiet_followup\ntype: email\nsubject: Checking in on your file\n---\nHi Marcus,\n\nQuick check on the W-2s.\n\nChandler`

describe('bot-draft notes', () => {
  it('spots the marker on the first line', () => {
    expect(BOT_MARKER).toBe('[CA bot draft]')
    expect(isBotDraftBody(body)).toBe(true)
    expect(isBotDraftBody('  [CA bot draft]\nbot: x')).toBe(true)
    expect(isBotDraftBody('Called, left VM')).toBe(false)
  })
  it('parses a valid draft', () => {
    expect(parseBotDraft(body)).toEqual({ bot: 'quiet_followup', type: 'email', subject: 'Checking in on your file', body: 'Hi Marcus,\n\nQuick check on the W-2s.\n\nChandler' })
  })
  it('refuses a missing marker, a missing ---, or an empty body', () => {
    expect(parseBotDraft('bot: x\n---\nhi').error).toBe('no marker')
    expect(parseBotDraft('[CA bot draft]\nbot: x\nsubject: y\nhi').error).toBe('no ---')
    expect(parseBotDraft('[CA bot draft]\nbot: x\n---\n   ').error).toBe('empty body')
  })
  it('builds the bot_drafts row', () => {
    const row = draftRow(parseBotDraft(body), { noteId: 777, contact: { id: 'c1', name: 'Marcus Ramirez', email: 'm@x.com' } })
    expect(row).toEqual({
      business_id: 'bay', bot: 'quiet_followup', draft_type: 'email', contact_id: 'c1', to_name: 'Marcus Ramirez', to_email: 'm@x.com',
      subject: 'Checking in on your file', body: 'Hi Marcus,\n\nQuick check on the W-2s.\n\nChandler',
      original_subject: 'Checking in on your file', original_body: 'Hi Marcus,\n\nQuick check on the W-2s.\n\nChandler',
      status: 'waiting', meta: { fub_note_id: '777', source: 'duet' },
    })
    expect(draftRow({ ...parseBotDraft(body), type: 'carrier pigeon' }, { noteId: 1, contact: { id: 'c1' } }).draft_type).toBe('other')
  })
})
```

Append to `supabase/functions/_shared/fub-activity.test.js`:

```js
it('stores a bot-draft note as bot_note, keeping the note- id', () => {
  const row = mapActivity({ id: 777, personId: 42, body: '[CA bot draft]\nbot: quiet_followup\n---\nHi' }, 'note', new Map([['42', 'c1']]))
  expect(row).toMatchObject({ type: 'bot_note', external_id: 'note-777', contact_id: 'c1' })
  expect(mapActivity({ id: 778, personId: 42, body: 'Called' }, 'note', new Map()).type).toBe('note')
})
```

Append to the FUB people tests (in `supabase/functions/_shared/fub` tests, or a new `fub-fields.test.js`):

```js
import { PEOPLE_FIELDS } from './fub.ts'
it('asks FUB for custom fields on people', () => {
  expect(PEOPLE_FIELDS).toBe('allFields')
})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run supabase/functions/_shared/bot-draft.test.js supabase/functions/_shared/fub-activity.test.js supabase/functions/_shared/fub-fields.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement**

`supabase/functions/_shared/bot-draft.ts`:

```ts
// Claude Duet writes drafts as FUB notes (spec 2026-12-10 Duet, section 2):
//   [CA bot draft]
//   bot: quiet_followup
//   type: email
//   subject: {subject}
//   ---
//   {body}
// Pure: recognize, parse, and build the bot_drafts row.
export const BOT_MARKER = '[CA bot draft]'
const TYPES = new Set(['email', 'gbp_post', 'blog', 'newsletter', 'text', 'other'])

export const isBotDraftBody = (body) => String(body || '').trimStart().startsWith(BOT_MARKER)

export function parseBotDraft(text) {
  const s = String(text || '').replace(/\r\n/g, '\n').trimStart()
  if (!s.startsWith(BOT_MARKER)) return { error: 'no marker' }
  const cut = s.indexOf('\n---\n')
  if (cut === -1) return { error: 'no ---' }
  const head = s.slice(BOT_MARKER.length, cut)
  const body = s.slice(cut + 5).trim()
  if (!body) return { error: 'empty body' }
  const field = (k) => head.match(new RegExp(`^\\s*${k}:\\s*(.*)$`, 'mi'))?.[1]?.trim() || null
  return { bot: field('bot') || 'bot', type: field('type') || 'email', subject: field('subject'), body }
}

export function draftRow(d, { noteId, contact }) {
  return {
    business_id: 'bay',
    bot: d.bot,
    draft_type: TYPES.has(d.type) ? d.type : 'other',
    contact_id: contact.id,
    to_name: contact.name || null,
    to_email: contact.email || null,
    subject: d.subject,
    body: d.body,
    original_subject: d.subject,
    original_body: d.body,
    status: 'waiting',
    meta: { fub_note_id: String(noteId), source: 'duet' },
  }
}
```

`supabase/functions/_shared/fub-activity.ts`:
- `import { isBotDraftBody } from './bot-draft.ts'`
- In `mapActivity`, change `type,` to:

```ts
    // A Duet draft note is not a human touch (spec 2026-12-10 Duet): same
    // note-<id> key on every path, type bot_note.
    type: type === 'note' && isBotDraftBody(rec.body) ? 'bot_note' : type,
```

`supabase/functions/_shared/fub.ts`:
- Add `export const PEOPLE_FIELDS = 'allFields'` with a comment: "FUB leaves custom fields off /people unless asked (CA Enrich Status and friends)."
- In `fetchPeople`, add `fields: PEOPLE_FIELDS` to both param objects.
- Change `fetchPersonById` to `fubGet(`/people/${id}`, { fields: PEOPLE_FIELDS })`.

`supabase/functions/fub-activity-sync/index.ts`:
- Import `parseBotDraft` and `draftRow` from `../_shared/bot-draft.ts`.
- After the activities upsert succeeds, add:

```ts
    // Duet's draft notes -> bot_drafts (spec 2026-12-10 Duet, section 3).
    // Idempotent on fub_note_id (migration 0091).
    const botNotes = rows.filter((r) => r.type === 'bot_note' && r.contact_id)
    if (botNotes.length) {
      const ids = [...new Set(botNotes.map((r) => r.contact_id))]
      const { data: people } = await db.from('contacts').select('id, name, email').in('id', ids)
      const byId = new Map((people || []).map((p) => [p.id, p]))
      const drafts = []
      for (const n of botNotes) {
        const parsed = parseBotDraft(n.raw?.body)
        if (parsed.error) {
          skipped.push(`bot draft note ${n.raw?.id}: ${parsed.error}`)
          continue
        }
        drafts.push(draftRow(parsed, { noteId: n.raw?.id, contact: byId.get(n.contact_id) || { id: n.contact_id } }))
      }
      if (drafts.length) {
        const { error } = await db.from('bot_drafts').upsert(drafts, { onConflict: 'fub_note_id', ignoreDuplicates: true })
        if (error) skipped.push(`bot drafts (${error.message.slice(0, 100)})`)
        else counts.push(`bot_drafts:${drafts.length}`)
      }
    }
```

`skipped` lines show on Sync Status as part of the run message; a bad note is a warning there, not a failed run.

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run supabase/functions/_shared`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/functions/_shared/bot-draft.ts supabase/functions/_shared/bot-draft.test.js supabase/functions/_shared/fub-activity.ts supabase/functions/_shared/fub-activity.test.js supabase/functions/_shared/fub.ts supabase/functions/_shared/fub-fields.test.js supabase/functions/fub-activity-sync/index.ts
git commit -m "feat(duet): Duet draft notes become bot drafts, stored as bot_note"
```

---

### Task 5: Labels, Notes tab, and the bot chip on Today

**Files:**
- Modify `src/lib/drafts.js`, `src/lib/drafts.test.js`
- Modify `src/lib/timeline.js`, `src/lib/timeline.test.js`
- Modify `src/components/today/QueueRow.jsx`, `src/pages/Today.render.test.jsx`

- [ ] **Step 1: Write the failing tests**

`src/lib/drafts.test.js`, append:

```js
it('labels the quiet follow-up bot, and unknown bots as Bot', () => {
  expect(botLabel('quiet_followup')).toBe('Quiet follow-up')
  expect(botLabel('mystery')).toBe('Bot')
})
```

`src/lib/timeline.test.js`, append:

```js
it('keeps bot notes out of the Notes tab but in Conversation', () => {
  const items = timelineItems({ activities: [{ id: 'b1', type: 'bot_note', occurred_at: '2026-12-10T12:00:00Z', notes: '[CA bot draft]…' }] })
  expect(visibleItems(items, 'notes', true).items).toEqual([])
  expect(visibleItems(items, 'conversation', false).items.map((i) => i.label)).toEqual(['Bot note'])
})
```

`src/pages/Today.render.test.jsx`, append:

```js
  it('a synced draft shows in Handed to you with the bot chip and Review', async () => {
    await render()
    const row = host.querySelector('[data-group="handed"] [data-row="draft:d1"]')
    expect(row.querySelector('[data-bot-chip]').textContent).toBe('Bot')
    expect(row.querySelector('a[href="/bayway/drafts?draft=d1"]').textContent).toBe('Review')
  })
```

(In that file's `make()`, the draft is the top row of the batch, which renders as the night card. Rule 6 of the restyle says hand-offs are normal rows, so the test also covers that.)

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/lib/drafts.test.js src/lib/timeline.test.js src/pages/Today.render.test.jsx`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**

`src/lib/drafts.js`:
- Add `quiet_followup: 'Quiet follow-up',` to `BOT_LABEL`.
- Change `botLabel` to `export const botLabel = (bot) => BOT_LABEL[bot] || 'Bot'`.

Check `drafts.test.js` for a test expecting the raw key back for an unknown bot; change it to `'Bot'`.

`src/lib/timeline.js`: in `visibleItems`, change the Notes tab line to `if (tab === 'notes') return { items: items.filter((i) => i.type === 'note'), syncCount }`.

`src/components/today/QueueRow.jsx`:
- Hand-offs never take the night card. In `QueueRow`, change `if (next) {` to `if (next && item.kind !== 'handoff') {`.
- In the normal row, after `{name}`, add:

```jsx
          {item.kind === 'handoff' && (
            <span data-bot-chip className="rounded-full bg-[color:var(--chrome-soft)] px-2 text-caption font-semibold text-[color:var(--chrome)]">
              Bot
            </span>
          )}
```

`src/pages/Today.jsx`: the night card goes to the first batch row that isn't a hand-off. Change `const top = r.batch[0]` to `const top = r.batch.find((i) => i.kind !== 'handoff') || r.batch[0]`. Plan 4's test "styles the top row as next up" expected `draft:d1`. Update it to `contact:a` on first render, and after the draft is gone, still `contact:a`.

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run src/lib/drafts.test.js src/lib/timeline.test.js src/pages/Today.render.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/drafts.js src/lib/drafts.test.js src/lib/timeline.js src/lib/timeline.test.js src/components/today/QueueRow.jsx src/pages/Today.jsx src/pages/Today.render.test.jsx
git commit -m "feat(duet): bot labels, bot notes off the Notes tab, hand-offs as plain rows with the bot chip"
```

---

### Task 6: The enrichment line in Today's Bot block

**Files:**
- Create `src/lib/enrichProgress.js`, `src/lib/enrichProgress.test.js`
- Modify `src/lib/useTodayData.js`, `src/components/today/RightColumn.jsx`, `src/pages/Today.render.test.jsx`

- [ ] **Step 1: Write the failing tests** (`src/lib/enrichProgress.test.js`)

```js
import { describe, it, expect } from 'vitest'
import { enrichLine, enrichPct } from './enrichProgress'

const NOW = new Date('2026-12-11T14:00:00Z').getTime() // Fri 8 AM Central
const row = { total: 520, checked: 75, last_date: '2026-12-10', last_checked: 25, last_matched: 19, last_title_rep: 6 }

describe('enrichProgress', () => {
  it('says what last night found', () => {
    expect(enrichLine(row, NOW)).toBe('Last night: 25 checked, 19 matched, 6 need the title rep')
  })
  it('names the day when it was not last night', () => {
    expect(enrichLine({ ...row, last_date: '2026-12-07' }, NOW)).toBe('Dec 7: 25 checked, 19 matched, 6 need the title rep')
  })
  it('is null before the first run', () => {
    expect(enrichLine({ ...row, last_date: null, checked: 0 }, NOW)).toBeNull()
    expect(enrichLine(null, NOW)).toBeNull()
  })
  it('gives overall progress', () => {
    expect(enrichPct(row)).toBe(14)
    expect(enrichPct({ total: 0, checked: 0 })).toBe(0)
  })
})
```

Append to `src/pages/Today.render.test.jsx`:

```js
  it('shows last night\'s enrichment in the Bot block', async () => {
    DATA = make({ enrich: { line: 'Last night: 25 checked, 19 matched, 6 need the title rep', pct: 14 } })
    await render()
    expect(host.querySelector('[data-bot-block]').textContent).toContain('Last night: 25 checked, 19 matched, 6 need the title rep')
    expect(host.querySelector('[data-enrich-bar]')).not.toBeNull()
  })
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/lib/enrichProgress.test.js src/pages/Today.render.test.jsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/lib/enrichProgress.js`:

```js
// Today's Bot block: Duet's past-client enrichment (v_enrich_progress,
// migration 0091). Pure, plus one loader.
import { supabase, isDemoMode } from './supabase'

const centralKey = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(t))

export function enrichLine(row, now = Date.now()) {
  if (!row?.last_date) return null
  const yesterday = centralKey(now - 86_400_000)
  const when = row.last_date >= yesterday ? 'Last night' : new Date(`${row.last_date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${when}: ${row.last_checked} checked, ${row.last_matched} matched, ${row.last_title_rep} need the title rep`
}

export const enrichPct = (row) => (row?.total ? Math.round((row.checked / row.total) * 100) : 0)

export async function loadEnrichProgress() {
  if (isDemoMode) return null
  const { data, error } = await supabase.from('v_enrich_progress').select('*').maybeSingle()
  return error ? null : data
}
```

`src/lib/useTodayData.js`:
- Import `loadEnrichProgress`, `enrichLine` and `enrichPct`.
- In `loadExtra`, add `loadEnrichProgress()` to the `Promise.all` and keep its result as `enrich`.
- Return `enrich: extra.enrich ? { line: enrichLine(extra.enrich), pct: enrichPct(extra.enrich) } : null`.

`src/components/today/RightColumn.jsx`:
- Add an `enrich` prop and pass `enrich={data.enrich}` from `Today.jsx`.
- In the Bot block, under the drafts link:

```jsx
        {enrich?.line && (
          <>
            <div className="mt-2 text-body text-muted">{enrich.line}</div>
            <div data-enrich-bar className="mt-1 h-1.5 rounded-full bg-[color:var(--line)]">
              <div className="h-1.5 rounded-full bg-[color:var(--heading)]" style={{ width: `${enrich.pct}%` }} />
            </div>
          </>
        )}
```

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run src/lib/enrichProgress.test.js src/pages/Today.render.test.jsx src/designSystem.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/enrichProgress.js src/lib/enrichProgress.test.js src/lib/useTodayData.js src/components/today/RightColumn.jsx src/pages/Today.jsx src/pages/Today.render.test.jsx
git commit -m "feat(duet): enrichment line in Today's Bot block"
```

---

### Task 7: Duet setup guide and the turn-on checks

**Files:** Create `docs/duet-setup.md`

- [ ] **Step 1: Write the guide** (`docs/duet-setup.md`)

````markdown
# Claude Duet setup (spec 2026-12-10 Duet)

Duet never sends anything and never touches the Sales OS database. It reads
and writes FollowUpBoss through the Composio connector on Chandler's Claude
account. Everything it writes is labeled CA.

## Before turning anything on

1. **Composio in Duet.** In Duet, ask it to read one FUB contact's notes and custom fields through Composio. Anthropic's Duet help doesn't mention custom connectors, so this is a test. If Duet can't see Composio, stop: the plan needs another path.
2. **FUB custom fields.** In FUB (Admin > Custom Fields) create, as text fields:
   - `CA Quiet Info`
   - `CA Enrich Status`
   - `CA Enrich Checked`
   - the Database Opportunity Agent fields
3. **Check their API names** with the FUB API (`GET /v1/customFields`).
   - `quiet-publish` finds `CA Quiet Info` by label, so its name doesn't matter.
   - `v_enrich_progress` (migration 0091) reads `customCAEnrichStatus` and `customCAEnrichChecked`. If FUB named them differently, change those two names in 0091 before applying it.
4. **Apply 0091 and 0092. Deploy** `quiet-publish`, `fub-activity-sync` and `fub-sync`. `fub-sync` now asks FUB for all fields, so custom fields reach Sales OS.
5. **Run quiet-publish once** from the SQL editor: `select private.invoke_edge('quiet-publish', 60000);`. Check:
   - a few quiet contacts now carry `CA Quiet` and a `CA Quiet Info` line in FUB;
   - Sync Status shows "Quiet deals to FUB".
6. **Run Routine 2 once by hand** (below) and follow one draft end to end:
   1. The note appears in FUB.
   2. Within 15 minutes there's a row in Drafts, and it shows in Today under Handed to you.
   3. Review, then approve, opens Outlook.
   4. A FUB note is logged on approve.
   5. The contact's quiet days did not reset (the bot note is `bot_note`).
7. **Then schedule both routines** in Duet.

## Timing

`quiet-publish` runs at 12:30 UTC on weekdays: 6:30 AM Central in winter, 7:30 AM in summer. Set Routine 2 to 7:30 AM in winter and 7:45 AM from March to November, so it always reads fresh tags.

## Routine 1: past-client enrichment, nightly 10:00 PM

> Each night, take the next 25 contacts in Follow Up Boss whose source is Past Client and whose "CA Enrich Checked" field is empty, oldest first. For each, look up the person in TitlePro247 (use the browser; I'm already signed in). Write what you find into the Follow Up Boss fields listed in my Database Opportunity Agent instructions, set "CA Enrich Status" to matched, needs title rep, or not found, and set "CA Enrich Checked" to today's date. Don't change any other field, tag or stage, and don't contact anyone. When the batch is done, post one line here: how many you checked, matched, and need the title rep.

Sign in to TitlePro247 in Duet's browser yourself; Duet doesn't hold the password.

## Routine 2: quiet-deal follow-up drafts, weekdays 7:30 AM

> Each weekday morning, find Follow Up Boss contacts tagged "CA Quiet", sorted by the days over limit in their "CA Quiet Info" field, most first. Skip anyone who already has a note titled "CA bot draft" from the last 7 days. For up to 5 people, read their last few notes and emails and their stage, then write a short, plain follow-up email in my voice: no exclamation points, no em dashes, no salesy phrasing, and one clear next step. Save it as a Follow Up Boss note on that contact with the subject "CA bot draft" and this exact body format:
>
> ```
> [CA bot draft]
> bot: quiet_followup
> type: email
> subject: {subject}
> ---
> {body}
> ```
>
> Never send an email, and don't change stages, tags or fields.
````

- [ ] **Step 2: Commit**

```bash
git add docs/duet-setup.md
git commit -m "docs(duet): setup guide, checks and routine text"
```

---

### Task 8: Full check

- [ ] **Step 1:** `npx vitest run` → all PASS.
- [ ] **Step 2:** `npx vite build` → `✓ built`.
- [ ] **Step 3:** Follow `docs/duet-setup.md` steps 1 to 7, in order. Don't schedule the routines until the end-to-end check in step 6 passes.
