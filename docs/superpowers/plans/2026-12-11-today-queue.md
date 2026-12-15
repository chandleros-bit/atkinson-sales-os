# Today (one queue) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Note:** Bad number should flag the contact's number so the queue and dialer skip it (owner decision 2026-12-14, carried from the record page plan).

**Goal:** Replace Overview as the landing page with **Today**, one queue Chandler works down to zero.
- **Order:** fixed groups (Handed to you, Replied to you, Overdue, Due today), oldest first, in batches of 10. Urgent arrivals join the current batch.
- **Rows:** Done asks the outcome on calls, with the 5-try stop. Snooze offers four choices.
- **Saved lists:** they become filters over the queue.
- **Right column:** today's numbers, Going quiet, Bot, Next meeting.
- **Phone:** swipe gestures.
- **Overview:** its cards move to a Reports "Month" tab.

**Architecture:**
- **Pure logic, each with tests:**
  - `todayQueue.js`: items, groups, order, saved-list filters.
  - `todayBatch.js`: batches of 10, urgent arrivals, done.
  - `snooze.js`: the four choices, side writes to `dial_skips` / `work_items`.
  - `todayPace.js`: Behind / On pace.
  - `outcomes.js` + `dialList.js`: cadence timing and the 5-try stop.
- **One data hook,** `useTodayData.js`, assembles the same sources Workbench uses today: the dial list, themes, work groups, Up Next, waiting drafts, today's past-client picks, snoozes, quiet deals.
- **UI:** `src/pages/Today.jsx` plus `src/components/today/*`. The Workbench page stays for the assistant (her view is unchanged) and keeps its route.

**Spec:** `docs/superpowers/specs/2026-12-10-today-queue-design.md` (visual notes included). Style: `2026-12-11-relate-restyle-design.md`. **Needs:**
- the navigation plan (sidebar groups, `/` titled Today);
- the pipeline plan (`quiet.js`);
- the record page plan (`OutcomeSheet`, `outcomes.js`, side panel).

**Decisions made while planning (in addition to the spec):**
- **"Replied to you" holds two things:**
  - Up Next's `reached_out` rows: an inbound call newer than his last outbound, which is the same idea as a reply.
  - The Replies plan's email replies. Today takes a `replies` array; it stays empty until the Replies plan wires `useReplies()` into `useTodayData` (that plan's Task 6 does it).
- **Past-client picks** (today's pending `opportunity_picks`) sit in Due today. The Past clients saved list filters to them.
- **Going quiet** is a filter view only. Quiet deals with no task due don't crowd the main queue. In the Going quiet view each quiet deal is a row.
- **Today's numbers targets:**
  - New rule `daily_targets` in `priority_rules`, defaulting to Bayway 15 (the existing `daily_cap`) and MPG 40 (his outreach goal).
  - "Done" counts distinct leads touched today per business (the same `touchedToday` Workbench shows). MPG also adds today's walk-in visits.
  - Pace assumes an 8 AM to 6 PM day.
- **Batch state** (batch number, its keys, done keys) lives in the browser, `localStorage` key `today-batch`, per day.
  - It is wrapped in try/catch. If storage is unavailable the batch rebuilds on reload, which is acceptable.
  - "Done today" counts what was cleared from Today.
- **Dialer upgrade:**
  - Its quick outcomes (No answer, Left voicemail, Bad number) go through `outcomeRequest`, so the cadence timing and the 5-try stop apply in the dialer too.
  - **Connected** becomes **Talked** and opens the outcome form with Talked chosen.
  - The separate "Move to Nurture" prompt after attempt 6 goes away; the fifth try now parks the lead itself. A `move_nurture` item (an older lead already past 5 calls) still shows its Move to Nurture button.
- **Workbench pieces reused, not copied:** `NewLeadBanner`, `HardDates`, `useAssistantHardDateLoans`, `useCommissionTarget` and `WrapSheet` get `export`. `WorkLane` gets a `sheetOnly` mode so Today can open a file with the same Open file sheet.

**Tech Stack:** React 18, React Router 6, Tailwind (locked scale), Supabase JS, Postgres, Vitest (+ jsdom).

---

## Files

- **Create:** `supabase/migrations/0089_queue_snoozes.sql`, `src/lib/queueMigration.test.js`
- **Create:** `src/lib/snooze.js`, `src/lib/queueSnoozes.test.js`
- **Modify:**
  - `src/lib/dialList.js`, `src/lib/dialList.test.js`
  - `src/lib/outcomes.js`, `src/lib/outcomes.test.js`
  - `src/lib/priorityQueue.js` (`daily_targets`)
- **Modify:**
  - `src/components/OutcomeSheet.jsx` (+ test)
  - `src/components/PostCallHost.jsx` (+ test)
  - `src/components/Dialer.jsx` (+ test)
- **Create:**
  - `src/lib/todayQueue.js`, `src/lib/todayQueue.test.js`
  - `src/lib/todayBatch.js`, `src/lib/todayBatch.test.js`
  - `src/lib/todayPace.js`, `src/lib/todayPace.test.js`
- **Modify:** `src/pages/Workbench.jsx` (exports), `src/components/WorkLane.jsx` (`sheetOnly`)
- **Create:** `src/lib/useTodayData.js`
- **Create:**
  - `src/components/today/QueueRow.jsx`, `src/components/today/RightColumn.jsx`
  - `src/pages/Today.jsx`, `src/pages/Today.render.test.jsx`
- **Modify:**
  - `src/App.jsx`, `src/components/Sidebar.jsx` (+ test)
  - `src/pages/Overview.jsx`, `src/components/OverviewTop.jsx`, `src/components/WeeklyFocusCard.jsx`

Commands: `npx vitest run <path>`, `npx vitest run`, `npx vite build`.

---

### Task 1: Migration 0089 (`queue_snoozes`)

**Files:** Create `supabase/migrations/0089_queue_snoozes.sql`, `src/lib/queueMigration.test.js`

- [ ] **Step 1: Write the failing test**

```js
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0089_queue_snoozes.sql', import.meta.url)), 'utf8')

describe('migration 0089', () => {
  it('creates queue_snoozes keyed by user and item', () => {
    expect(sql).toMatch(/create table if not exists public\.queue_snoozes/)
    expect(sql).toMatch(/primary key \(user_id, item_key\)/)
    expect(sql).toMatch(/alter table public\.queue_snoozes enable row level security/)
  })
  it('is the owner\'s own rows only', () => {
    expect(sql).toMatch(/using \(public\.is_owner\(\) and user_id = auth\.uid\(\)\)/)
    expect(sql).toMatch(/with check \(public\.is_owner\(\) and user_id = auth\.uid\(\)\)/)
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/queueMigration.test.js`
Expected: FAIL, file not found.

- [ ] **Step 3: Write the migration** (`supabase/migrations/0089_queue_snoozes.sql`)

```sql
-- Today's Snooze (spec 2026-12-10 Today, section 6): one row per queue item
-- (item_key from itemKey()), when it comes back, and how many times it was
-- snoozed (3+ shows "snoozed 3x"). dial_skips and work_items keep working;
-- the app writes them alongside (src/lib/snooze.js).
create table if not exists public.queue_snoozes (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_key   text not null check (length(item_key) between 1 and 200),
  until      timestamptz not null,
  count      integer not null default 1 check (count >= 1),
  updated_at timestamptz not null default now(),
  primary key (user_id, item_key)
);
create index if not exists queue_snoozes_until_idx on public.queue_snoozes (until);

alter table public.queue_snoozes enable row level security;
drop policy if exists "owner own queue_snoozes" on public.queue_snoozes;
create policy "owner own queue_snoozes" on public.queue_snoozes
  for all to authenticated
  using (public.is_owner() and user_id = auth.uid())
  with check (public.is_owner() and user_id = auth.uid());
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/queueMigration.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0089_queue_snoozes.sql src/lib/queueMigration.test.js
git commit -m "feat(today): migration 0089 queue_snoozes"
```

---

### Task 2: Snooze

**Files:** Create `src/lib/snooze.js`, `src/lib/queueSnoozes.test.js`

- [ ] **Step 1: Write the failing tests** (`src/lib/queueSnoozes.test.js`)

```js
import { describe, it, expect, vi, beforeEach } from 'vitest'

const writes = []
vi.mock('./supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: (table) => ({
      upsert: async (row, opts) => (writes.push({ table, row, opts }), { error: null }),
      select: async () => ({ data: [], error: null }),
    }),
  },
}))
const saved = []
vi.mock('./workItems', () => ({ saveWorkItem: async (item, patch) => (saved.push({ item, patch }), { error: null }) }))

const { SNOOZE_CHOICES, snoozeUntil, isSnoozed, snoozeTag, sideWrites, snoozeItem } = await import('./snooze')

// Thu 2026-12-10, 09:00 local.
const THU = new Date('2026-12-10T09:00:00')
const FRI = new Date('2026-12-11T16:00:00')
const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

beforeEach(() => {
  writes.length = 0
  saved.length = 0
})

describe('snoozeUntil', () => {
  it('Later today is 3 hours out', () => {
    expect(local(snoozeUntil('later', THU))).toBe('2026-12-10 12:00')
  })
  it('Tomorrow morning is 9 AM the next business day', () => {
    expect(local(snoozeUntil('tomorrow', THU))).toBe('2026-12-11 09:00')
    expect(local(snoozeUntil('tomorrow', FRI))).toBe('2026-12-14 09:00')
  })
  it('Next week is Monday 9 AM', () => {
    expect(local(snoozeUntil('next_week', THU))).toBe('2026-12-14 09:00')
    expect(local(snoozeUntil('next_week', new Date('2026-12-14T08:00:00')))).toBe('2026-12-21 09:00')
  })
  it('Pick a date is 9 AM that day', () => {
    expect(local(snoozeUntil('pick', THU, '2026-12-22'))).toBe('2026-12-22 09:00')
    expect(() => snoozeUntil('pick', THU)).toThrow('Pick a date')
  })
  it('lists the four choices in order', () => {
    expect(SNOOZE_CHOICES.map((c) => c.label)).toEqual(['Later today', 'Tomorrow morning', 'Next week', 'Pick a date'])
  })
})

describe('isSnoozed and the tag', () => {
  it('a row hides its item until then', () => {
    expect(isSnoozed({ until: '2026-12-10T18:00:00Z' }, new Date('2026-12-10T17:00:00Z').getTime())).toBe(true)
    expect(isSnoozed({ until: '2026-12-10T18:00:00Z' }, new Date('2026-12-10T19:00:00Z').getTime())).toBe(false)
    expect(isSnoozed(null)).toBe(false)
  })
  it('shows "snoozed 3x" from the third time', () => {
    expect(snoozeTag(2)).toBeNull()
    expect(snoozeTag(3)).toBe('snoozed 3x')
  })
})

describe('sideWrites', () => {
  const until = snoozeUntil('tomorrow', THU)
  it('a call to another day also writes dial_skips (comes back that day)', () => {
    expect(sideWrites({ kind: 'call', contactId: 'c1' }, until, THU)).toEqual({ dialSkip: '2026-12-11' })
  })
  it('a file to another day parks the work item until then', () => {
    expect(sideWrites({ kind: 'file', src: { key: 'estimate:c1' } }, until, THU)).toEqual({ workItem: { status: 'waiting', check_back_on: '2026-12-11' } })
  })
  it('Later today writes nothing else', () => {
    expect(sideWrites({ kind: 'call', contactId: 'c1' }, snoozeUntil('later', THU), THU)).toEqual({})
  })
})

describe('snoozeItem', () => {
  it('writes the snooze with the count, then the side write', async () => {
    const res = await snoozeItem({ key: 'contact:c1', kind: 'call', contactId: 'c1' }, 'tomorrow', { current: { count: 2 }, now: THU })
    expect(res.count).toBe(3)
    expect(writes[0]).toMatchObject({ table: 'queue_snoozes', row: { item_key: 'contact:c1', count: 3 }, opts: { onConflict: 'user_id,item_key' } })
    expect(writes[1]).toMatchObject({ table: 'dial_skips', row: { contact_id: 'c1', until_date: '2026-12-11' } })
  })
  it('files go through saveWorkItem', async () => {
    await snoozeItem({ key: 'estimate:c1', kind: 'file', src: { key: 'estimate:c1' } }, 'next_week', { now: THU })
    expect(saved[0].patch).toEqual({ status: 'waiting', check_back_on: '2026-12-14' })
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/queueSnoozes.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/lib/snooze.js`)

