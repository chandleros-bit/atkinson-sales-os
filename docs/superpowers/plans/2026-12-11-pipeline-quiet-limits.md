# Pipeline: next-action sort and quiet limits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Per-stage quiet limits (days without a human touch), cards sorted overdue → due today → nothing scheduled → future, quiet cards tinted red, Arive Processing / Clear to Close / Funded this month as Closing columns on the Bayway board under Lead / In process / Closing group headers, Nurture off the board as its own list, tappable phone numbers, and a Settings editor for the limits.

**Architecture:** Pure logic in `src/lib` (new `quiet.js`, `closingColumns.js`, `boardGroups.js`; changes to `cardHealth.js` and `priorityQueue.js`), each with unit tests. `Pipeline.jsx` merges the touch columns it lacks from `usePriorityQueue().signals` (the `v_lead_signals` rows), adds the Arive loans from `fetchLoanBundle()`, and renders group headers and loan cards. A migration seeds `quiet_days_by_stage` in `settings.priority_rules`. A new `QuietLimits` card on Settings edits it.

**Spec:** `docs/superpowers/specs/2026-12-10-pipeline-quiet-limits-design.md` (visual notes included). Style: `docs/superpowers/specs/2026-12-11-relate-restyle-design.md`. Needs the navigation plan merged (not for code, only so Settings and the board are where the specs say).