```js
// Snooze on Today (spec 2026-12-10 Today, section 6). One place to ask "is
// this snoozed": queue_snoozes. A call snoozed to another day also writes
// dial_skips (so the dial list agrees), and a file writes its work_items row
// as waiting with a check-back day, the way Workbench's Files did.
import { supabase, isDemoMode } from './supabase'
import { localDateKey } from './crmActions'
import { saveWorkItem } from './workItems'

export const SNOOZE_CHOICES = [
  { key: 'later', label: 'Later today' },
  { key: 'tomorrow', label: 'Tomorrow morning' },
  { key: 'next_week', label: 'Next week' },
  { key: 'pick', label: 'Pick a date' },
]

const addDays = (d, n) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
const at9 = (d) => {
  const x = new Date(d)
  x.setHours(9, 0, 0, 0)
  return x
}

export function snoozeUntil(choice, now = new Date(), picked) {
  const n = new Date(now)
  if (choice === 'later') return new Date(n.getTime() + 3 * 3_600_000)
  if (choice === 'tomorrow') {
    let d = addDays(n, 1)
    while (d.getDay() === 0 || d.getDay() === 6) d = addDays(d, 1)
    return at9(d)
  }
  if (choice === 'next_week') return at9(addDays(n, (8 - n.getDay()) % 7 || 7))
  if (choice === 'pick') {
    if (!picked) throw new Error('Pick a date')
    return at9(new Date(`${picked}T12:00:00`))
  }
  throw new Error(`Unknown snooze: ${choice}`)
}

export const isSnoozed = (row, now = Date.now()) => !!row && new Date(row.until).getTime() > now
export const snoozeTag = (count) => (count >= 3 ? `snoozed ${count}x` : null)

// dial_skips hides a lead while until_date is after today, so the day it
// comes back is the until_date.
export function sideWrites(item, until, now = new Date()) {
  const day = localDateKey(new Date(until))
  if (day <= localDateKey(new Date(now))) return {}
  if (item.kind === 'call' && item.contactId) return { dialSkip: day }
  if (item.kind === 'file' && item.src?.key) return { workItem: { status: 'waiting', check_back_on: day } }
  return {}
}

export async function loadSnoozes() {
  if (isDemoMode) return []
  const { data, error } = await supabase.from('queue_snoozes').select('item_key, until, count')
  if (error) throw error
  return data || []
}

// current: this item's queue_snoozes row, if any. -> { until, count } | { error }
export async function snoozeItem(item, choice, { picked, current = null, now = new Date() } = {}) {
  const until = snoozeUntil(choice, now, picked)
  const count = (current?.count || 0) + 1
  const { error } = await supabase
    .from('queue_snoozes')
    .upsert({ item_key: item.key, until: until.toISOString(), count, updated_at: new Date(now).toISOString() }, { onConflict: 'user_id,item_key' })
  if (error) return { error }
  const side = sideWrites(item, until, now)
  if (side.dialSkip) await supabase.from('dial_skips').upsert({ contact_id: item.contactId, until_date: side.dialSkip }, { onConflict: 'user_id,contact_id' })
  if (side.workItem) await saveWorkItem(item.src, side.workItem)
  return { until, count }
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/queueSnoozes.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/snooze.js src/lib/queueSnoozes.test.js
git commit -m "feat(today): snooze choices and the shared snooze helper"
```

---

### Task 3: The cadence at 5 tries, and outcome rules for cadence leads

**Files:**
- Modify `src/lib/dialList.js`, `src/lib/dialList.test.js`
- Modify `src/lib/outcomes.js`, `src/lib/outcomes.test.js`
- Modify `src/lib/priorityQueue.js`

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/dialList.test.js` (it already imports `dialItem`, `ATTEMPTS`; add any that are missing to its import):

```js
describe('5-try cadence (spec 2026-12-10 Today)', () => {
  const T0 = new Date('2026-12-01T10:00:00').getTime()
  const row = (o) => ({ id: 'x', business_id: 'bay', stage: 'Attempted', crm_created_at: new Date(T0).toISOString(), first_outbound_call_at: new Date(T0).toISOString(), last_outbound_call_at: new Date(T0 + 4 * 86400000).toISOString(), ...o })
  const NOW = T0 + 10 * 86400000

  it('stops at 5 attempts', () => {
    expect(ATTEMPTS).toBe(5)
    expect(dialItem(row({ outbound_calls: 4 }), NOW)).toMatchObject({ kind: 'attempt', step: 5 })
  })
  it('Bayway after 5: move to Nurture', () => {
    expect(dialItem(row({ outbound_calls: 5 }), NOW)).toMatchObject({ kind: 'move_nurture', step: 5, label: '5 attempts, move to Nurture' })
  })
  it('MPG after 5: nurture calls', () => {
    expect(dialItem(row({ business_id: 'mpg', stage: 'Initial Lead Follow Up', outbound_calls: 5 }), NOW).kind).toBe('nurture')
  })
})
```

Update any older test in that file that expects attempt 6 or "6 attempts": change its fixture to 5 calls and its expectation to step 5 / "5 attempts, move to Nurture".

Append to `src/lib/outcomes.test.js`:

```js
describe('cadence leads and the 5-try stop', () => {
  const base = { contactId: 'c1', name: 'Lee Park', biz: 'bay', stage: 'Attempted', now: NOW }
  it('on the cadence, Voicemail and No answer keep the cadence timing (no task)', () => {
    const p = outcomeRequest({ ...base, outcome: 'voicemail', onCadence: true, attempt: 3 }).payload
    expect(p.next_step).toBe('cadence')
    expect(p.follow_up).toBeUndefined()
  })
  it('the fifth try with no Talked parks the lead in Nurture', () => {
    const p = outcomeRequest({ ...base, outcome: 'no_answer', onCadence: true, attempt: 5 }).payload
    expect(p).toMatchObject({ next_step: 'none', no_next_step_reason: 'Moving to Nurture', set_stage: 'nurture' })
  })
  it('the same for MPG (Zoho status Nurture)', () => {
    const p = outcomeRequest({ ...base, biz: 'mpg', stage: 'Initial Lead Follow Up', outcome: 'bad_number', onCadence: true, attempt: 5 }).payload
    expect(p.set_stage).toBe('nurture')
  })
  it('Talked on the fifth try is a conversation, not a stop', () => {
    const p = outcomeRequest({ ...base, outcome: 'talked', choice: 'tomorrow', onCadence: true, attempt: 5 }).payload
    expect(p.next_step).toBe('follow_up')
    expect(p.set_stage).toBeUndefined()
  })
  it('says what happened in one line', () => {
    expect(fiveTryLine('Lee Park')).toBe('Lee moved to nurture after 5 tries.')
    expect(stopsAfter({ outcome: 'no_answer', attempt: 5 })).toBe(true)
    expect(stopsAfter({ outcome: 'talked', attempt: 5 })).toBe(false)
    expect(stopsAfter({ outcome: 'no_answer', attempt: 4 })).toBe(false)
  })
})
```

(Add `fiveTryLine`, `stopsAfter` to the file's import from `./outcomes`.)

Append to `src/lib/priorityQueue.test.js`:

```js
it('has daily targets per business', () => {
  expect(DEFAULT_RULES.daily_targets).toEqual({ bay: 15, mpg: 40 })
})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/lib/dialList.test.js src/lib/outcomes.test.js src/lib/priorityQueue.test.js`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**

`src/lib/dialList.js`:
- `export const ATTEMPTS = 5`
- Delete the line `if (n === 6) return dayAt(firstAt, 8, 9)` from `attemptDue`.
- In the header comment, replace the attempt lines with:

```js
//   attempts 4, 5    days 3 and 5 after attempt 1, 9 AM
//   Bayway after 5   "move to Nurture" (logging the fifth try parks it; spec 2026-12-10 Today)
//   MPG after 5      two weekly nurture calls, then cold every 30 days
```

`src/lib/priorityQueue.js`, in `DEFAULT_RULES` after `daily_cap: 15,`:

```js
  // Today's numbers (spec 2026-12-10 Today, section 8): leads touched a day.
  daily_targets: { bay: 15, mpg: 40 },
```

`src/lib/outcomes.js`:
- Add `PARK_REASON` to the import from `./crmActions`.
- Replace `outcomeRequest` with the version below, and add the helpers:

```js
// The 5-try stop (spec 2026-12-10 Today, section 5): after 5 logged attempts
// with no Talked, the lead leaves the queue for Nurture (Bayway tag, MPG
// Zoho status), through the existing "Moving to Nurture" no-next-step path.
export const FIVE_TRIES = 5
export const stopsAfter = ({ outcome, attempt }) => attempt != null && attempt >= FIVE_TRIES && outcome !== 'talked'
export const fiveTryLine = (name) => `${String(name || 'Lead').trim().split(/\s+/)[0]} moved to nurture after 5 tries.`

// onCadence: the lead is on the new-lead call cadence; attempt: the attempt
// this call is (1-5). On the cadence, Voicemail and No answer keep the
// cadence's own timing instead of a follow-up task.
export function outcomeRequest({ outcome, contactId, name, biz, stage, note, choice, picked, completeTaskId, onCadence = false, attempt = null, now = new Date() }) {
  const o = CALL_OUTCOMES.find((x) => x.key === outcome)
  if (!o) throw new Error('Pick how the call went')
  const stop = stopsAfter({ outcome, attempt })
  const cadence = !stop && onCadence && (outcome === 'voicemail' || outcome === 'no_answer')
  const due = stop || cadence ? null : followUpFor(outcome, { choice, picked, now })
  return buildActionRequest({
    action: 'log_call',
    contactId,
    outcome: o.crm,
    note,
    nextStep: cadence ? 'cadence' : due ? 'follow_up' : 'none',
    followUp: due ? { dueDate: due, title: defaultFollowUpTitle(name) } : undefined,
    noNextStepReason: stop ? PARK_REASON : due || cadence ? undefined : 'Bad number',
    completeTaskId,
    setStage: callStageAdvance(biz, stage) || undefined,
  })
}
```

`buildActionRequest` already turns `PARK_REASON` into `payload.set_stage = 'nurture'`, and skips the New Lead advance when a stage is set. crm-action accepts `nurture` for both books (`bay-stages.ts`, `mpg-stages.ts`).

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run src/lib/dialList.test.js src/lib/outcomes.test.js src/lib/priorityQueue.test.js src/lib/workLists.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/dialList.js src/lib/dialList.test.js src/lib/outcomes.js src/lib/outcomes.test.js src/lib/priorityQueue.js src/lib/priorityQueue.test.js
git commit -m "feat(today): 5-try cadence and stop, cadence timing kept on unanswered calls"
```

---

### Task 4: One outcome form for PostCallHost and the Dialer

**Files:**
- Modify `src/components/OutcomeSheet.jsx`, `src/components/OutcomeSheet.render.test.jsx`
- Modify `src/components/PostCallHost.jsx`, `src/components/PostCallHost.render.test.jsx`
- Modify `src/components/Dialer.jsx`, `src/components/Dialer.render.test.jsx`

- [ ] **Step 1: Update the tests**

`src/components/PostCallHost.render.test.jsx`, the four outcome tests:
- Rename the clicked buttons: `buttonNamed('No Answer')` → `buttonNamed('No answer')`, `buttonNamed('Left Message')` → `buttonNamed('Voicemail')`.
- The assertions on `payload.outcome` ('No Answer', 'Left Message'), `next_step`, `set_stage`, `follow_up` and the note text stay as they are: the new form sends the same payloads.
- Add:

```js
  it('the fifth try with no answer parks the lead and says so', async () => {
    db.stage = 'Attempted'
    db.calls = 4
    await openSheet()
    await act(async () => buttonNamed('No answer').click())
    await act(async () => buttonNamed('Log call').click())
    expect(sent[0].payload).toMatchObject({ next_step: 'none', set_stage: 'nurture' })
    expect(toasts[0].text).toBe('Sam moved to nurture after 5 tries.')
  })
```

In that file's `query()` mock, make `v_dial_contacts` return `[{ stage: db.stage, outbound_calls: db.calls ?? 0 }]` and reset `db.calls = 0` in `beforeEach`. Use the first name the file's fixture call uses in place of "Sam" if it differs.

`src/components/Dialer.render.test.jsx`: replace `'offers Move to Nurture after the sixth Bayway attempt'` with:

```js
  it('parks a Bayway lead in Nurture on the fifth try', async () => {
    await open([item({ step: 5, calls: 4, label: 'Attempt 5', textKey: 'a5', row: { ...item().row, stage: 'Attempted' } })])
    invoke.mockResolvedValue(ok(['log_call', 'set_stage']))
    await click(button('Left voicemail'))
    expect(invoke.mock.calls[0][1].body.payload).toMatchObject({ outcome: 'Left Message', next_step: 'none', no_next_step_reason: 'Moving to Nurture', set_stage: 'nurture' })
    expect(document.body.textContent).toContain('Sam moved to nurture after 5 tries.')
  })

  it('Talked opens the outcome form with Talked chosen', async () => {
    await open([item()])
    await click(button('Talked'))
    expect(document.querySelector('[aria-label="Outcome"] [aria-pressed="true"]').textContent).toBe('Talked')
  })
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/components/PostCallHost.render.test.jsx src/components/Dialer.render.test.jsx`
Expected: the changed tests FAIL.

- [ ] **Step 3: Split the form out of the sheet** (`src/components/OutcomeSheet.jsx`)

Replace the file with:

```jsx
// How the call went: Talked, Voicemail, No answer, Bad number (outcomes.js).
// OutcomeForm is the body (PostCallHost and the Dialer embed it);
// OutcomeSheet wraps it in a sheet (record page, Today).
// person: { id, name, biz, stage }
import { useState } from 'react'
import { Sheet, quickActionTone } from './QuickActions'
import Button from './ui/Button'
import { CALL_OUTCOMES, TALKED_FOLLOW_UPS, outcomeRequest, stopsAfter, fiveTryLine } from '../lib/outcomes'
import { invokeCrmAction } from '../lib/writeback'
import { summarizeResult, callStageAdvance } from '../lib/crmActions'
import { refreshSummary } from '../lib/summaries'

const pill = (on) =>
  `min-h-[48px] rounded-full border px-4 text-body font-semibold ${on ? 'border-[color:var(--chrome)] bg-[color:var(--chrome)] text-white' : 'border-line2 bg-panel text-ink2 hover:bg-hoverbg'}`
const field = 'w-full rounded-lg border border-line2 bg-panel px-3 py-2 text-body'

// onLogged({ summary, stopped, line })
export function OutcomeForm({ person, completeTaskId, onCadence = false, attempt = null, noteSuffix = '', preset = null, onLogged, children }) {
  const [outcome, setOutcome] = useState(preset)
  const [choice, setChoice] = useState('tomorrow')
  const [picked, setPicked] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const advance = callStageAdvance(person.biz, person.stage)
  const hint = (key) => {
    if (stopsAfter({ outcome: key, attempt })) return 'Fifth try: moves to Nurture'
    if (onCadence && (key === 'voicemail' || key === 'no_answer')) return 'Next call attempt'
    return CALL_OUTCOMES.find((o) => o.key === key).hint
  }

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const fullNote = [note.trim(), noteSuffix].filter(Boolean).join('\n\n')
      const req = outcomeRequest({
        outcome, contactId: person.id, name: person.name, biz: person.biz, stage: person.stage,
        note: fullNote, choice, picked: picked || undefined, completeTaskId, onCadence, attempt,
      })
      const summary = summarizeResult(await invokeCrmAction(req), person.biz)
      if (summary.tone === 'error') return setError(summary.text)
      refreshSummary(person.id)
      const stopped = stopsAfter({ outcome, attempt })
      onLogged?.({ summary, stopped, line: stopped ? fiveTryLine(person.name) : null })
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Outcome">
        {CALL_OUTCOMES.map((o) => (
          <button key={o.key} type="button" aria-pressed={outcome === o.key} onClick={() => setOutcome(o.key)} className={pill(outcome === o.key)}>
            {o.label}
          </button>
        ))}
      </div>
      {outcome && outcome !== 'talked' && <div className="text-body text-muted">{hint(outcome)}</div>}
      {outcome === 'talked' && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Follow up">
          {TALKED_FOLLOW_UPS.map((f) => (
            <button key={f.key} type="button" aria-pressed={choice === f.key} onClick={() => setChoice(f.key)} className={pill(choice === f.key)}>
              {f.label}
            </button>
          ))}
          {choice === 'pick' && <input type="date" aria-label="Follow-up date" value={picked} onChange={(e) => setPicked(e.target.value)} className={field} />}
        </div>
      )}
      {advance && !stopsAfter({ outcome, attempt }) && (
        <div data-stage-advance className="text-caption text-dim">
          Moves to {advance === 'attempted' ? 'Attempted' : 'Initial Lead Follow Up'} with the call
        </div>
      )}
      {outcome && <textarea rows={2} aria-label="Note" placeholder="One line about the call (optional)" value={note} onChange={(e) => setNote(e.target.value)} className={field} />}
      {children}
      {error && <div role="alert" className="rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-body text-neg-ink">{error}</div>}
      <Button onClick={save} disabled={!outcome || busy || (outcome === 'talked' && choice === 'pick' && !picked)} className="w-full rounded-full">
        {busy ? 'Saving…' : 'Log call'}
      </Button>
    </div>
  )
}

export default function OutcomeSheet({ person, completeTaskId, onCadence, attempt, preset, onClose, onLogged }) {
  return (
    <Sheet title="How did the call go?" subtitle={person.name} t={quickActionTone(person.biz)} onClose={onClose}>
      <OutcomeForm
        person={person}
        completeTaskId={completeTaskId}
        onCadence={onCadence}
        attempt={attempt}
        preset={preset}
        onLogged={(r) => {
          onLogged?.(r)
          onClose()
        }}
      />
    </Sheet>
  )
}
```

The record-page test from Plan 3 types nothing into the note, so the textarea change doesn't affect it. It asserts `onLogged` was called; it now receives an object, which is fine.

- [ ] **Step 4: PostCallHost** (`src/components/PostCallHost.jsx`)

Replace `useCallStage` with a version that also returns the call count:

```jsx
// The lead's board stage and logged outbound calls: v_dial_contacts (Bayway's
// stage is derived from FUB), else the contact's own stage. undefined while
// loading.
function useCallInfo(contactId) {
  const [info, setInfo] = useState(undefined)
  useEffect(() => {
    let alive = true
    if (!supabase) {
      setInfo({ stage: null, calls: 0 })
      return undefined
    }
    const one = (q) => Promise.resolve(q).then(({ data }) => data?.[0] || null, () => null)
    Promise.all([
      one(supabase.from('v_dial_contacts').select('stage, outbound_calls').eq('id', contactId).limit(1)),
      one(supabase.from('contacts').select('person_stage').eq('id', contactId).limit(1)),
    ]).then(([dial, contact]) => alive && setInfo({ stage: dial?.stage ?? contact?.person_stage ?? null, calls: dial?.outbound_calls || 0 }))
    return () => {
      alive = false
    }
  }, [contactId])
  return info
}
```

In `PostCallSheet`:
- Replace `const stage = useCallStage(call.id)` with `const info = useCallInfo(call.id)`.
- Replace `stage === undefined ?` with `info === undefined ?`.
- Replace the `<LogCallForm …>…</LogCallForm>` element with:

```jsx
          <OutcomeForm
            person={{ id: call.id, name: call.name, biz: call.book, stage: info.stage }}
            onCadence={isCadenceStage(info.stage, call.book)}
            attempt={isCadenceStage(info.stage, call.book) ? info.calls + 1 : null}
            noteSuffix={texted ? `Texted: ${texted}` : ''}
            onLogged={({ summary, line }) => {
              showToast(line ? { tone: 'ok', text: line } : summary)
              onClose()
            }}
          >
            <div className="mt-2">{texts}</div>
          </OutcomeForm>
```

Update the imports: drop `LogCallForm` from the `./QuickActions` import, and add `import { OutcomeForm } from './OutcomeSheet'`.

- [ ] **Step 5: Dialer** (`src/components/Dialer.jsx`)

- Add `import { OutcomeForm } from './OutcomeSheet'`, `import { outcomeRequest, fiveTryLine, stopsAfter } from '../lib/outcomes'`.
- Add state `const [line, setLine] = useState(null)`.
- Replace `logOutcome` with:

```jsx
  // The three quick outcomes, through the same rules as everywhere else
  // (cadence timing, the 5-try stop). key: 'no_answer' | 'voicemail' | 'bad_number'
  const logOutcome = (key) => {
    const attempt = it.kind === 'attempt' ? it.step : null
    return send(
      outcomeRequest({ outcome: key, contactId: it.id, name: r.name, biz: it.book, stage: it.row.stage, onCadence: it.kind === 'attempt', attempt }),
      () => {
        setStats((s) => ({ ...s, calls: s.calls + 1 }))
        if (stopsAfter({ outcome: key, attempt })) setLine(fiveTryLine(r.name))
        setPhase(key === 'bad_number' ? 'bad' : 'after')
      },
    )
  }
```

  `logOutcome` now reads `r`, so move `const r = it.row` above it (after the `if (!it)` early return, keep a guard `const r = it?.row || {}` at the top instead if the early return comes later).
- Change the four buttons in the `phase === 'call'` block:

```jsx
            <button type="button" disabled={busy} className={quiet} onClick={() => logOutcome('no_answer')}>No answer</button>
            <button type="button" disabled={busy} className={quiet} onClick={() => logOutcome('voicemail')}>Left voicemail</button>
            <button type="button" disabled={busy} className={quiet} onClick={() => setPhase('log')} style={{ color: 'var(--pos-ink)' }}>Talked</button>
            <button type="button" disabled={busy} className={quiet} onClick={() => logOutcome('bad_number')}>Bad number</button>
```

- Replace the `phase === 'log'` block's `<QuickActions … />` with:

```jsx
        <div className="mt-4">
          <OutcomeForm
            person={{ id: it.id, name: r.name, biz: it.book, stage: r.stage }}
            onCadence={it.kind === 'attempt'}
            attempt={it.kind === 'attempt' ? it.step : null}
            preset="talked"
            onLogged={() => {
              setStats((s) => ({ ...s, calls: s.calls + 1, connected: s.connected + 1 }))
              next()
            }}
          />
        </div>
```

- Change `const parkPrompt = … (it.kind === 'move_nurture' || (it.kind === 'attempt' && it.step === 6))` to `const parkPrompt = isLead && it.book === 'bay' && it.kind === 'move_nurture'`.
- Show the line in the `phase === 'after'` block, first child: `{line && <div className="rounded-lg bg-panel2 px-3 py-2 text-body">{line}</div>}`. Reset it in `next()`: add `setLine(null)`.
- Remove the `QuickActions` default import if nothing else uses it (keep `Sheet`, `quickActionTone`).

- [ ] **Step 6: Run and see them pass**