**Decisions made while planning (in addition to the spec):**
- **Speed to lead stays first.** The existing sort puts new, uncalled leads at the top (late before fresh). The spec's four levels apply after that: overdue, due today, nothing scheduled, future (scheduled and on-cadence). Stuck no longer changes the order.
- **Next-action colors** follow the spec by changing `NEXT_TONE`: overdue red, due today green, nothing scheduled amber, scheduled grey. The existing pills are the indicator; no new arrow icons.
- **What counts as a touch:** `humanTouchAt()` (calls, notes, appointments, inbound calls, plus the CRM's last activity when that rule is on), the stage date (`stage_since`, any stage move), and `last_email_at` once the Replies plan adds it. A completed task isn't in `v_lead_signals` today, so it doesn't reset the clock yet; that's noted in the spec's open items.
- **Never touched:** a lead with no touch at all is measured from `crm_created_at`.
- **One card per borrower.** When an Arive loan in a Closing column matches a contact on the board (`loans.contact_id`), the contact's Sales OS card is hidden: the Arive stage is further along.
- **Nurture** leaves every view (List, Board, By stage). A **Nurture (N)** button in the toolbar flips the views to show only Nurture leads.

**Tech Stack:** React 18, Vite, Tailwind (locked scale), Supabase JS, Postgres migration, Vitest (+ jsdom render tests).

---

## Files

- **Modify** `src/lib/priorityQueue.js` (+ `priorityQueue.test.js`): `DEFAULT_RULES.quiet_days_by_stage`.
- **Create** `src/lib/quiet.js` + `src/lib/quiet.test.js`: `quietLimitFor`, `lastTouchAt`, `quietFor`, `quietDeals`, `withSignals`.
- **Create** `supabase/migrations/0084_quiet_days_by_stage.sql` + `src/lib/quietMigration.test.js`.
- **Modify** `src/lib/cardHealth.js` (+ `cardHealth.test.js`): quiet in health, new rank, tones, pills, summary.
- **Create** `src/lib/closingColumns.js` + `closingColumns.test.js`.
- **Create** `src/lib/boardGroups.js` + `boardGroups.test.js`.
- **Modify** `src/pages/Pipeline.jsx` (+ `Pipeline.render.test.jsx`): signals merge, loans, groups, loan cards, quiet tint, `tel:` links, Nurture list.
- **Create** `src/components/QuietLimits.jsx` + `QuietLimits.render.test.jsx`; **Modify** `src/pages/Settings.jsx`.

Commands: `npx vitest run <path>`, `npx vitest run`, `npx vite build`.

---

### Task 1: Default quiet limits

**Files:** Modify `src/lib/priorityQueue.js`, `src/lib/priorityQueue.test.js`

- [ ] **Step 1: Write the failing test** (append to `src/lib/priorityQueue.test.js`)

```js
describe('quiet_days_by_stage defaults', () => {
  it('has the approved limits for both books', () => {
    expect(DEFAULT_RULES.quiet_days_by_stage).toEqual({
      'New Lead': 1,
      Attempted: 2,
      'Contacted/Working': 5,
      'Application/Estimate Sent': 3,
      'Application Received': 5,
      'Pre-Approved': 8,
      Disclosed: 3,
      Processing: 5,
      'Clear to Close': 2,
      'Nurture / Credit Repair': 30,
      'Not Contacted': 2,
      'Initial Lead Follow Up': 2,
      Open: 3,
      Submitted: 5,
      Approved: 7,
    })
  })
  it('falls back to quiet_days (7)', () => {
    expect(DEFAULT_RULES.quiet_days).toBe(7)
  })
})
```

(If `DEFAULT_RULES` isn't already imported at the top of the test file, add it to the existing import from `./priorityQueue`.)

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/priorityQueue.test.js`
Expected: FAIL, `quiet_days_by_stage` is undefined.

- [ ] **Step 3: Implement** (in `src/lib/priorityQueue.js`, inside `DEFAULT_RULES`, right after `stuck_days_by_stage: { ... },`)

```js
  // Days without a human touch before a deal is "quiet" (spec 2026-12-10
  // pipeline quiet limits): the card turns red and the deal joins Going
  // quiet. Stages not listed use quiet_days; null = never quiet. Closing
  // stages (Processing, Clear to Close) are the board's Arive columns.
  // Mirrored into settings by migration 0084.
  quiet_days_by_stage: {
    'New Lead': 1,
    Attempted: 2,
    'Contacted/Working': 5,
    'Application/Estimate Sent': 3,
    'Application Received': 5,
    'Pre-Approved': 8,
    Disclosed: 3,
    Processing: 5,
    'Clear to Close': 2,
    'Nurture / Credit Repair': 30,
    'Not Contacted': 2,
    'Initial Lead Follow Up': 2,
    Open: 3,
    Submitted: 5,
    Approved: 7,
  },
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/priorityQueue.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/priorityQueue.js src/lib/priorityQueue.test.js
git commit -m "feat(pipeline): default quiet limits per stage"
```

---

### Task 2: `quiet.js`

**Files:** Create `src/lib/quiet.js`, `src/lib/quiet.test.js`

- [ ] **Step 1: Write the failing tests** (`src/lib/quiet.test.js`)

```js
import { describe, it, expect } from 'vitest'
import { quietLimitFor, lastTouchAt, quietFor, quietDeals, withSignals } from './quiet'
import { DEFAULT_RULES } from './priorityQueue'

// Local times, as in cardHealth.test.js. 2026-12-10 is a Thursday.
const NOW = new Date('2026-12-10T09:00:00').getTime()
const daysAgo = (n) => {
  const d = new Date(NOW)
  d.setDate(d.getDate() - n)
  return d.toISOString()
}
const rules = DEFAULT_RULES
const row = (o = {}) => ({ id: 'x', business_id: 'bay', stage: 'Application Received', ...o })

describe('quietLimitFor', () => {
  it('uses the stage limit', () => {
    expect(quietLimitFor('Pre-Approved', rules)).toBe(8)
    expect(quietLimitFor('Open', rules)).toBe(3)
  })
  it('falls back to quiet_days for unknown stages', () => {
    expect(quietLimitFor('Something new', rules)).toBe(7)
  })
  it('honors null as never', () => {
    expect(quietLimitFor('Pre-Approved', { ...rules, quiet_days_by_stage: { 'Pre-Approved': null } })).toBeNull()
  })
})

describe('lastTouchAt', () => {
  it('takes the latest of calls, notes, the stage move and email', () => {
    const r = row({ last_outbound_at: daysAgo(6), last_inbound_at: daysAgo(9), stage_since: daysAgo(4), last_email_at: daysAgo(2) })
    expect(lastTouchAt(r, rules)).toBe(daysAgo(2))
  })
  it('is null with nothing at all', () => {
    expect(lastTouchAt(row(), rules)).toBeNull()
  })
})

describe('quietFor', () => {
  it('flags a deal past its stage limit', () => {
    const q = quietFor(row({ last_outbound_at: daysAgo(6) }), rules, NOW)
    expect(q).toEqual({ daysSinceTouch: 6, limit: 5, over: 1, text: 'Quiet 6d / limit 5' })
  })
  it('is quiet-free at the limit itself', () => {
    expect(quietFor(row({ last_outbound_at: daysAgo(5) }), rules, NOW)).toBeNull()
  })
  it('measures a never-touched lead from when it arrived', () => {
    const q = quietFor(row({ stage: 'New Lead', crm_created_at: daysAgo(3) }), rules, NOW)
    expect(q.daysSinceTouch).toBe(3)
    expect(q.over).toBe(2)
  })
  it('a stage move resets the clock', () => {
    expect(quietFor(row({ last_outbound_at: daysAgo(20), stage_since: daysAgo(1) }), rules, NOW)).toBeNull()
  })
  it('never for lost leads or null limits', () => {
    expect(quietFor(row({ stage: 'Lost', last_outbound_at: daysAgo(90) }), rules, NOW)).toBeNull()
    expect(quietFor(row({ last_outbound_at: daysAgo(90) }), { ...rules, quiet_days_by_stage: { 'Application Received': null } }, NOW)).toBeNull()
  })
  it('works for MPG stages', () => {
    expect(quietFor(row({ business_id: 'mpg', stage: 'Open', last_outbound_at: daysAgo(4) }), rules, NOW).limit).toBe(3)
  })
})

describe('quietDeals', () => {
  it('lists quiet deals, most days over the limit first', () => {
    const rows = [
      row({ id: 'a', last_outbound_at: daysAgo(6) }),
      row({ id: 'b', stage: 'Clear to Close', last_outbound_at: daysAgo(9) }),
      row({ id: 'c', last_outbound_at: daysAgo(1) }),
    ]
    expect(quietDeals(rows, rules, NOW)).toEqual([
      { contactId: 'b', biz: 'bay', stage: 'Clear to Close', daysSinceTouch: 9, limit: 2, over: 7 },
      { contactId: 'a', biz: 'bay', stage: 'Application Received', daysSinceTouch: 6, limit: 5, over: 1 },
    ])
  })
})

describe('withSignals', () => {
  it('adds the touch columns from v_lead_signals by id', () => {
    const rows = [{ id: 'a', stage: 'Open' }, { id: 'b', stage: 'Open' }]
    const signals = [{ id: 'a', last_outbound_at: 'x', last_inbound_at: 'y', crm_last_activity_at: 'z', last_email_at: 'e' }]
    expect(withSignals(rows, signals)).toEqual([
      { id: 'a', stage: 'Open', last_outbound_at: 'x', last_inbound_at: 'y', crm_last_activity_at: 'z', last_email_at: 'e' },
      { id: 'b', stage: 'Open' },
    ])
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/quiet.test.js`
Expected: FAIL, cannot resolve `./quiet`.

- [ ] **Step 3: Implement** (`src/lib/quiet.js`)

```js
// Quiet deals: days since the last human touch past the stage's limit
// (spec 2026-12-10 pipeline quiet limits). Pure, no React, no I/O.
// "Stuck" (days in a stage, cardHealth.stuckFor) is a different question and
// stays as it is.
import { calendarDaysSince, humanTouchAt } from './priorityQueue'
import { isLostStage } from './pipeline'

const ms = (iso) => (iso ? new Date(iso).getTime() : NaN)
const later = (a, b) => (!a ? b || null : !b ? a : ms(a) >= ms(b) ? a : b)

// Days before a deal in this stage is quiet; null = never.
export function quietLimitFor(stage, rules) {
  const by = rules?.quiet_days_by_stage || {}
  return Object.prototype.hasOwnProperty.call(by, stage) ? by[stage] : rules?.quiet_days ?? null
}

// The latest touch: logged calls / notes / inbound (humanTouchAt), a stage
// move (stage_since) and, once the Replies plan ships, an email either way.
export function lastTouchAt(row, rules) {
  return later(later(humanTouchAt(row, rules), row.stage_since || null), row.last_email_at || null)
}

// { daysSinceTouch, limit, over, text } or null.
export function quietFor(row, rules, now = Date.now()) {
  if (!row || isLostStage(row.stage)) return null
  const limit = quietLimitFor(row.stage, rules)
  if (limit == null) return null
  const since = lastTouchAt(row, rules) || row.crm_created_at || null
  const days = calendarDaysSince(since, now)
  if (days == null || days <= limit) return null
  return { daysSinceTouch: days, limit, over: days - limit, text: `Quiet ${days}d / limit ${limit}` }
}

// Every quiet deal, most days over first (Going quiet, the Duet routine).
export function quietDeals(rows, rules, now = Date.now()) {
  const out = []
  for (const r of rows || []) {
    const q = quietFor(r, rules, now)
    if (q) out.push({ contactId: r.id, biz: r.business_id, stage: r.stage, daysSinceTouch: q.daysSinceTouch, limit: q.limit, over: q.over })
  }
  return out.sort((a, b) => b.over - a.over)
}

// Board rows (v_active_pipeline, v_mpg_contacts) don't carry the touch
// columns; v_lead_signals does. Merge them in by contact id.
const TOUCH_KEYS = ['last_outbound_at', 'last_inbound_at', 'crm_last_activity_at', 'last_email_at']
export function withSignals(rows, signals) {
  const byId = new Map((signals || []).map((s) => [s.id, s]))
  return (rows || []).map((r) => {
    const s = byId.get(r.id)
    if (!s) return r
    const add = {}
    for (const k of TOUCH_KEYS) if (s[k] !== undefined) add[k] = s[k]
    return { ...r, ...add }
  })
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/quiet.test.js`
Expected: PASS. If `calendarDaysSince` counts differently than this test assumes around midnight, keep the fixture times at 09:00 local as above; don't change the helper.

- [ ] **Step 5: Commit**

```bash
git add src/lib/quiet.js src/lib/quiet.test.js
git commit -m "feat(pipeline): quiet.js (quiet limits, Going quiet list, touch merge)"
```

---

### Task 3: Migration 0084

**Files:** Create `supabase/migrations/0084_quiet_days_by_stage.sql`, `src/lib/quietMigration.test.js`

- [ ] **Step 1: Write the failing test** (`src/lib/quietMigration.test.js`)

```js
// The migration seeds the same limits as DEFAULT_RULES, and only when the
// key is missing (never over an edited value).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { DEFAULT_RULES } from './priorityQueue'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0084_quiet_days_by_stage.sql', import.meta.url)), 'utf8')

describe('migration 0084', () => {
  it('seeds DEFAULT_RULES.quiet_days_by_stage', () => {
    const pairs = Object.fromEntries([...sql.matchAll(/'([^']+)',\s*(\d+|null)/g)].map(([, k, v]) => [k, v === 'null' ? null : Number(v)]))
    expect(pairs).toEqual(DEFAULT_RULES.quiet_days_by_stage)
  })
  it('only adds the key when missing', () => {
    expect(sql).toMatch(/not \(value \? 'quiet_days_by_stage'\)/)
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/quietMigration.test.js`
Expected: FAIL, file not found.

- [ ] **Step 3: Write the migration** (`supabase/migrations/0084_quiet_days_by_stage.sql`)

```sql
-- Quiet limits (spec 2026-12-10 pipeline quiet limits): days without a human
-- touch before a deal is quiet. Mirrors DEFAULT_RULES.quiet_days_by_stage in
-- src/lib/priorityQueue.js. Only adds the key; never overwrites a value
-- Chandler has edited in Settings.
update settings
set value = value || jsonb_build_object('quiet_days_by_stage', jsonb_build_object(
  'New Lead', 1,
  'Attempted', 2,
  'Contacted/Working', 5,
  'Application/Estimate Sent', 3,
  'Application Received', 5,
  'Pre-Approved', 8,
  'Disclosed', 3,
  'Processing', 5,
  'Clear to Close', 2,
  'Nurture / Credit Repair', 30,
  'Not Contacted', 2,
  'Initial Lead Follow Up', 2,
  'Open', 3,
  'Submitted', 5,
  'Approved', 7
))
where key = 'priority_rules'
  and not (value ? 'quiet_days_by_stage');
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/quietMigration.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0084_quiet_days_by_stage.sql src/lib/quietMigration.test.js
git commit -m "feat(pipeline): migration 0084 seeds quiet limits"
```

Apply it to the live project after merge with the usual migration step (`supabase db push`, or the Supabase SQL editor), as with 0081 to 0083.

---

### Task 4: Quiet and the new order in cardHealth

**Files:** Modify `src/lib/cardHealth.js`, `src/lib/cardHealth.test.js`

- [ ] **Step 1: Update and add tests** (in `src/lib/cardHealth.test.js`)

Replace the `'ranks overdue, stuck, none, today, scheduled'` test and the `'summarises a column'` test with:

```js
  it('ranks overdue, due today, nothing scheduled, then future (spec 2026-12-10)', () => {
    const ids = sortByHealth([scheduled, today, none, stuck, overdue], rules, NOW).map((r) => r.id)
    expect(ids.slice(0, 3)).toEqual(['overdue', 'today', 'none'])
    // stuck has a future task: it sorts with the scheduled ones now.
    expect(ids.slice(3).sort()).toEqual(['scheduled', 'stuck'])
  })
  it('summarises a column with overdue and quiet counts', () => {
    const quiet = row({ id: 'quiet', last_outbound_at: daysAgo(9) })
    expect(columnSummary([overdue, quiet, none], rules, NOW)).toBe('1 overdue · 1 quiet')
    expect(columnSummary([scheduled], rules, NOW)).toBe('')
  })
```

(`stuck` and `scheduled` share the "future" rank; their order inside it is the existing oldest-touch-first tie-break, which the `'keeps oldest-touch-first inside a rank'` test already covers.)

Append:

```js
describe('quiet in health', () => {
  it('cardHealth carries quiet', () => {
    const h = cardHealth(row({ last_outbound_at: daysAgo(9) }), rules, NOW)
    expect(h.quiet).toEqual({ daysSinceTouch: 9, limit: 5, over: 4, text: 'Quiet 9d / limit 5' })
  })
  it('shows a quiet pill in place of a stuck one', () => {
    const h = cardHealth(row({ last_outbound_at: daysAgo(9), stage_since: daysAgo(30), open_task_count: 1, oldest_open_due_at: daysAgo(-2) }), rules, NOW)
    const keys = healthPills(h).map((p) => p.key)
    expect(keys).toContain('quiet')
    expect(keys).not.toContain('stuck')
  })
  it('colors the next step: overdue red, today green, none amber, scheduled grey', () => {
    const tone = (r) => healthPills(cardHealth(r, rules, NOW)).find((p) => ['overdue', 'today', 'none', 'scheduled'].includes(p.key)).tone
    expect(tone(row({ open_task_count: 1, oldest_open_due_at: daysAgo(2), last_outbound_at: daysAgo(0) }))).toBe('neg')
    expect(tone(row({ open_task_count: 1, oldest_open_due_at: daysAgo(0, '15:00:00'), last_outbound_at: daysAgo(0) }))).toBe('pos')
    expect(tone(row({ last_outbound_at: daysAgo(0) }))).toBe('warn')
    expect(tone(row({ open_task_count: 1, oldest_open_due_at: daysAgo(-2), last_outbound_at: daysAgo(0) }))).toBe('neutral')
  })
})
```

Note `row()` in this file has `stage: 'Contacted/Working'` (limit 5). Any existing `healthPills` test that expects a `stuck` pill on a row with no touch columns will now get `quiet` instead (no touch means quiet once `crm_created_at` is old, and with no `crm_created_at` the row is never quiet). If one fails that way, give that fixture a recent `last_outbound_at` so it tests stuck alone, as the test intends.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/lib/cardHealth.test.js`
Expected: the new and replaced tests FAIL.

- [ ] **Step 3: Implement** (in `src/lib/cardHealth.js`)

Add the import:

```js
import { quietFor } from './quiet'
```

In `cardHealth()`, add `quiet` to the returned object:

```js
    quiet: quietFor(row, rules, now),
```

Replace `NEXT_TONE`, the stuck line in `healthPills`, `NEXT_RANK` / `healthRank`, and `columnSummary`:

```js
// Next-step colors (spec 2026-12-10): late red, due today green, nothing
// scheduled amber (the deals likeliest to slip), future grey.
const NEXT_TONE = { overdue: 'neg', today: 'pos', none: 'warn', scheduled: 'neutral', cadence: 'neutral' }
```

```js
  if (h.quiet) pills.push({ key: 'quiet', tone: 'neg', text: h.quiet.text })
  else if (h.stuck) pills.push({ key: 'stuck', tone: 'neg', text: h.stuck.text })
```

```js
// Smaller sorts first (spec 2026-12-10): uncalled new leads (late, then
// fresh), then overdue, due today, nothing scheduled, then the future
// (scheduled or on the call cadence). Quiet tints the card; it doesn't move it.
const NEXT_RANK = { overdue: 0, today: 1, none: 2, scheduled: 3, cadence: 3, parked: 5 }
export function healthRank(h) {
  if (h.speed) return h.speed.late ? -2 : -1
  return NEXT_RANK[h.next.state]
}
```

```js
// "4 overdue · 2 quiet" for a column header; '' when nothing needs saying.
export function columnSummary(cards, rules, now = Date.now()) {
  let overdue = 0
  let quiet = 0
  for (const r of cards) {
    const h = cardHealth(r, rules, now)
    if (h.next.state === 'overdue') overdue += 1
    if (h.quiet) quiet += 1
  }
  return [overdue && `${overdue} overdue`, quiet && `${quiet} quiet`].filter(Boolean).join(' · ')
}
```

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run src/lib/cardHealth.test.js src/lib/pipelineView.test.js`
Expected: PASS. `pipelineView` uses `sortByHealth` for the "Most urgent" sort; fix any of its fixtures the same way as above if one depended on the old stuck rank.

- [ ] **Step 5: Commit**

```bash
git add src/lib/cardHealth.js src/lib/cardHealth.test.js src/lib/pipelineView.test.js
git commit -m "feat(pipeline): quiet in card health, overdue > today > none > future"
```

---

### Task 5: Closing columns from Arive

**Files:** Create `src/lib/closingColumns.js`, `src/lib/closingColumns.test.js`

- [ ] **Step 1: Write the failing tests**

```js
import { describe, it, expect } from 'vitest'
import { closingColumns, withoutClosingContacts } from './closingColumns'

const NOW = new Date('2026-12-10T09:00:00').getTime()
const loan = (o) => ({ id: o.id, business_id: 'bay', borrower_name: o.id, amount: 300000, stage: 'Loan Setup', stage_group: 'processing', contact_id: null, funded_on: null, firm_closing_on: null, scenario_auto: false, scenario_override: null, ...o })

describe('closingColumns', () => {
  it('puts Arive loans in Processing, Clear to Close and Funded this month', () => {
    const cols = closingColumns(
      [
        loan({ id: 'p1', stage_group: 'processing', stage: 'Submitted to UW', firm_closing_on: '2026-12-20' }),
        loan({ id: 'p2', stage_group: 'processing', firm_closing_on: '2026-12-15' }),
        loan({ id: 'c1', stage_group: 'closing', stage: 'Clear To Close' }),
        loan({ id: 'f1', stage_group: 'funded', funded_on: '2026-12-03' }),
        loan({ id: 'f0', stage_group: 'funded', funded_on: '2026-11-28' }),
        loan({ id: 'pr', stage_group: 'prospect', stage: 'App Intake' }),
        loan({ id: 'sc', stage_group: 'processing', scenario_auto: true }),
      ],
      NOW,
    )
    expect(cols.map((c) => c.stage)).toEqual(['Processing', 'Clear to Close', 'Funded this month'])
    expect(cols.map((c) => c.cards.map((k) => k.loan_id))).toEqual([['p2', 'p1'], ['c1'], ['f1']])
    expect(cols.every((c) => c.isClosing)).toBe(true)
  })
  it('makes card rows with the loan facts', () => {
    const [proc] = closingColumns([loan({ id: 'p1', contact_id: 'c-9', borrower_phone: '7135550142', lender: 'UWM' })], NOW)
    expect(proc.cards[0]).toMatchObject({ id: 'loan:p1', loan_id: 'p1', contact_id: 'c-9', name: 'p1', stage: 'Processing', arive_stage: 'Loan Setup', amount: 300000, lender: 'UWM', phone: '7135550142', isLoan: true })
  })
})

describe('withoutClosingContacts', () => {
  it('hides a contact whose loan sits in a Closing column', () => {
    const cols = closingColumns([loan({ id: 'p1', contact_id: 'a' })], NOW)
    expect(withoutClosingContacts([{ id: 'a' }, { id: 'b' }], cols).map((r) => r.id)).toEqual(['b'])
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/closingColumns.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/lib/closingColumns.js`)

```js
// The Bayway board's Closing group, from the Arive import (spec 2026-12-10
// pipeline): Processing, Clear to Close, Funded this month. Pure.
// Arive's prospect stages stay off the board: those borrowers are already in
// the Sales OS stages (Application Received, Pre-Approved, Disclosed).
import { isScenario } from './loans'

export const CLOSING_STAGES = ['Processing', 'Clear to Close', 'Funded this month']
const GROUP_TO_STAGE = { processing: 'Processing', closing: 'Clear to Close' }

const pad = (n) => String(n).padStart(2, '0')
const monthOf = (now) => {
  const d = new Date(now)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}
const byDateAsc = (k) => (a, b) => String(a[k] || '9999').localeCompare(String(b[k] || '9999'))

export function loanCard(l, stage) {
  return {
    id: `loan:${l.id}`,
    loan_id: l.id,
    contact_id: l.contact_id || null,
    business_id: 'bay',
    name: l.borrower_name || '(no name)',
    stage,
    arive_stage: l.stage || null,
    amount: l.amount != null && Number.isFinite(Number(l.amount)) ? Number(l.amount) : null,
    lender: l.lender || null,
    closing_on: l.firm_closing_on || null,
    funded_on: l.funded_on || null,
    phone: l.borrower_phone || null,
    isLoan: true,
  }
}

export function closingColumns(loans, now = Date.now()) {
  const month = monthOf(now)
  const cards = { Processing: [], 'Clear to Close': [], 'Funded this month': [] }
  for (const l of loans || []) {
    if ((l.business_id ?? 'bay') !== 'bay' || isScenario(l)) continue
    if (l.funded_on || l.stage_group === 'funded') {
      if (String(l.funded_on || '').slice(0, 7) === month) cards['Funded this month'].push(loanCard(l, 'Funded this month'))
      continue
    }
    const stage = GROUP_TO_STAGE[l.stage_group]
    if (stage) cards[stage].push(loanCard(l, stage))
  }
  cards.Processing.sort(byDateAsc('closing_on'))
  cards['Clear to Close'].sort(byDateAsc('closing_on'))
  cards['Funded this month'].sort((a, b) => String(b.funded_on).localeCompare(String(a.funded_on)))
  return CLOSING_STAGES.map((stage) => ({ stage, isLost: false, isClosing: true, cards: cards[stage] }))
}

// One card per borrower: a contact whose loan is in a Closing column leaves
// the Sales OS columns.
export function withoutClosingContacts(rows, columns) {
  const ids = new Set(columns.flatMap((c) => c.cards.map((k) => k.contact_id)).filter(Boolean))
  return (rows || []).filter((r) => !ids.has(r.id))
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/closingColumns.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/closingColumns.js src/lib/closingColumns.test.js
git commit -m "feat(pipeline): Arive Closing columns"
```

---

### Task 6: Board groups

**Files:** Create `src/lib/boardGroups.js`, `src/lib/boardGroups.test.js`

- [ ] **Step 1: Write the failing test**

```js
import { describe, it, expect } from 'vitest'
import { boardGroups } from './boardGroups'

const col = (stage, cards = []) => ({ stage, cards })

describe('boardGroups', () => {
  it('groups Bayway columns into Lead, In process and Closing with counts and totals', () => {
    const groups = boardGroups([
      col('New Lead', [{ id: 1 }]),
      col('Attempted', [{ id: 2 }, { id: 3 }]),
      col('Application Received', [{ id: 4, amount: 200000 }]),
      col('Processing', [{ id: 5, amount: 384000 }, { id: 6, amount: null }]),
      col('Funded this month'),
    ])
    expect(groups.map((g) => [g.label, g.columns.map((c) => c.stage), g.count, g.amount])).toEqual([
      ['Lead', ['New Lead', 'Attempted'], 3, 0],
      ['In process', ['Application Received'], 1, 200000],
      ['Closing', ['Processing', 'Funded this month'], 2, 384000],
    ])
  })
  it('puts unknown and lost columns in an Other group at the end', () => {
    const groups = boardGroups([col('New Lead'), col('Lost', [{ id: 1 }])])
    expect(groups.at(-1)).toMatchObject({ key: 'other', label: 'Other', count: 1 })
  })
  it('drops empty groups', () => {
    expect(boardGroups([col('New Lead')]).map((g) => g.key)).toEqual(['lead'])
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/boardGroups.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/lib/boardGroups.js`)

```js
// Lead / In process / Closing headers over the Bayway board (spec 2026-12-10
// pipeline). Pure. A group with no columns is dropped; columns in no group
// (unknown stages, Lost) go to Other, last.
const GROUPS = [
  { key: 'lead', label: 'Lead', stages: ['New Lead', 'Attempted', 'Contacted/Working', 'Application/Estimate Sent'] },
  { key: 'process', label: 'In process', stages: ['Application Received', 'Pre-Approved', 'Disclosed'] },
  { key: 'closing', label: 'Closing', stages: ['Processing', 'Clear to Close', 'Funded this month'] },
]

const summarize = (g, columns) => {
  const cards = columns.flatMap((c) => c.cards)
  const amount = cards.reduce((s, c) => s + (Number.isFinite(c.amount) ? c.amount : 0), 0)
  return { ...g, columns, count: cards.length, amount }
}

export function boardGroups(columns) {
  const placed = new Set()
  const out = []
  for (const g of GROUPS) {
    const cols = g.stages.map((s) => columns.find((c) => c.stage === s)).filter(Boolean)
    cols.forEach((c) => placed.add(c))
    if (cols.length) out.push(summarize(g, cols))
  }
  const rest = columns.filter((c) => !placed.has(c))
  if (rest.length) out.push(summarize({ key: 'other', label: 'Other', stages: [] }, rest))
  return out
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/boardGroups.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/boardGroups.js src/lib/boardGroups.test.js
git commit -m "feat(pipeline): board group headers"
```

---

### Task 7: The board in Pipeline.jsx

Touch columns, Arive loans, group headers, loan cards, quiet tint, `tel:` links and the Nurture list.

**Files:** Modify `src/pages/Pipeline.jsx`, `src/pages/Pipeline.render.test.jsx`

- [ ] **Step 1: Write the failing render tests** (append inside the main `describe` in `src/pages/Pipeline.render.test.jsx`; reuse the file's existing `DATA`, `render` and helpers)

The file's Supabase mock returns `DATA.rows` for every `v_*` table and `[]` for others. Extend the mock so `loans` returns `DATA.loans` and `v_lead_signals` returns `DATA.signals`:

```js
// in query(table) → q.then:
      data:
        table === 'lead_ratings' ? DATA.ratings
        : table === 'loans' ? DATA.loans || []
        : table === 'v_lead_signals' ? DATA.signals || []
        : table.startsWith('v_') && table !== 'v_tasks' ? DATA.rows
        : [],
```

and reset `DATA.loans = []` and `DATA.signals = []` in the file's `beforeEach`.

Then add:

```js
  it('tints a quiet card and says how long it has been quiet', async () => {
    const old = new Date(Date.now() - 9 * 86400000).toISOString()
    DATA.rows = [{ id: 'q1', business_id: 'bay', name: 'Quiet Q', stage: 'Application Received', phone: '7135550142', last_touch_at: old, open_task_count: 1, oldest_open_due_at: new Date(Date.now() + 2 * 86400000).toISOString() }]
    DATA.signals = [{ id: 'q1', business_id: 'bay', last_outbound_at: old }]
    await render('board')
    const card = host.querySelector('[data-card-id="q1"]')
    expect(card.getAttribute('data-quiet')).toBe('true')
    expect(card.textContent).toContain('Quiet 9d / limit 5')
  })

  it('makes the phone number a tel: link', async () => {
    DATA.rows = [{ id: 't1', business_id: 'bay', name: 'Tap Me', stage: 'New Lead', phone: '(713) 555-0142' }]
    await render('board')
    expect(host.querySelector('[data-card-id="t1"] a[href="tel:7135550142"]')).not.toBeNull()
  })

  it('adds the Arive Closing columns under group headers, one card per borrower', async () => {
    const funded = new Date().toISOString().slice(0, 10)
    DATA.rows = [{ id: 'c1', business_id: 'bay', name: 'Marcus Ramirez', stage: 'Disclosed' }]
    DATA.loans = [
      { id: 'L1', business_id: 'bay', borrower_name: 'Marcus Ramirez', contact_id: 'c1', amount: 384000, stage: 'Submitted to UW', stage_group: 'processing' },
      { id: 'L2', business_id: 'bay', borrower_name: 'Demo Refi', amount: 310000, stage: 'Loan Funded', stage_group: 'funded', funded_on: funded },
    ]
    await render('board')
    const heads = [...host.querySelectorAll('[data-board-group]')].map((h) => h.getAttribute('data-board-group'))
    expect(heads).toContain('closing')
    expect(host.querySelector('[data-stage="Processing"] [data-card-id="loan:L1"]')).not.toBeNull()
    expect(host.querySelector('[data-stage="Funded this month"] [data-card-id="loan:L2"]')).not.toBeNull()
    // Marcus shows once, in Processing, not also in Disclosed.
    expect(host.querySelector('[data-card-id="c1"]')).toBeNull()
    expect(host.querySelector('[data-board-group="closing"]').textContent).toContain('$694K')
  })

  it('keeps Nurture off the board, behind its own button', async () => {
    DATA.rows = [
      { id: 'n1', business_id: 'bay', name: 'Nora Nurture', stage: 'Nurture / Credit Repair' },
      { id: 'a1', business_id: 'bay', name: 'Alan Active', stage: 'Attempted' },
    ]
    await render('board')
    expect(host.querySelector('[data-card-id="n1"]')).toBeNull()
    const btn = [...host.querySelectorAll('button')].find((b) => /^Nurture/.test(b.textContent))
    expect(btn.textContent).toContain('1')
    await act(async () => btn.click())
    expect(host.querySelector('[data-card-id="n1"]')).not.toBeNull()
    expect(host.querySelector('[data-card-id="a1"]')).toBeNull()
  })
```

`render('board')` stands for the file's existing way of opening the Board view (it sets `localStorage` `pipeline-view` or clicks the Board toggle). Use whatever helper the file already has for the existing "Board columns share the page width" test.

Update the existing test `'asks Nurture or Credit Repair when a card is dropped on that column'`: the column is gone, so drop on the Nurture zone instead, the same way `'tags Nurture from its own zone, in the same column'` does, and keep its assertions about the question asked.

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/pages/Pipeline.render.test.jsx`
Expected: the four new tests FAIL.

- [ ] **Step 3: Implement the data side** (in `src/pages/Pipeline.jsx`)

Imports:

```jsx
import { withSignals } from '../lib/quiet'
import { closingColumns, withoutClosingContacts } from '../lib/closingColumns'
import { boardGroups } from '../lib/boardGroups'
import { fetchLoanBundle } from '../lib/loansData'
```

Change `const { rules } = usePriorityQueue()` to:

```jsx
  const { rules, signals } = usePriorityQueue(biz)
  const [loans, setLoans] = useState([])
  const [nurtureOnly, setNurtureOnly] = useState(false)
```

In `load()`, after `setRows(data || [])`:

```jsx
      if (biz === 'bay') {
        const { data: bundle } = await fetchLoanBundle()
        setLoans(bundle?.loans || [])
      }
```

Replace the block from `const rated = withRatings(rows, ratings)` through `const groups = buildColumns(...)` with:

```jsx
  // Touch columns come from v_lead_signals (board views don't carry them).
  const NURTURE = 'Nurture / Credit Repair'
  const isNurture = (r) => /nurture/i.test(r.stage || '')
  const rated = withSignals(withRatings(rows, ratings), signals)
  const nurtureCount = rated.filter(isNurture).length
  const closing = biz === 'bay' && !nurtureOnly ? closingColumns(loans, now) : []
  const onBoard = withoutClosingContacts(rated.filter((r) => (nurtureOnly ? isNurture(r) : !isNurture(r))), closing)
  const visible = onBoard.filter((r) => pending[r.id] !== 'Lost')
  const shown = withPendingMoves(filterByTemperature(filterRows(visible, query), temp), pending)
  const extra = { lines: forecast.lines }
  const flow = (cfg.flowOrder || LOAN_FLOW_ORDER).filter((s) => s !== NURTURE)
  const byId = new Map(rated.map((r) => [r.id, r]))
  // Loan cards borrow their contact's touch columns for quiet.
  const closingShown = closing.map((c) => ({
    ...c,
    cards: filterRows(c.cards, query).map((k) => ({ ...(k.contact_id ? byId.get(k.contact_id) : null), ...k })),
  }))
  const columns = [
    ...buildColumns(shown, nurtureOnly ? [NURTURE] : flow, {
      // While searching, empty columns would only be noise.
      showAllFlow: canDrag && !query.trim() && !nurtureOnly,
      sortCards: (cards) => sortByHealth(cards, rules, now),
    }),
    ...closingShown.filter((c) => !query.trim() || c.cards.length),
  ]
  const groups = buildColumns(shown, flow, { sortCards: (cards) => sortRows(cards, sort, rules, now, extra) })
```

and add `LOAN_FLOW_ORDER` to the existing `../lib/pipeline` import.

Pass the Nurture button into the toolbar row: right after `<Toolbar ... />` add

```jsx
          {nurtureCount > 0 && (
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                aria-pressed={nurtureOnly}
                onClick={() => setNurtureOnly((v) => !v)}
                className={`min-h-[34px] rounded-full border px-3.5 text-body font-semibold ${
                  nurtureOnly ? 'border-[color:var(--heading)] bg-[color:var(--heading)] text-white' : 'border-line2 bg-panel text-ink2 hover:bg-hoverbg'
                }`}
              >
                {nurtureOnly ? 'Back to the board' : `Nurture (${nurtureCount})`}
              </button>
            </div>
          )}
```

- [ ] **Step 4: Implement the board side** (in `src/pages/Pipeline.jsx`)

Add a money helper near `ink` / `soft`:

```jsx
const money = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1000)}K`)
const telOf = (phone) => String(phone || '').replace(/[^\d+]/g, '')
```

In `Board`, before the desktop grid, render the group headers for Bayway. Change the desktop return to:

```jsx
  const heads = biz === 'bay' ? boardGroups(columns) : []
  return (
    <div className="mt-5 pb-2" data-view="board">
      {heads.length > 0 && (
        <div className="mb-2 grid gap-3" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
          {heads.map((g) => (
            <div key={g.key} data-board-group={g.key} style={{ gridColumn: `span ${g.columns.length}` }} className="flex items-baseline gap-2 border-b border-line pb-1.5">
              <span className="text-lead font-semibold">{g.label}</span>
              <span className="num text-body text-[color:var(--heading)]">{g.count}</span>
              {g.amount > 0 && <span className="num text-body text-[color:var(--heading)]">· {money(g.amount)}</span>}
            </div>
          ))}
        </div>
      )}
      <div className="grid items-start gap-3" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
        {columns.map((col) => (
          /* the existing <Column .../> element, unchanged */
        ))}
      </div>
    </div>
  )
```

Keep the existing `<Column ... />` JSX inside the map exactly as it is today. Group headers only line up when the columns are in group order; `boardGroups` and `buildColumns` both follow the Bayway flow order, and the Closing columns are appended last, so they do.

In `Column`, render loan cards with a new `LoanCard` when `r.isLoan`:

```jsx
        {cards.map((r) =>
          r.isLoan ? (
            <LoanCard key={r.id} r={r} health={rules ? cardHealth(r, rules, now) : null} />
          ) : (
            <Card key={r.id} r={r} lost={col.isLost} biz={biz} onDone={onDone} onPrompt={onPrompt} drag={col.isClosing ? null : drag} health={rules ? cardHealth(r, rules, now) : null} />
          ),
        )}
```

Closing columns never take drops: in `Column`, use `const dragHere = col.isClosing ? null : drag` and replace every `drag` in the column's own `onDragOver` / `onDragLeave` / `onDrop` and in `isOver` with `dragHere`.

Add `LoanCard` above `Column`:

```jsx
// An Arive loan on the Closing columns: read-only (Arive is the source of
// truth), opens the borrower when Arive matched one.
function LoanCard({ r, health }) {
  const quiet = !!health?.quiet
  const when = r.funded_on ? `Funded ${r.funded_on.slice(5).replace('-', '/')}` : r.closing_on ? `Closes ${r.closing_on.slice(5).replace('-', '/')}` : 'No closing date'
  return (
    <div
      data-card-id={r.id}
      data-quiet={quiet ? 'true' : undefined}
      className={`relative min-w-0 rounded-lg border px-3 py-2.5 shadow-card ${quiet ? 'border-neg-line bg-neg-bg' : 'border-line bg-panel'}`}
    >
      <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-mark" style={{ background: quiet ? 'var(--neg-ink)' : 'var(--bay)' }} />
      {r.contact_id ? (
        <PersonLink id={r.contact_id} className="block w-full truncate text-body font-semibold">{r.name}</PersonLink>
      ) : (
        <div className="truncate text-body font-semibold">{r.name}</div>
      )}
      <div className="mt-0.5 truncate text-caption text-muted">
        {[r.amount != null ? money(r.amount) : null, r.lender, r.arive_stage].filter(Boolean).join(' · ')}
      </div>
      <div className="mt-1 text-caption text-dim">{when}</div>
      {quiet && <div className="mt-1 text-caption font-semibold text-neg-ink">{health.quiet.text}</div>}
    </div>
  )
}
```

In `Card`, tint when quiet and link the phone:

- Add `data-quiet={health?.quiet ? 'true' : undefined}` to the card's root `div`.
- Change its classes from `border border-line bg-panel` to `${health?.quiet ? 'border border-neg-line bg-neg-bg' : 'border border-line bg-panel'}`.
- Change the rail color from `health?.stuck ? 'var(--neg-ink)' : accent` to `health?.quiet || health?.stuck ? 'var(--neg-ink)' : accent`.
- Replace the sub line `{sub || 'no contact info'}` with:

```jsx
        {r.phone && sub === formatPhone(r.phone) ? (
          <a href={`tel:${telOf(r.phone)}`} className="hover:text-[color:var(--chrome)] focus-visible:text-[color:var(--chrome)]">
            {sub}
          </a>
        ) : (
          sub || 'no contact info'
        )}
```

- [ ] **Step 5: Run and see them pass**

Run: `npx vitest run src/pages/Pipeline.render.test.jsx`
Expected: PASS, the four new tests and the existing ones (with the Nurture drop test updated in Step 1).

- [ ] **Step 6: Commit**

```bash
git add src/pages/Pipeline.jsx src/pages/Pipeline.render.test.jsx
git commit -m "feat(pipeline): Closing columns, group headers, quiet tint, tel links, Nurture list"
```

---

### Task 8: Quiet limits in Settings

**Files:** Create `src/components/QuietLimits.jsx`, `src/components/QuietLimits.render.test.jsx`; Modify `src/pages/Settings.jsx`

- [ ] **Step 1: Write the failing test** (`src/components/QuietLimits.render.test.jsx`)

```jsx
// @vitest-environment jsdom
// Settings: quiet limits per stage, both books; saves into priority_rules
// without touching its other keys; Reset puts the defaults back.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const upserts = []
let saved = { quiet_days: 7, stuck_days: 14, quiet_days_by_stage: { 'Pre-Approved': 8, Open: 3 } }
vi.mock('../lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value: saved }, error: null }) }) }),
      upsert: async (row) => {
        upserts.push(row)
        return { error: null }
      },
    }),
  },
}))
vi.mock('../lib/usePriorityQueue', () => ({ refreshPriorityQueue: () => Promise.resolve() }))
const { default: QuietLimits } = await import('./QuietLimits')

let host
async function render() {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<QuietLimits />))
  await act(async () => {})
}
const input = (stage) => host.querySelector(`input[data-stage="${stage}"]`)
async function type(el, v) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  await act(async () => {
    set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const click = async (text) => act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent === text).click())

beforeEach(() => {
  document.body.innerHTML = ''
  upserts.length = 0
})

describe('QuietLimits', () => {
  it('shows saved values and defaults for every stage', async () => {
    await render()
    expect(input('Pre-Approved').value).toBe('8')
    expect(input('New Lead').value).toBe('1')
    expect(input('Approved').value).toBe('7')
  })
  it('saves the edited map and keeps the other rules', async () => {
    await render()
    await type(input('Pre-Approved'), '10')
    await click('Save limits')
    const value = upserts[0].value
    expect(value.stuck_days).toBe(14)
    expect(value.quiet_days_by_stage['Pre-Approved']).toBe(10)
    expect(value.quiet_days_by_stage['New Lead']).toBe(1)
  })
  it('a blank box means never quiet', async () => {
    await render()
    await type(input('Disclosed'), '')
    await click('Save limits')
    expect(upserts[0].value.quiet_days_by_stage.Disclosed).toBeNull()
  })
  it('Reset to defaults restores the approved numbers', async () => {
    await render()
    await type(input('Pre-Approved'), '30')
    await click('Reset to defaults')
    expect(input('Pre-Approved').value).toBe('8')
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/components/QuietLimits.render.test.jsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/components/QuietLimits.jsx`)

```jsx
// Settings card: days without a touch before a deal is quiet, per stage, for
// both books (spec 2026-12-10 pipeline quiet limits). Saves into the
// priority_rules setting and keeps its other keys. Blank = never quiet.
import { useEffect, useState } from 'react'
import { supabase, isDemoMode } from '../lib/supabase'
import { DEFAULT_RULES } from '../lib/priorityQueue'
import { refreshPriorityQueue } from '../lib/usePriorityQueue'
import Button from './ui/Button'

const BOOKS = [
  ['Bayway', ['New Lead', 'Attempted', 'Contacted/Working', 'Application/Estimate Sent', 'Application Received', 'Pre-Approved', 'Disclosed', 'Processing', 'Clear to Close', 'Nurture / Credit Repair']],
  ['MPG', ['Not Contacted', 'Initial Lead Follow Up', 'Open', 'Submitted', 'Approved']],
]
const DEFAULTS = DEFAULT_RULES.quiet_days_by_stage
const toForm = (map) => Object.fromEntries(Object.keys(DEFAULTS).map((s) => [s, map?.[s] === null ? '' : String(map?.[s] ?? DEFAULTS[s])]))
const fromForm = (form) =>
  Object.fromEntries(Object.entries(form).map(([s, v]) => [s, String(v).trim() === '' ? null : Math.max(0, Math.round(Number(v)))]))

export default function QuietLimits() {
  const [saved, setSaved] = useState(null)
  const [form, setForm] = useState(() => toForm(DEFAULTS))
  const [status, setStatus] = useState(null)

  useEffect(() => {
    if (isDemoMode) return undefined
    let live = true
    Promise.resolve(supabase.from('settings').select('value').eq('key', 'priority_rules').maybeSingle()).then(({ data, error }) => {
      if (!live) return
      if (error) return setStatus(`Could not load: ${error.message}`)
      setSaved(data?.value || {})
      setForm(toForm(data?.value?.quiet_days_by_stage))
    })
    return () => {
      live = false
    }
  }, [])

  const save = async () => {
    if (isDemoMode) return setStatus('Not saved: demo mode')
    if (!saved) return setStatus('Still loading the saved rules')
    const value = { ...saved, quiet_days_by_stage: fromForm(form) }
    const { error } = await supabase.from('settings').upsert({ key: 'priority_rules', value }, { onConflict: 'key' })
    setStatus(error ? `Not saved: ${error.message}` : 'Saved')
    if (!error) {
      setSaved(value)
      refreshPriorityQueue().catch(() => {})
    }
  }

  return (
    <section className="mt-4 max-w-xl rounded-card border border-line bg-panel p-5 shadow-card">
      <h2 className="text-lead font-semibold">Quiet limits</h2>
      <p className="mt-1 text-body text-muted">Days without a touch before a deal turns red and joins Going quiet. Leave a box blank for never.</p>
      {BOOKS.map(([book, stages]) => (
        <div key={book} className="mt-4">
          <div className="text-micro font-semibold uppercase tracking-[.5px] text-dim">{book}</div>
          {stages.map((s) => (
            <label key={s} className="mt-2 flex items-center justify-between gap-3 text-body">
              <span>{s}</span>
              <input
                data-stage={s}
                inputMode="numeric"
                value={form[s]}
                onChange={(e) => setForm((f) => ({ ...f, [s]: e.target.value }))}
                className="num w-16 rounded-lg border border-line2 bg-panel px-2 py-1.5 text-right"
              />
            </label>
          ))}
        </div>
      ))}
      <div className="mt-5 flex items-center gap-2">
        <Button onClick={save}>Save limits</Button>
        <Button variant="secondary" onClick={() => setForm(toForm(DEFAULTS))}>
          Reset to defaults
        </Button>
        {status && <span className="text-caption text-dim">{status}</span>}
      </div>
    </section>
  )
}
```

`Reset to defaults` only resets the form; Chandler still saves, so a slip is easy to undo by reloading.

- [ ] **Step 4: Put it on Settings** (in `src/pages/Settings.jsx`)

```jsx
import QuietLimits from '../components/QuietLimits'
```

and render `<QuietLimits />` right after the forecast odds `</section>` (the first section).

- [ ] **Step 5: Run and see it pass**

Run: `npx vitest run src/components/QuietLimits.render.test.jsx src/designSystem.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/components/QuietLimits.jsx src/components/QuietLimits.render.test.jsx src/pages/Settings.jsx
git commit -m "feat(pipeline): quiet limits editor in Settings"
```

---

### Task 9: Full check

- [ ] **Step 1:** `npx vitest run` → all PASS. Fix fixtures (not behavior) in any older test that assumed stuck sorts ahead of due today, or that the Bayway board shows a Nurture column.
- [ ] **Step 2:** `npx vite build` → `✓ built`.
- [ ] **Step 3:** Demo check (`npx vite`): Pipeline board shows Lead / In process headers (the demo has no loans, so no Closing group), phone numbers are links, Nurture button appears only when there are Nurture leads.
- [ ] **Step 4:** After merge, apply migration 0084 to the live project and open Settings > Quiet limits to confirm the defaults loaded.