Run: `npx vitest run src/components/OutcomeSheet.render.test.jsx src/components/PostCallHost.render.test.jsx src/components/Dialer.render.test.jsx src/designSystem.test.js`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/components/OutcomeSheet.jsx src/components/OutcomeSheet.render.test.jsx src/components/PostCallHost.jsx src/components/PostCallHost.render.test.jsx src/components/Dialer.jsx src/components/Dialer.render.test.jsx
git commit -m "feat(today): one outcome form for after-call and the dialer"
```

---

### Task 5: The queue (items, groups, order, saved lists)

**Files:** Create `src/lib/todayQueue.js`, `src/lib/todayQueue.test.js`

- [ ] **Step 1: Write the failing tests**

```js
import { describe, it, expect } from 'vitest'
import { GROUPS, SAVED_LISTS, queueItems, visibleQueue, groupOf } from './todayQueue'

// Thu 2026-12-10 10:00 local.
const NOW = new Date('2026-12-10T10:00:00').getTime()
const day = (d, t = '09:00:00') => new Date(`${d}T${t}`).getTime()
const iso = (d, t) => new Date(day(d, t)).toISOString()

const lists = [
  {
    key: 'calls',
    items: [
      { id: 'r1', bucket: 'reached_out', business_id: 'bay', name: 'Rita Reply', phone: '1', last_inbound_at: iso('2026-12-10', '08:00:00') },
      { id: 'o1', bucket: 'overdue', business_id: 'bay', name: 'Omar Overdue', phone: '1', oldest_open_due_at: iso('2026-12-07', '12:00:00') },
      { id: 'o2', bucket: 'overdue', business_id: 'mpg', name: 'Olga Older', phone: '1', oldest_open_due_at: iso('2026-12-03', '12:00:00') },
      { id: 't1', book: 'bay', kind: 'loan_status', theme: 'loan_status', dueAt: day('2026-12-10', '09:00:00'), label: 'Loan status', row: { name: 'Theo Theme', phone: '1' } },
      { id: 'a1', book: 'bay', kind: 'attempt', step: 2, dueAt: day('2026-12-10', '08:00:00'), label: 'Attempt 2', row: { name: 'Ann Attempt', phone: '1', crm_created_at: iso('2026-12-09', '08:00:00') } },
      { id: 'a0', book: 'bay', kind: 'attempt', step: 3, dueAt: day('2026-12-08'), label: 'Attempt 3', row: { name: 'Al Late', phone: '1' } },
    ],
  },
  { key: 'files', items: [{ key: 'estimate:f1', kind: 'estimate', book: 'bay', contactId: 'f1', name: 'Fay File', title: 'Work estimate', why: 'Working 3 days', late: false, since: iso('2026-12-07', '09:00:00') }] },
  { key: 'partners', items: [] },
]
const drafts = [{ id: 'd1', business_id: 'bay', bot: 'crm', draft_type: 'email', contact_id: 'h1', to_name: 'Hank Handoff', created_at: iso('2026-12-10', '07:00:00') }]
const picks = [{ id: 'p1', contact_id: 'pc1', created_at: iso('2026-12-10', '06:00:00'), contacts: { name: 'Paula Past', phone: '1' } }]
const quiet = [{ contactId: 'q1', biz: 'bay', stage: 'Disclosed', daysSinceTouch: 6, limit: 3, over: 3, name: 'Quinn Quiet', phone: '1' }]

const all = () => queueItems({ lists, drafts, picks, quiet, replies: [], now: NOW })

describe('groups and order', () => {
  it('has the four groups in order', () => {
    expect(GROUPS.map((g) => g.label)).toEqual(['Handed to you', 'Replied to you', 'Overdue', 'Due today'])
  })
  it('orders hand-offs, replies, overdue (most overdue first), then due today (theme first, then earliest due)', () => {
    const v = visibleQueue(all(), { now: NOW })
    expect(v.map((i) => `${i.group}:${i.name}`)).toEqual([
      'handed:Hank Handoff',
      'replied:Rita Reply',
      'overdue:Olga Older',
      'overdue:Al Late',
      'overdue:Omar Overdue',
      'today:Theo Theme',
      'today:Ann Attempt',
      'today:Fay File',
      'today:Paula Past',
    ])
  })
  it('marks urgent arrivals and call attempts', () => {
    const v = visibleQueue(all(), { now: NOW })
    expect(v.find((i) => i.name === 'Hank Handoff').urgent).toBe(true)
    expect(v.find((i) => i.name === 'Ann Attempt')).toMatchObject({ kind: 'call', cadence: true, attempt: 2 })
  })
  it('groupOf returns the label', () => {
    expect(groupOf('overdue').label).toBe('Overdue')
  })
})

describe('snoozes and done', () => {
  it('hides snoozed and done items and carries the snooze count', () => {
    const snoozes = [
      { item_key: 'contact:o1', until: new Date(NOW + 3600_000).toISOString(), count: 1 },
      { item_key: 'contact:o2', until: new Date(NOW - 3600_000).toISOString(), count: 3 },
    ]
    const v = visibleQueue(all(), { snoozes, done: new Set(['estimate:f1']), now: NOW })
    expect(v.some((i) => i.key === 'contact:o1')).toBe(false)
    expect(v.some((i) => i.key === 'estimate:f1')).toBe(false)
    expect(v.find((i) => i.key === 'contact:o2').snoozeCount).toBe(3)
  })
})

describe('saved lists', () => {
  const only = (list) => visibleQueue(all(), { list, now: NOW }).map((i) => i.name)
  it('lists the seven filters', () => {
    expect(SAVED_LISTS.map((l) => l.key)).toEqual(['calls', 'files', 'partners', 'theme', 'quiet', 'past_clients', 'drafts'])
  })
  it('filters keep the group order', () => {
    expect(only('files')).toEqual(['Fay File'])
    expect(only('theme')).toEqual(['Theo Theme'])
    expect(only('drafts')).toEqual(['Hank Handoff'])
    expect(only('past_clients')).toEqual(['Paula Past'])
    expect(only('calls')).toEqual(['Rita Reply', 'Olga Older', 'Al Late', 'Omar Overdue', 'Theo Theme', 'Ann Attempt'])
  })
  it('Going quiet shows quiet deals, which the main queue leaves out', () => {
    expect(only('quiet')).toEqual(['Quinn Quiet'])
    expect(only(null)).not.toContain('Quinn Quiet')
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/todayQueue.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/lib/todayQueue.js`)

```js
// Today's queue (spec 2026-12-10 Today, sections 2 and 7). Pure: the same
// lists Workbench builds (workLists.js), plus waiting bot drafts, replies,
// today's past-client picks and quiet deals, as one list of rows in fixed
// groups: Handed to you, Replied to you, Overdue, Due today.
// Item: { key, kind: 'call'|'file'|'reply'|'handoff', list, group, book,
//         contactId, name, why, at, dueAt, phone, email, urgent, theme,
//         cadence, attempt, src, onlyIn }
import { reasonText } from './priorityQueue'
import { botLabel, TYPE_LABEL } from './drafts'
import { isSnoozed } from './snooze'

export const GROUPS = [
  { key: 'handed', label: 'Handed to you' },
  { key: 'replied', label: 'Replied to you' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Due today' },
]
const RANK = { handed: 0, replied: 1, overdue: 2, today: 3 }
export const groupOf = (key) => GROUPS.find((g) => g.key === key)

export const SAVED_LISTS = [
  { key: 'calls', label: 'Calls' },
  { key: 'files', label: 'Files' },
  { key: 'partners', label: 'Partners' },
  { key: 'theme', label: "Today's theme" },
  { key: 'quiet', label: 'Going quiet' },
  { key: 'past_clients', label: 'Past clients' },
  { key: 'drafts', label: 'Drafts' },
]

const ms = (v) => {
  if (v == null || v === '') return null
  if (typeof v === 'number') return v
  const s = String(v)
  return new Date(s.length === 10 ? `${s}T12:00:00` : s).getTime()
}
const startOfDay = (now) => {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function callItem(c, list, today0) {
  const row = c.row || c
  if (c.bucket) {
    const reached = c.bucket === 'reached_out'
    const due = ms(row.oldest_open_due_at)
    return {
      key: `contact:${c.id}`, kind: 'call', list, group: reached ? 'replied' : 'overdue', book: row.business_id,
      contactId: c.id, name: row.name || '(no name)', why: reasonText(c), at: ms(row.last_inbound_at) ?? due, dueAt: due,
      phone: row.phone || null, urgent: reached, src: c,
    }
  }
  return {
    key: `contact:${c.id}`, kind: 'call', list, group: c.dueAt != null && c.dueAt < today0 ? 'overdue' : 'today',
    theme: !!c.theme, book: c.book, contactId: c.id, name: row.name || '(no name)',
    why: [c.label, c.hint].filter(Boolean).join(' · '), at: ms(row.crm_created_at), dueAt: c.dueAt ?? null,
    phone: row.phone || null, cadence: c.kind === 'attempt', attempt: c.kind === 'attempt' ? c.step : null, src: c,
  }
}

function fileItem(f) {
  return {
    key: f.key, kind: 'file', list: 'files', group: f.late ? 'overdue' : 'today', book: f.book, contactId: f.contactId || null,
    name: f.name || f.title, why: [f.title, f.why].filter(Boolean).join(' · '), at: ms(f.since), dueAt: ms(f.dueOn), src: f,
  }
}

// lists: workLists(); drafts: waiting bot_drafts; replies: the Replies plan's
// rows ({ id, contact_id, business_id, name, email, at, why }); picks: today's
// pending opportunity_picks; quiet: quietDeals() rows with name and phone.
export function queueItems({ lists = [], drafts = [], replies = [], picks = [], quiet = [], now = Date.now() }) {
  const today0 = startOfDay(now)
  const out = []
  const seen = new Set()
  const push = (it) => {
    if (!it || seen.has(it.key)) return
    seen.add(it.key)
    out.push(it)
  }
  const list = (key) => lists.find((l) => l.key === key)?.items || []

  for (const d of drafts) {
    push({
      key: `draft:${d.id}`, kind: 'handoff', list: 'drafts', group: 'handed', book: d.business_id, contactId: d.contact_id || null,
      name: d.to_name || '(no name)', why: `${botLabel(d.bot)} drafted ${(TYPE_LABEL[d.draft_type] || 'a draft').toLowerCase()}`,
      at: ms(d.created_at), dueAt: null, urgent: true, src: d,
    })
  }
  for (const r of replies) {
    push({
      key: `reply:${r.id}`, kind: 'reply', list: 'calls', group: 'replied', book: r.business_id, contactId: r.contact_id,
      name: r.name || '(no name)', why: r.why || 'Replied by email', at: ms(r.at), dueAt: null, email: r.email || null, urgent: true, src: r,
    })
  }
  for (const c of list('calls')) push(callItem(c, 'calls', today0))
  for (const p of list('partners')) push(callItem(p, 'partners', today0))
  for (const f of list('files')) push(fileItem(f))
  for (const p of picks) {
    push({
      key: `pick:${p.id}`, kind: 'call', list: 'past_clients', group: 'today', book: 'bay', contactId: p.contact_id,
      name: p.contacts?.name || '(no name)', why: p.ai_note?.headline || 'Past client check-in', at: ms(p.created_at), dueAt: null,
      phone: p.contacts?.phone || null, src: p,
    })
  }
  for (const q of quiet) {
    push({
      key: `quiet:${q.contactId}`, kind: 'call', list: 'quiet', group: 'overdue', book: q.biz, contactId: q.contactId,
      name: q.name || '(no name)', why: `${q.stage} · quiet ${q.daysSinceTouch} days / limit ${q.limit}`, at: null, dueAt: null,
      phone: q.phone || null, onlyIn: 'quiet', over: q.over, src: q,
    })
  }
  return out
}

const nullsLast = (a, b) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : a - b)

function compare(a, b) {
  const g = RANK[a.group] - RANK[b.group]
  if (g) return g
  if (a.group === 'overdue') {
    if (a.onlyIn === 'quiet' && b.onlyIn === 'quiet') return (b.over || 0) - (a.over || 0)
    return nullsLast(a.dueAt, b.dueAt) || nullsLast(a.at, b.at)
  }
  if (a.group === 'today') return (b.theme ? 1 : 0) - (a.theme ? 1 : 0) || nullsLast(a.dueAt, b.dueAt) || nullsLast(a.at, b.at)
  return nullsLast(a.at, b.at)
}

export function inList(item, list) {
  if (!list) return !item.onlyIn
  if (list === 'quiet') return item.onlyIn === 'quiet'
  if (item.onlyIn) return false
  if (list === 'calls') return (item.kind === 'call' || item.kind === 'reply') && item.list === 'calls'
  if (list === 'files') return item.kind === 'file'
  if (list === 'partners') return item.list === 'partners'
  if (list === 'theme') return !!item.theme
  if (list === 'past_clients') return item.list === 'past_clients'
  if (list === 'drafts') return item.kind === 'handoff'
  return true
}

// The rows to show: in the saved list (or the main queue), not done, not
// snoozed, in group order. snoozeCount: times snoozed (for "snoozed 3x").
export function visibleQueue(items, { list = null, snoozes = [], done = new Set(), now = Date.now() } = {}) {
  const sn = new Map(snoozes.map((s) => [s.item_key, s]))
  return items
    .filter((i) => inList(i, list) && !done.has(i.key) && !isSnoozed(sn.get(i.key), now))
    .sort(compare)
    .map((i) => ({ ...i, snoozeCount: sn.get(i.key)?.count || 0 }))
}
```

If `reasonText` reads more of the Up Next row than the fixture has, it returns its fallback text; the tests don't assert `why` for those rows.

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/todayQueue.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/todayQueue.js src/lib/todayQueue.test.js
git commit -m "feat(today): the queue, its groups, order and saved lists"
```

---

### Task 6: Batches of 10

**Files:** Create `src/lib/todayBatch.js`, `src/lib/todayBatch.test.js`

- [ ] **Step 1: Write the failing tests**

```js
import { describe, it, expect } from 'vitest'
import { BATCH_SIZE, resolveBatch, markDone } from './todayBatch'

const DAY = '2026-12-10'
const item = (n, o = {}) => ({ key: `k${n}`, group: 'today', ...o })
const items = (count, from = 1) => Array.from({ length: count }, (_, i) => item(from + i))

describe('resolveBatch', () => {
  it('starts batch 1 with the first 10', () => {
    const r = resolveBatch(items(14), null, DAY)
    expect(BATCH_SIZE).toBe(10)
    expect(r.n).toBe(1)
    expect(r.batch.map((i) => i.key)).toEqual(items(10).map((i) => i.key))
    expect(r.left).toBe(14)
  })
  it('keeps the batch fixed while it has items, whatever arrives', () => {
    const first = resolveBatch(items(14), null, DAY)
    const later = resolveBatch([item(99), ...items(14)], first.state, DAY)
    expect(later.batch.map((i) => i.key)).toEqual(first.batch.map((i) => i.key))
  })
  it('urgent arrivals join the current batch at the top of their group, past 10 if need be', () => {
    const first = resolveBatch(items(12), null, DAY)
    const urgent = { key: 'h1', group: 'handed', urgent: true }
    const r = resolveBatch([urgent, ...items(12)], first.state, DAY)
    expect(r.batch[0].key).toBe('h1')
    expect(r.batch).toHaveLength(11)
  })
  it('an urgent item already waiting when the batch formed does not jump in', () => {
    const waiting = Array.from({ length: 12 }, (_, i) => ({ key: `h${i}`, group: 'handed', urgent: true }))
    const first = resolveBatch(waiting, null, DAY)
    expect(resolveBatch(waiting, first.state, DAY).batch).toHaveLength(10)
  })
  it('loads the next 10 when the batch is cleared', () => {
    let r = resolveBatch(items(14), null, DAY)
    let state = r.state
    for (const i of r.batch) state = markDone(state, i.key)
    const remaining = items(4, 11)
    r = resolveBatch(remaining, state, DAY)
    expect(r.n).toBe(2)
    expect(r.batch.map((i) => i.key)).toEqual(['k11', 'k12', 'k13', 'k14'])
    expect(r.doneCount).toBe(10)
  })
  it('starts over on a new day; nothing rolls over by itself', () => {
    const r1 = resolveBatch(items(3), null, DAY)
    const r2 = resolveBatch(items(3), markDone(r1.state, 'k1'), '2026-12-11')
    expect(r2.n).toBe(1)
    expect(r2.doneCount).toBe(0)
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/todayBatch.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/lib/todayBatch.js`)

```js
// Batches of 10 (spec 2026-12-10 Today, section 3). Pure. state:
//   { day, n, keys, done, seen }
// keys: the current batch; done: cleared today; seen: every key present when
// the batch formed (an urgent item already waiting then is not an arrival).
// visible: visibleQueue() output (already ordered, done and snoozed removed).
const RANK = { handed: 0, replied: 1, overdue: 2, today: 3 }
export const BATCH_SIZE = 10

const fresh = (day) => ({ day, n: 0, keys: [], done: [], seen: [] })

export function resolveBatch(visible, state, day) {
  const s = state && state.day === day ? state : fresh(day)
  const live = new Set(visible.map((i) => i.key))
  let keys = s.keys.filter((k) => live.has(k))
  let seen = s.seen || []
  let n = s.n
  const arrivals = visible.filter((i) => i.urgent && !keys.includes(i.key) && !seen.includes(i.key)).map((i) => i.key)
  if (keys.length) {
    keys = [...keys, ...arrivals]
    seen = [...seen, ...arrivals]
  } else if (visible.length) {
    keys = visible.slice(0, BATCH_SIZE).map((i) => i.key)
    seen = visible.map((i) => i.key)
    n += 1
  }
  const fresher = new Set(arrivals)
  const place = new Map(visible.map((i, idx) => [i.key, idx]))
  const batch = visible
    .filter((i) => keys.includes(i.key))
    .sort((a, b) => RANK[a.group] - RANK[b.group] || (fresher.has(b.key) ? 1 : 0) - (fresher.has(a.key) ? 1 : 0) || place.get(a.key) - place.get(b.key))
  return { state: { day, n, keys, done: s.done, seen }, batch, n, left: visible.length, doneCount: s.done.length }
}

export function markDone(state, key) {
  return { ...state, keys: state.keys.filter((k) => k !== key), done: [...new Set([...state.done, key])] }
}

// Browser storage, per day; a failure just means the batch rebuilds.
const STORE = 'today-batch'
export function loadBatchState() {
  try {
    return JSON.parse(window.localStorage.getItem(STORE) || 'null')
  } catch {
    return null
  }
}
export function saveBatchState(state) {
  try {
    window.localStorage.setItem(STORE, JSON.stringify(state))
  } catch {
    // storage full or blocked: keep going in memory
  }
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/todayBatch.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/todayBatch.js src/lib/todayBatch.test.js
git commit -m "feat(today): batches of 10 with urgent arrivals"
```

---

### Task 7: Pace and swipe helpers

**Files:** Create `src/lib/todayPace.js`, `src/lib/todayPace.test.js`

- [ ] **Step 1: Write the failing tests**

```js
import { describe, it, expect } from 'vitest'
import { pace, swipeAction } from './todayPace'

const at = (h, m = 0) => new Date(2026, 11, 10, h, m).getTime()

describe('pace', () => {
  it('is on pace when done keeps up with the 8-to-6 day', () => {
    expect(pace(6, 15, at(12))).toEqual({ done: 6, target: 15, pct: 40, status: 'On pace' })
    expect(pace(5, 15, at(12)).status).toBe('Behind')
  })
  it('before 8 AM nothing is expected; after 6 PM the whole target is', () => {
    expect(pace(0, 15, at(7)).status).toBe('On pace')
    expect(pace(14, 15, at(19)).status).toBe('Behind')
  })
  it('caps the bar at 100', () => {
    expect(pace(20, 15, at(12)).pct).toBe(100)
  })
})

describe('swipeAction', () => {
  it('right is Done, left is Tomorrow, short moves are nothing', () => {
    expect(swipeAction(90)).toBe('done')
    expect(swipeAction(-90)).toBe('tomorrow')
    expect(swipeAction(30)).toBeNull()
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/todayPace.test.js`
Expected: FAIL.

- [ ] **Step 3: Implement** (`src/lib/todayPace.js`)

```js
// Today's numbers pace (8 AM to 6 PM) and the phone swipe threshold. Pure.
const START = 8
const END = 18

export function pace(done, target, now = Date.now()) {
  const d = new Date(now)
  const h = d.getHours() + d.getMinutes() / 60
  const frac = Math.min(1, Math.max(0, (h - START) / (END - START)))
  const expected = Math.round(target * frac)
  return { done, target, pct: target ? Math.min(100, Math.round((done / target) * 100)) : 0, status: done >= expected ? 'On pace' : 'Behind' }
}

export const SWIPE_PX = 80
export const swipeAction = (dx) => (dx >= SWIPE_PX ? 'done' : dx <= -SWIPE_PX ? 'tomorrow' : null)
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/todayPace.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/todayPace.js src/lib/todayPace.test.js
git commit -m "feat(today): pace and swipe helpers"
```

---

### Task 8: Reuse Workbench pieces

**Files:** Modify `src/pages/Workbench.jsx`, `src/components/WorkLane.jsx`

- [ ] **Step 1: Export the Workbench pieces**

In `src/pages/Workbench.jsx`, add `export` before:
- `function useCommissionTarget()`
- `function NewLeadBanner(`
- `function useAssistantHardDateLoans(`
- `function HardDates(`
- `function WrapSheet(`

No other change. Change `NewLeadBanner`'s Call now button classes to `min-h-[44px] rounded-full px-4 text-body font-semibold text-white` so it matches the restyle's pills.

- [ ] **Step 2: A sheet-only WorkLane**

In `src/components/WorkLane.jsx`:
1. Add `sheetOnly = false` to the props: `export default function WorkLane({ groups, onChanged, info = null, openKey = null, onOpenKey = null, order = null, sheetOnly = false })`.
2. Cut the `{updating && (<FileSheet … />)}` block out of the returned JSX. Paste it, without the outer braces, as `const sheet = updating && (<FileSheet … />)` immediately above the component's `return`.
3. Put `{sheet}` where the block was.
4. Just above that `return`, add `if (sheetOnly) return sheet || null`.

Today renders `<WorkLane sheetOnly groups={…} openKey={…} onOpenKey={…} onChanged={…} info={…} />`, so Open on a file row opens the same Open file sheet with the same finish actions.

- [ ] **Step 3: Run the Workbench tests**

Run: `npx vitest run src/pages/Workbench src/components/WorkLane`
Expected: PASS (nothing changed for them).

- [ ] **Step 4: Commit**

```bash
git add src/pages/Workbench.jsx src/components/WorkLane.jsx
git commit -m "refactor(today): export Workbench pieces, WorkLane sheet-only mode"
```

---

### Task 9: `useTodayData`

**Files:** Create `src/lib/useTodayData.js`

I/O assembly only. The Today render test mocks it, and the pure parts it feeds are tested in Tasks 2 to 7.

- [ ] **Step 1: Write it**

```js
// Everything Today needs, from the same sources Workbench reads: Up Next, the
// dial cadence and theme lists, the Files groups, waiting bot drafts, today's
// past-client picks, snoozes, quiet deals, and the per-business numbers.
// The Replies plan adds its replies here.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useBusiness } from '../context/BusinessContext'
import { usePriorityQueue } from './usePriorityQueue'
import { useWorkLane } from './useWorkLane'
import { useDialList } from './useDialList'
import { useLeadRatings } from './useLeadRatings'
import { useForecast } from './useForecastInputs'
import { withRatings } from './leadRatings'
import { buildDialList } from './dialList'
import { buildThemeList, themeForDay } from './dialThemes'
import { buildWorkGroups } from './workbench'
import { workLists, freshLead } from './workLists'
import { hardDates } from './bookFlags'
import { loadDrafts } from './drafts'
import { loadPicks, centralToday } from './opportunities'
import { loadSnoozes } from './snooze'
import { quietDeals } from './quiet'
import { fetchTouchesForDay } from './mpgTouches'
import { localDateKey } from './crmActions'
import { queueItems } from './todayQueue'

export function useTodayData() {
  const { biz } = useBusiness() || { biz: 'all' }
  const pq = usePriorityQueue(biz)
  const bay = usePriorityQueue('bay')
  const mpg = usePriorityQueue('mpg')
  const work = useWorkLane()
  const dial = useDialList()
  const ratings = useLeadRatings()
  const forecast = useForecast()
  const [extra, setExtra] = useState({ drafts: [], picks: [], snoozes: [], visits: 0, loaded: false })

  const loadExtra = useCallback(async () => {
    const today = centralToday()
    const [drafts, picks, snoozes, visits] = await Promise.all([
      loadDrafts().catch(() => []),
      loadPicks({ since: today }).catch(() => []),
      loadSnoozes().catch(() => []),
      fetchTouchesForDay(localDateKey(new Date())).then((r) => r?.length || 0, () => 0),
    ])
    setExtra({ drafts, picks: picks.filter((p) => p.pick_date === today && p.status === 'pending'), snoozes, visits, loaded: true })
  }, [])

  useEffect(() => {
    loadExtra()
    window.addEventListener('crm-action:done', loadExtra)
    window.addEventListener('today:changed', loadExtra)
    return () => {
      window.removeEventListener('crm-action:done', loadExtra)
      window.removeEventListener('today:changed', loadExtra)
    }
  }, [loadExtra])

  const now = dial.now || Date.now()
  const inBook = (book) => biz === 'all' || book === biz
  const dialRows = useMemo(() => withRatings(dial.rows, ratings), [dial.rows, ratings])
  const dialDue = buildDialList(dialRows, { now, skips: dial.skips, inBook })
  const theme = buildThemeList(dial.rows, { now, skips: dial.skips, inBook })
  const groups = buildWorkGroups({ pipeline: work.pipeline, mpgTasks: work.tasks, workItems: work.workItems, rules: pq.rules, now })
    .filter((g) => g.book == null || inBook(g.book))
    .map((g) => ({ ...g, items: g.items.filter((it) => inBook(it.book)) }))
  const lists = workLists({ dial: dialDue, groups, theme, queue: pq.queue.filter((r) => !dial.skips.has(r.id)), now })

  const byId = new Map(pq.signals.map((r) => [r.id, r]))
  const quiet = quietDeals(pq.signals, pq.rules, now).map((q) => ({ ...q, name: byId.get(q.contactId)?.name, phone: byId.get(q.contactId)?.phone }))
  const items = queueItems({
    lists,
    drafts: extra.drafts.filter((d) => inBook(d.business_id)),
    replies: [],
    picks: inBook('bay') ? extra.picks : [],
    quiet,
    now,
  })

  const loans = forecast.loans || []
  const targets = pq.rules.daily_targets || { bay: pq.rules.daily_cap || 15, mpg: 40 }
  return {
    biz,
    now,
    loading: dial.loading || work.loading || pq.loading || !extra.loaded,
    error: dial.error || work.error || pq.error || null,
    items,
    lists,
    groups,
    snoozes: extra.snoozes,
    quiet,
    drafts: extra.drafts,
    lead: freshLead(dialDue, now),
    hard: biz === 'mpg' ? [] : hardDates(loans, now),
    loansById: new Map(loans.map((l) => [l.id, l])),
    numbers: {
      bay: { done: bay.touchedToday, target: targets.bay },
      mpg: { done: mpg.touchedToday + extra.visits, target: targets.mpg },
    },
    themeLabel: themeForDay(new Date(now).getDay())?.label || null,
    rules: pq.rules,
    touchedToday: pq.touchedToday,
    forecast,
    work,
    dial,
    reload: () => {
      dial.reload()
      work.reload()
      pq.refresh()
      loadExtra()
    },
  }
}
```

If `useForecast()` doesn't expose `loans`, use the same source Workbench uses for its `loans` constant (`forecast.loans`, per Workbench.jsx); this mirrors it exactly.

- [ ] **Step 2: Build check**

Run: `npx vite build`
Expected: `✓ built` once Task 10 imports it (run again after Task 10 if the bundler drops the unused module).

- [ ] **Step 3: Commit**

```bash
git add src/lib/useTodayData.js
git commit -m "feat(today): useTodayData"
```

---

### Task 10: The Today page

**Files:**
- Create `src/components/today/QueueRow.jsx`, `src/components/today/RightColumn.jsx`
- Create `src/pages/Today.jsx`, `src/pages/Today.render.test.jsx`

- [ ] **Step 1: Write the failing render test** (`src/pages/Today.render.test.jsx`)

```jsx
// @vitest-environment jsdom
// Today: group labels in order, the top row styled as next up (moving down
// when it's done), saved-list filters, the right column, the outcome sheet.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let DATA
vi.mock('../lib/useTodayData', () => ({ useTodayData: () => DATA }))
vi.mock('../lib/useWorkbenchDay', () => ({ useWorkbenchDay: () => ({ saved: null, closeDay: async () => ({}) }) }))
vi.mock('../components/OutcomeSheet', () => ({ default: ({ person, onLogged, onClose }) => (
  <div data-outcome-sheet={person.id}>
    <button type="button" onClick={() => { onLogged({ summary: { tone: 'ok' } }); onClose() }}>Log it</button>
  </div>
) }))
vi.mock('../components/WorkLane', () => ({ default: () => null }))
vi.mock('../components/TodayAgenda', () => ({ default: () => <div data-agenda /> }))
vi.mock('../components/Dialer', () => ({ default: () => null }))
vi.mock('../pages/Workbench', () => ({ NewLeadBanner: () => null, HardDates: () => null, WrapSheet: () => null }))
vi.mock('../lib/snooze', async (orig) => ({ ...(await orig()), snoozeItem: vi.fn(async () => ({ count: 1 })) }))

const { queueItems } = await import('../lib/todayQueue')
const { default: Today } = await import('./Today')

const NOW = new Date('2026-12-10T10:00:00').getTime()
const call = (id, name, o = {}) => ({ id, book: 'bay', kind: 'attempt', step: 2, dueAt: NOW - 3600_000, label: 'Attempt 2', row: { name, phone: '7135550142', stage: 'Attempted' }, ...o })
const make = (o = {}) => {
  const lists = [
    { key: 'calls', items: [call('a', 'Ann First'), call('b', 'Ben Second')] },
    { key: 'files', items: [{ key: 'estimate:f', kind: 'estimate', book: 'bay', contactId: 'f', name: 'Fay File', title: 'Work estimate', why: '', late: false }] },
    { key: 'partners', items: [] },
  ]
  return {
    biz: 'all', now: NOW, loading: false, error: null,
    items: queueItems({ lists, drafts: [{ id: 'd1', business_id: 'bay', bot: 'crm', draft_type: 'email', to_name: 'Hank Handoff', created_at: new Date(NOW).toISOString() }], now: NOW }),
    lists, groups: [], snoozes: [], quiet: [{ contactId: 'q', name: 'Quinn Quiet', stage: 'Disclosed', daysSinceTouch: 6, limit: 3, over: 3 }],
    drafts: [{ id: 'd1' }], lead: null, hard: [], loansById: new Map(),
    numbers: { bay: { done: 6, target: 15 }, mpg: { done: 10, target: 40 } }, themeLabel: null,
    rules: {}, touchedToday: 6, forecast: { lines: [], loans: [] }, work: { workItems: [], pipeline: [], reload() {} }, dial: { rows: [], skipToday: async () => {} },
    reload: vi.fn(), ...o,
  }
}

let host
async function render(path = '/') {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<MemoryRouter initialEntries={[path]}><Today /></MemoryRouter>))
}
const groupLabels = () => [...host.querySelectorAll('[data-group]')].map((g) => g.getAttribute('data-group'))

beforeEach(() => {
  document.body.innerHTML = ''
  window.localStorage.clear()
  DATA = make()
})

describe('Today', () => {
  it('shows the groups in order with N left and the batch bar', async () => {
    await render()
    expect(groupLabels()).toEqual(['handed', 'today'])
    expect(host.querySelector('[data-left]').textContent).toBe('4 left')
    expect(host.querySelector('[data-batch-bar]')).not.toBeNull()
  })
  it('styles the top row as next up, and the style moves down when it is done', async () => {
    await render()
    expect(host.querySelector('[data-next-up]').getAttribute('data-next-up')).toBe('draft:d1')
    DATA = make({ items: DATA.items.filter((i) => i.key !== 'draft:d1') })
    await render()
    expect(host.querySelector('[data-next-up]').getAttribute('data-next-up')).toBe('contact:a')
  })
  it('Done on a call opens the outcome sheet and clears the row', async () => {
    DATA = make({ items: DATA.items.filter((i) => i.kind !== 'handoff') })
    await render()
    const row = host.querySelector('[data-row="contact:a"]')
    await act(async () => row.querySelector('[aria-label="Done"]').click())
    expect(host.querySelector('[data-outcome-sheet="a"]')).not.toBeNull()
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Log it').click())
    expect(host.querySelector('[data-row="contact:a"]')).toBeNull()
    expect(host.querySelector('[data-done-today]').textContent).toBe('1 done today')
  })
  it('a saved list filters the same queue', async () => {
    await render('/?list=files')
    expect([...host.querySelectorAll('[data-row]')].map((r) => r.getAttribute('data-row'))).toEqual(['estimate:f'])
  })
  it('draws the right column', async () => {
    await render()
    expect(host.querySelector('[data-numbers="bay"]').textContent).toContain('6 / 15')
    expect(host.querySelector('[data-going-quiet]').textContent).toContain('Quinn Quiet')
    expect(host.querySelector('[data-bot-block]').textContent).toContain('1 draft waiting')
    expect(host.querySelector('[data-agenda]')).not.toBeNull()
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/pages/Today.render.test.jsx`
Expected: FAIL, module not found.

- [ ] **Step 3: The row** (`src/components/today/QueueRow.jsx`)

```jsx
// One queue row (spec 2026-12-10 Today, section 4; visual notes). The top
// row of the batch is the night "next up" card. Phone rows swipe: right is
// Done, left is Tomorrow morning.
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { buttonClass } from '../ui/Button'
import { telHref } from '../../lib/phone'
import { callAttrs } from '../../lib/pendingCall'
import { openPerson } from '../../lib/openPerson'
import { SNOOZE_CHOICES, snoozeTag } from '../../lib/snooze'
import { swipeAction } from '../../lib/todayPace'

const DOT = { bay: 'var(--bay)', mpg: 'var(--mpg)' }
const round = 'grid h-[34px] w-[34px] place-items-center rounded-full border border-line2 bg-panel text-ink2 hover:bg-hoverbg'

function age(item, now) {
  const t = item.dueAt ?? item.at
  if (t == null) return { text: 'new', tone: 'warn' }
  const mins = Math.round((now - t) / 60_000)
  if (mins < 0) return { text: new Date(t).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }), tone: 'dim' }
  if (mins < 60) return { text: `${mins}m`, tone: item.group === 'overdue' ? 'neg' : 'dim' }
  const days = Math.floor(mins / 1440)
  return { text: days ? `${days}d` : `${Math.floor(mins / 60)}h`, tone: item.group === 'overdue' ? 'neg' : 'dim' }
}
const toneCls = { neg: 'text-neg-ink', warn: 'text-[color:var(--warn-ink)]', dim: 'text-dim' }

function SnoozeMenu({ onPick, night }) {
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  return (
    <div className="relative">
      <button type="button" aria-label="Snooze" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={night ? 'min-h-[40px] rounded-full border border-night-edge px-4 text-body font-semibold text-white' : round}>
        {night ? 'Snooze' : '◷'}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-20 mt-1 w-52 rounded-lg border border-line bg-panel p-1 text-[color:var(--text)] shadow-float">
          {SNOOZE_CHOICES.map((c) =>
            c.key === 'pick' && picking ? (
              <input
                key="date"
                type="date"
                aria-label="Snooze until"
                className="w-full rounded-md border border-line2 px-2 py-2 text-body"
                onChange={(e) => {
                  if (!e.target.value) return
                  setOpen(false)
                  setPicking(false)
                  onPick('pick', e.target.value)
                }}
              />
            ) : (
              <button
                key={c.key}
                type="button"
                role="menuitem"
                onClick={() => {
                  if (c.key === 'pick') return setPicking(true)
                  setOpen(false)
                  onPick(c.key)
                }}
                className="min-h-[40px] w-full rounded-md px-3 text-left text-body hover:bg-hoverbg"
              >
                {c.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  )
}

function PrimaryAction({ item, night }) {
  const cls = night ? 'inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-body font-semibold text-night' : `${buttonClass({ size: 'sm' })} min-h-[34px] rounded-full`
  if (item.kind === 'reply' && item.email) return <a href={`mailto:${item.email}`} className={cls}>Reply</a>
  if (item.kind === 'handoff') return <Link to={`/bayway/drafts?draft=${item.src.id}`} className={cls}>Review</Link>
  if (item.kind === 'file') return null
  if (!item.phone) return null
  return (
    <a href={telHref(item.phone)} {...callAttrs({ id: item.contactId, book: item.book, name: item.name })} className={cls}>
      Call
    </a>
  )
}

// onDone(item), onSnooze(item, choice, picked), onOpen(item) for files
export default function QueueRow({ item, next = false, context = null, now, onDone, onSnooze, onOpen, phone = false }) {
  const a = age(item, now)
  const start = useRef(null)
  const [dx, setDx] = useState(0)
  const swipe = phone
    ? {
        onPointerDown: (e) => (start.current = e.clientX),
        onPointerMove: (e) => start.current != null && setDx(e.clientX - start.current),
        onPointerUp: () => {
          const act = swipeAction(dx)
          start.current = null
          setDx(0)
          if (act === 'done') onDone(item)
          if (act === 'tomorrow') onSnooze(item, 'tomorrow')
        },
      }
    : {}
  const tag = snoozeTag(item.snoozeCount)
  const name = item.contactId ? (
    <button type="button" onClick={() => openPerson(item.contactId)} className={`truncate text-left font-semibold ${next ? 'text-white' : ''}`}>
      {item.name}
    </button>
  ) : (
    <span className="truncate font-semibold">{item.name}</span>
  )

  if (next) {
    return (
      <div data-row={item.key} data-next-up={item.key} className="m-3 flex flex-col gap-2 rounded-lg bg-night px-5 py-4 text-white" {...swipe}>
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 flex-none rounded-full" style={{ background: DOT[item.book] }} />
          <span className="text-lead">{name}</span>
        </div>
        <div className="text-body text-night-soft">{item.why}</div>
        {context && <div className="text-caption text-night-dim">{context}</div>}
        <div className="flex flex-wrap gap-2">
          <PrimaryAction item={item} night />
          {item.kind === 'file' && (
            <button type="button" onClick={() => onOpen(item)} className="min-h-[40px] rounded-full border border-night-edge px-4 text-body font-semibold text-white">
              Open
            </button>
          )}
          <button type="button" aria-label="Done" onClick={() => onDone(item)} className="min-h-[40px] rounded-full border border-night-edge px-4 text-body font-semibold text-white">
            Done
          </button>
          <SnoozeMenu night onPick={(c, p) => onSnooze(item, c, p)} />
        </div>
      </div>
    )
  }

  return (
    <div
      data-row={item.key}
      className="relative flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0"
      style={dx ? { transform: `translateX(${dx}px)`, background: dx > 0 ? 'var(--pos-ink)' : 'var(--warn-ink)' } : undefined}
      {...swipe}
    >
      <span className="h-2 w-2 flex-none rounded-full" style={{ background: DOT[item.book] }} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-body">
          {name}
          {tag && <span className="rounded-full bg-[color:var(--warn-bg)] px-2 text-micro font-semibold text-[color:var(--warn-ink)]">{tag}</span>}
        </div>
        <div className="truncate text-body text-muted">{item.why}</div>
      </div>
      <span className={`num flex-none text-caption ${toneCls[a.tone]}`}>{a.text}</span>
      <div className="flex flex-none items-center gap-1.5">
        <PrimaryAction item={item} />
        {item.kind === 'file' && (
          <button type="button" onClick={() => onOpen(item)} className={`${buttonClass({ variant: 'secondary', size: 'sm' })} min-h-[34px] rounded-full`}>
            Open
          </button>
        )}
        <button type="button" aria-label="Done" onClick={() => onDone(item)} className={round}>
          ✓
        </button>
        <SnoozeMenu onPick={(c, p) => onSnooze(item, c, p)} />
      </div>
    </div>
  )
}
```

- [ ] **Step 4: The right column** (`src/components/today/RightColumn.jsx`)

```jsx
// Today's right column (spec 2026-12-10 Today, section 8): numbers, Going
// quiet, Bot, Next meeting.
import { Link } from 'react-router-dom'
import TodayAgenda from '../TodayAgenda'
import { pace } from '../../lib/todayPace'
import { openPerson } from '../../lib/openPerson'

const INK = { bay: 'var(--bay)', mpg: 'var(--mpg)' }
const LABEL = { bay: 'Bayway calls', mpg: 'MPG outreach' }
const head = 'mb-2 text-micro font-semibold uppercase tracking-[.5px] text-dim'

export default function RightColumn({ numbers, quiet, drafts, now }) {
  return (
    <aside className="flex flex-col gap-4">
      <section className="cc-card rounded-card border border-line bg-panel p-4 shadow-card">
        <h2 className={head}>Today&apos;s numbers</h2>
        {['bay', 'mpg'].map((b) => {
          const p = pace(numbers[b].done, numbers[b].target, now)
          return (
            <div key={b} data-numbers={b} className="mt-2">
              <div className="flex justify-between text-body">
                <span>{LABEL[b]}</span>
                <span className="num">
                  {p.done} / {p.target}
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-[color:var(--line)]">
                <div className="h-1.5 rounded-full" style={{ width: `${p.pct}%`, background: INK[b] }} />
              </div>
              <div className={`mt-0.5 text-caption ${p.status === 'Behind' ? 'text-[color:var(--warn-ink)]' : 'text-pos-ink'}`}>{p.status}</div>
            </div>
          )
        })}
      </section>

      <section data-going-quiet className="cc-card rounded-card border border-line bg-panel p-4 shadow-card">
        <h2 className={head}>Going quiet</h2>
        {quiet.length === 0 && <div className="text-body text-muted">Nothing past its limit.</div>}
        <ul className="flex flex-col gap-1.5">
          {quiet.slice(0, 3).map((q) => (
            <li key={q.contactId} className="flex justify-between gap-2 rounded-md bg-neg-bg px-2 py-1.5 text-body">
              <button type="button" onClick={() => openPerson(q.contactId)} className="truncate text-left font-semibold">
                {q.name || '(no name)'}
              </button>
              <span className="num flex-none text-neg-ink">
                {q.daysSinceTouch} days / limit {q.limit}
              </span>
            </li>
          ))}
        </ul>
        {quiet.length > 3 && (
          <Link to="/?list=quiet" className="mt-2 inline-block text-body font-semibold text-link">
            All {quiet.length}
          </Link>
        )}
      </section>

      <section data-bot-block className="cc-card rounded-card border border-line bg-panel p-4 shadow-card">
        <h2 className={head}>Bot</h2>
        <Link to="/?list=drafts" className="text-body font-semibold text-link">
          {drafts.length} draft{drafts.length === 1 ? '' : 's'} waiting
        </Link>
      </section>

      <section className="cc-card rounded-card border border-line bg-panel p-4 shadow-card">
        <h2 className={head}>Next meeting</h2>
        <TodayAgenda bare />
      </section>
    </aside>
  )
}
```

The Duet plan adds the enrichment line ("Last night: 25 checked, 19 matched") to the Bot block.

- [ ] **Step 5: The page** (`src/pages/Today.jsx`)

```jsx
// Today (spec 2026-12-10 Today): one queue worked down to zero, in fixed
// groups and batches of 10, with the new-lead banner and hard dates above it
// and the day's numbers on the right. ?list=<key> filters to a saved list.
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useTodayData } from '../lib/useTodayData'
import { useWorkbenchDay } from '../lib/useWorkbenchDay'
import { GROUPS, SAVED_LISTS, visibleQueue } from '../lib/todayQueue'
import { resolveBatch, markDone, loadBatchState, saveBatchState } from '../lib/todayBatch'
import { snoozeItem } from '../lib/snooze'
import { nextUpModel } from '../lib/workNext'
import { saveWorkItem } from '../lib/workItems'
import { localDateKey } from '../lib/crmActions'
import { showToast } from '../components/Toaster'
import Button from '../components/ui/Button'
import { Loading, SkeletonRows } from '../components/ui/Skeleton'
import NewMenu from '../components/NewMenu'
import OutcomeSheet from '../components/OutcomeSheet'
import WorkLane from '../components/WorkLane'
import Dialer from '../components/Dialer'
import QueueRow from '../components/today/QueueRow'
import RightColumn from '../components/today/RightColumn'
import { NewLeadBanner, HardDates } from './Workbench'

const useIsPhone = () => {
  const q = '(max-width: 767px)'
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches)
  useEffect(() => {
    const m = window.matchMedia?.(q)
    if (!m) return undefined
    const on = () => setPhone(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return phone
}

export default function Today() {
  const data = useTodayData()
  const [params, setParams] = useSearchParams()
  const list = SAVED_LISTS.some((l) => l.key === params.get('list')) ? params.get('list') : null
  const phone = useIsPhone()
  const day = localDateKey(new Date(data.now))
  const [batchState, setBatchState] = useState(loadBatchState)
  const [outcome, setOutcome] = useState(null)
  const [openKey, setOpenKey] = useState(null)
  const [dialRun, setDialRun] = useState(null)
  const [lines, setLines] = useState([])

  const visible = useMemo(
    () => visibleQueue(data.items, { list, snoozes: data.snoozes, done: new Set(batchState?.day === day ? batchState.done : []), now: data.now }),
    [data.items, data.snoozes, list, batchState, day, data.now],
  )
  const r = resolveBatch(visible, batchState, day)
  useEffect(() => {
    if (JSON.stringify(r.state) !== JSON.stringify(batchState)) {
      setBatchState(r.state)
      saveBatchState(r.state)
    }
  })

  const finish = (item, line) => {
    const s = markDone(r.state, item.key)
    setBatchState(s)
    saveBatchState(s)
    if (line) setLines((l) => [...l, line])
    window.dispatchEvent(new Event('today:changed'))
  }

  const onDone = async (item) => {
    if (item.kind === 'call') return setOutcome(item)
    if (item.kind === 'file') {
      const { error } = await saveWorkItem(item.src, { status: 'done' })
      if (error) return showToast({ tone: 'error', text: `Couldn't save: ${error.message}` })
    }
    finish(item)
  }
  const onSnooze = async (item, choice, picked) => {
    const current = data.snoozes.find((s) => s.item_key === item.key) || null
    const res = await snoozeItem(item, choice, { picked, current })
    if (res.error) return showToast({ tone: 'error', text: `Couldn't snooze: ${res.error.message}` })
    window.dispatchEvent(new Event('today:changed'))
  }

  const morning = useWorkbenchDay({ lists: data.lists, ready: !data.loading, create: true, morning: null })
  const top = r.batch[0]
  const context = top ? nextUpModel(top.src)?.chips?.slice(0, 3).join(' · ') || null : null
  const dialable = r.batch.filter((i) => i.kind === 'call' && i.src?.row).map((i) => i.src)
  const d = new Date(data.now)

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-ui text-dim">{d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <h1 className="text-display font-semibold text-[color:var(--heading)]">{phone ? `Today · ${r.left} left` : 'Today'}</h1>
        </div>
        <NewMenu />
      </header>

      {phone && (
        <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Saved lists">
          {[{ key: null, label: 'All' }, ...SAVED_LISTS].map((l) => (
            <button
              key={l.key || 'all'}
              type="button"
              aria-pressed={list === l.key}
              onClick={() => setParams(l.key ? { list: l.key } : {})}
              className={`min-h-[36px] flex-none rounded-full border px-3 text-body font-semibold ${list === l.key ? 'border-[color:var(--heading)] bg-[color:var(--heading)] text-white' : 'border-line2 bg-panel text-ink2'}`}
            >
              {l.key === 'theme' && data.themeLabel ? data.themeLabel : l.label}
            </button>
          ))}
        </div>
      )}

      <NewLeadBanner lead={data.lead} now={data.now} onCall={() => data.lead && setDialRun({ items: [data.lead], start: 0 })} />
      <HardDates items={data.hard} loansById={data.loansById} />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <section className="cc-card overflow-hidden rounded-card border border-line bg-panel shadow-card" aria-label="Queue">
          <div className="flex flex-wrap items-center gap-3 bg-panel2 px-4 py-3">
            <span data-left className="text-lead font-semibold">{r.left} left</span>
            <span data-done-today className="text-body text-dim">{r.doneCount} done today</span>
            <div data-batch-bar className="h-1.5 min-w-[120px] flex-1 rounded-full bg-[color:var(--line)]">
              <div
                className="h-1.5 rounded-full bg-[color:var(--heading)]"
                style={{ width: `${r.batch.length + r.doneCount ? Math.round((r.doneCount / (r.batch.length + r.doneCount)) * 100) : 0}%` }}
              />
            </div>
            {dialable.length > 0 && (
              <button type="button" onClick={() => setDialRun({ items: dialable, start: 0 })} className="text-body font-semibold text-[color:var(--chrome)]">
                {list ? 'Power dial these' : 'Power dial the calls'}
              </button>
            )}
          </div>

          {data.loading ? (
            <Loading label="Loading your queue">
              <SkeletonRows rows={6} className="p-4" />
            </Loading>
          ) : r.batch.length === 0 ? (
            <div className="px-4 py-10 text-center text-ui text-muted">Nothing left. Nice work.</div>
          ) : (
            <>
              {r.n > 1 && <div className="px-4 pt-3 text-micro font-semibold uppercase tracking-[.5px] text-dim">Batch {r.n}</div>}
              {GROUPS.map((g) => {
                const rows = r.batch.filter((i) => i.group === g.key)
                if (!rows.length) return null
                return (
                  <div key={g.key} data-group={g.key}>
                    <div className={`px-4 pt-3 text-micro font-semibold uppercase tracking-[.5px] ${g.key === 'overdue' ? 'text-neg-ink' : 'text-dim'}`}>{g.label}</div>
                    {rows.map((item) => (
                      <QueueRow
                        key={item.key}
                        item={item}
                        next={item.key === top.key}
                        context={item.key === top.key ? context : null}
                        now={data.now}
                        phone={phone}
                        onDone={onDone}
                        onSnooze={onSnooze}
                        onOpen={(it) => setOpenKey(it.src.key)}
                      />
                    ))}
                  </div>
                )
              })}
            </>
          )}
          {lines.length > 0 && (
            <div className="border-t border-line px-4 py-3 text-body text-muted">
              {lines.map((l) => (
                <div key={l}>{l}</div>
              ))}
            </div>
          )}
          {phone && <div className="px-4 pb-3 text-caption text-dim">Swipe right when done. Swipe left to push to tomorrow.</div>}
        </section>

        <RightColumn numbers={data.numbers} quiet={data.quiet} drafts={data.drafts} now={data.now} />
      </div>

      {outcome && (
        <OutcomeSheet
          person={{ id: outcome.contactId, name: outcome.name, biz: outcome.book, stage: outcome.src?.row?.stage || null }}
          onCadence={!!outcome.cadence}
          attempt={outcome.attempt}
          onClose={() => setOutcome(null)}
          onLogged={({ line } = {}) => finish(outcome, line)}
        />
      )}
      <WorkLane sheetOnly groups={data.groups} openKey={openKey} onOpenKey={setOpenKey} onChanged={data.work.reload} />
      {dialRun && (
        <Dialer
          items={dialRun.items}
          start={dialRun.start}
          skipToday={data.dial.skipToday}
          onClose={() => {
            setDialRun(null)
            data.reload()
          }}
        />
      )}
      {morning.saved?.closed_at && <div className="text-caption text-dim">Day closed.</div>}
    </div>
  )
}
```

Today keeps the end-of-day wrap through `useWorkbenchDay`. The **Wrap up the day** button, `WrapSheet` and the keyboard shortcuts come over in Step 6.

- [ ] **Step 6: Wrap-up and shortcuts**

In `Today.jsx`:
- Import `WrapSheet` from `./Workbench`, plus `buildWrap`, `movedToday` and `wrapDue` from `../lib/dayWrap`.
- Add a header button, the same as Workbench's: variant primary when `wrapDue(data.lists, data.now)` and the day isn't closed, else secondary; label "Wrap up the day" or "Day closed".
- Build `wrapModel` exactly as Workbench does. Swap in:
  - `data.lists` for `lists`
  - `data.touchedToday` for `callsLogged`
  - `r.doneCount` for `filesDone`
  - `data.hard.length` for `hardOpen`
  - `null` for `gapNow`
- Render `<WrapSheet …>` with `morning.closeDay`, copying Workbench's `onCloseDay` handler.

Add the Workbench v2 shortcuts on the top row: Shift+D Done, Shift+S Snooze tomorrow. Use the same guard as Workbench's `useEffect` (not while typing or with a dialog open).

```jsx
  useEffect(() => {
    const onKey = (e) => {
      if (!top || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('[role="dialog"]')) return
      const k = e.key.toLowerCase()
      if (e.shiftKey && k === 'd') onDone(top)
      else if (e.shiftKey && k === 's') onSnooze(top, 'tomorrow')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
```

- [ ] **Step 7: Run and see it pass**

Run: `npx vitest run src/pages/Today.render.test.jsx src/designSystem.test.js`
Expected: PASS. If `NewMenu` needs providers the test doesn't have, mock it in the test (`vi.mock('../components/NewMenu', () => ({ default: () => null }))`).

- [ ] **Step 8: Commit**

```bash
git add src/components/today src/pages/Today.jsx src/pages/Today.render.test.jsx
git commit -m "feat(today): the Today page"
```

---

### Task 11: Routes, saved lists and the Month tab

**Files:** Modify `src/App.jsx`, `src/components/Sidebar.jsx`, `src/components/Sidebar.render.test.jsx`, `src/pages/Overview.jsx`, `src/components/OverviewTop.jsx`, `src/components/WeeklyFocusCard.jsx`

- [ ] **Step 1: Write the failing sidebar test** (append to `src/components/Sidebar.render.test.jsx`, reusing its render helper)

```jsx
describe('saved lists are Today filters', () => {
  it('links each saved list to /?list=', async () => {
    await render(<Sidebar />, '/')
    const saved = host.querySelector('[aria-label="Saved lists"]')
    expect([...saved.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual([
      '/?list=calls', '/?list=files', '/?list=partners', '/?list=theme', '/?list=quiet', '/?list=past_clients', '/?list=drafts',
    ])
  })
  it('marks the open list, not Today, when a filter is on', async () => {
    await render(<Sidebar />, '/?list=files')
    expect(host.querySelector('a[href="/?list=files"]').getAttribute('aria-current')).toBe('page')
    expect(host.querySelector('a[href="/"]').getAttribute('aria-current')).toBeNull()
  })
})
```

`render(ui, path)` is the file's existing helper. The Saved group must have `aria-label="Saved lists"` (the navigation plan's markup); add it if it isn't there.

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/components/Sidebar.render.test.jsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/components/Sidebar.jsx`:
- Import `useLocation` (if not already) and `themeForDay` from `../lib/dialThemes`.
- Replace `SAVED` with:

```jsx
const SAVED = [
  { to: '/?list=calls', list: 'calls', icon: 'phone', label: 'Calls' },
  { to: '/?list=files', list: 'files', icon: 'doc', label: 'Files' },
  { to: '/?list=partners', list: 'partners', icon: 'users', label: 'Partners' },
  { to: '/?list=theme', list: 'theme', icon: 'star', label: "Today's theme" },
  { to: '/?list=quiet', list: 'quiet', icon: 'clock', label: 'Going quiet' },
  { to: '/?list=past_clients', list: 'past_clients', icon: 'star', label: 'Past clients' },
  { to: '/?list=drafts', list: 'drafts', icon: 'doc', label: 'Drafts' },
]
```

- In `Sidebar()`, read `const { pathname, search } = useLocation()` and `const listParam = new URLSearchParams(search).get('list')`.
- Change `renderItem`'s `on` to:

```jsx
      on={it.list ? pathname === '/' && listParam === it.list : it.to === '/' ? pathname === '/' && !listParam : it.on.test(pathname)}
```

- Give the theme item today's label: `{it.list === 'theme' ? themeForDay(new Date().getDay())?.label || it.label : it.label}`.
- `canVisit(role, '/?list=…')`: the assistant can't visit `/`, so `allowed(SAVED)` already drops these for her. Keep her Workbench link: add `{ to: '/workbench', icon: 'bench', label: 'Workbench', on: /^\/workbench/ }` to her list in the navigation plan's assistant branch, if it isn't already there.
- Every icon used (`phone`, `doc`, `users`, `star`, `clock`) already exists in `Icon.jsx`.

`src/App.jsx`:
- Add `const Today = lazyPage(() => import('./pages/Today'))`.
- Change `<Route path="/" element={<Overview />} />` to `<Route path="/" element={<Today />} />`.
- Add `['/reports/month', 'Month']` as the **first** entry of `REPORT_TABS`.
- Inside the Reports `SectionTabs` route add `<Route path="/reports/month" element={<Overview />} />`.

`src/pages/Overview.jsx`: change `<Link to="/workbench"` to `<Link to="/"`, and its label "Open Workbench" (or whatever the link reads) to "Open Today".

`src/components/OverviewTop.jsx`: change `to="/workbench?list=calls"` to `to="/?list=calls"`, and `` to={`/workbench?list=${l.key}`} `` to `` to={`/?list=${l.key}`} ``.

`src/components/WeeklyFocusCard.jsx`: change `to="/workbench"` to `to="/"`.

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run src/components/Sidebar.render.test.jsx src/components/Layout.nav.render.test.jsx src/pages/Overview`
Expected: PASS. Update any Overview render test that asserted a `/workbench` href to the new `/` or `/?list=` href.

- [ ] **Step 5: Commit**

```bash
git add src/App.jsx src/components/Sidebar.jsx src/components/Sidebar.render.test.jsx src/pages/Overview.jsx src/components/OverviewTop.jsx src/components/WeeklyFocusCard.jsx
git commit -m "feat(today): Today at /, saved lists as filters, Overview to Reports > Month"
```

---

### Task 12: Full check

- [ ] **Step 1:** `npx vitest run` → all PASS.
- [ ] **Step 2:** `npx vite build` → `✓ built`.
- [ ] **Step 3:** Demo check (`npx vite`):
  - `/` shows Today with groups, the night top row and the right column.
  - `/?list=files` filters.
  - Reports opens on **Month** with Overview's cards.
  - Phone width shows the list chips and the swipe hint.
- [ ] **Step 4:** After merge:
  1. Apply 0089.
  2. Work a few rows live: Done on a call (outcome sheet), Snooze Tomorrow on a file (check its work item shows waiting), the fifth-try stop on a test lead (check the FUB tag Nurture).
  3. Check the batch rolls to Batch 2.
