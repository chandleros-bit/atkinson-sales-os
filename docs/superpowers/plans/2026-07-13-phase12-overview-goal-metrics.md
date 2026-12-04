# Overview Goal Metrics Implementation Plan

> **Status (2026-12-04): superseded, never built as written.** There is no `goal_targets` table, `goals.js` or `GoalSection`. Goals are the `metric_targets` setting from the Reports work (`docs/superpowers/plans/2026-07-13-phase12-reports.md`), read by `src/lib/reports.js`, Overview and Analytics. Kept for history.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a read-only "Weekly & Monthly Goals" band to the Overview that compares live activity/outcome counts against seeded targets, split by business (Bayway green, MPG blue), answering "am I on pace or behind?" at a glance.

**Architecture:** A new `goal_targets` config table holds the seven seeded targets. A pure, I/O-free lib (`src/lib/goals.js`) owns all the logic: local-time window math (weekly = most-recent Monday, monthly = 1st), a metric registry mapping each `metric_key` to a source kind + match rule, the count selectors, the per-row aggregator, and the presentational view-model. A presentational component file (`src/components/GoalSection.jsx`) does the Supabase fetch and renders `GoalSection → GoalColumn → GoalRow`. All logic is unit-tested with vitest against seeded arrays (the repo's established pattern — no jsdom, no rendering tests); the JSX is verified via build + demo-mode smoke.

**Tech Stack:** React 18 + Vite, React Router 6, Tailwind (dark theme, Work Sans, `.num` tabular-nums), Supabase (Postgres, `security_invoker` read-only RLS), vitest.

**Spec:** `docs/superpowers/specs/2026-07-13-overview-goal-metrics-design.md` (copy the source spec there before starting if it is not already present).

**Project constraints (read before committing):**
- Dev server: `npm run dev` (Vite, port 5199). Tests: `npm run test`. Build: `npm run build`.
- Supabase ref: `cnmipfxwqnbtkohfixkf`.
- **Commit as the repo's configured author only.** Never pass `-c user.email=…`/`-c user.name=…` and never add a `Co-Authored-By` trailer — the Netlify free plan only builds single-contributor pushes.
- Do not push unless the user asks; commit locally each task.

**Key design decisions (why the code looks the way it does):**
- **No stage names in goal logic.** Outcome metrics match on the `stages` table's `is_won` flag or a centralized regex in the metric registry — never on hardcoded strings scattered through components. A Zoho/FUB stage rename is absorbed by the one registry entry.
- **null vs 0 is deliberate.** A metric returns `null` ("no data yet") when the business has **no source rows at all** (activity metric: zero activities ever; outcome metric: zero deals ever) — we genuinely can't tell "not logged" from "logged zero." It returns `0` when source rows exist but none match the type/stage-in-window. This is the whole point of Section 6/114 of the spec.
- **Outcome tables may be empty today.** Bayway's pipeline stage is contact-derived (`v_active_pipeline`), while these outcome metrics read the `deals`+`stages` tables the Phase 2 sync populates. Until those are filled, outcome rows correctly show "no data yet" (spec Section 9) — that is expected behavior, not a bug.
- **GoalRow is tested via a pure view-model, not rendered.** The repo has no jsdom/testing-library and tests only pure functions. `goalRowView(actual, target)` returns `{ state, display, pct, hint }`; unit tests assert that (covering bar width, number text, and the "met" toggle the spec asks for), and `GoalRow` renders directly from it.

**File structure (what this plan creates/modifies):**
- Create `supabase/migrations/0012_goal_targets.sql` — `goal_targets` table, RLS read policy, seven seeded rows.
- Create `src/lib/goals.js` — pure logic: window math, metric registry, stage matcher, count selectors, aggregator, row view-model.
- Create `src/lib/goals.test.js` — vitest unit tests for all of the above.
- Create `src/components/GoalSection.jsx` — `GoalRow` + `GoalColumn` + `GoalSection` (fetch, filter/collapse, skeleton).
- Modify `src/pages/Overview.jsx` — render `<GoalSection />` below the KPI grid in each of the four views.

---

### Task 1: `goal_targets` table migration + seed

**Files:**
- Create: `supabase/migrations/0012_goal_targets.sql`

- [ ] **Step 1: Write the migration**

Create `supabase/migrations/0012_goal_targets.sql`:

```sql
-- Phase 12: goal_targets config for the Overview "Weekly & Monthly Goals" band.
-- One row per metric. Shaped so a future Settings editor can read/update rows
-- without a schema change (composite PK on business_id + metric_key). Goal logic
-- reads targets from here, not from hardcoded constants in the component tree.
-- Seed values mirror src/lib/goals.js METRIC_REGISTRY.seedTarget — keep in sync.

create table if not exists goal_targets (
  business_id text not null references businesses(id),
  metric_key  text not null,
  target      numeric not null,
  cadence     text not null check (cadence in ('wk', 'mo')),
  updated_at  timestamptz not null default now(),
  primary key (business_id, metric_key)
);

alter table goal_targets enable row level security;

create policy "authenticated read goal_targets"
  on goal_targets for select to authenticated using (true);

insert into goal_targets (business_id, metric_key, target, cadence) values
  ('bay', 'calls_made',      50, 'wk'),
  ('bay', 'applications',     2, 'wk'),
  ('bay', 'preapprovals',     3, 'wk'),
  ('bay', 'loans_funded',     4, 'mo'),
  ('mpg', 'calls_made',      75, 'wk'),
  ('mpg', 'appointments',     5, 'wk'),
  ('mpg', 'accounts_closed',  3, 'mo')
on conflict (business_id, metric_key) do nothing;
```

- [ ] **Step 2: Verify the file landed**

Run: `git status --short supabase/migrations/0012_goal_targets.sql`
Expected: shows the new untracked file. (It is applied against Supabase later, in Task 10's verification — this step only lands the file.)

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/0012_goal_targets.sql
git commit -m "Phase 12: goal_targets config table + seven seeded targets"
```

---

### Task 2: Window math helpers (TDD)

Local-time windows: weekly starts on the most recent Monday 00:00; monthly on the 1st 00:00. `inWindow` gates a timestamp to `[start, now]`.

**Files:**
- Create: `src/lib/goals.js`
- Test: `src/lib/goals.test.js`

- [ ] **Step 1: Write the failing test**

Create `src/lib/goals.test.js`:

```js
import { describe, it, expect } from 'vitest'
import { weekStart, monthStart, windowStart, inWindow } from './goals'

// Helper: build a local-time Date so tests are timezone-agnostic.
const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()

describe('weekStart', () => {
  it('returns Monday 00:00 for a mid-week day (Wed 2026-07-15)', () => {
    expect(weekStart(local(2026, 7, 15, 14, 30))).toBe(local(2026, 7, 13))
  })
  it('returns the same Monday at 00:00 when now is that Monday', () => {
    expect(weekStart(local(2026, 7, 13, 9, 0))).toBe(local(2026, 7, 13))
  })
  it('treats Sunday as the end of the week, not the start (Sun 2026-07-19 -> Mon 13th)', () => {
    expect(weekStart(local(2026, 7, 19, 23, 0))).toBe(local(2026, 7, 13))
  })
  it('crosses a month boundary (Wed 2026-07-01 -> Mon Jun 29)', () => {
    expect(weekStart(local(2026, 7, 1, 8, 0))).toBe(local(2026, 6, 29))
  })
})

describe('monthStart', () => {
  it('returns the 1st at 00:00 for a mid-month day', () => {
    expect(monthStart(local(2026, 7, 15, 14, 30))).toBe(local(2026, 7, 1))
  })
  it('returns the same day at 00:00 when now is the 1st', () => {
    expect(monthStart(local(2026, 7, 1, 9, 0))).toBe(local(2026, 7, 1))
  })
})

describe('windowStart', () => {
  it('dispatches wk to weekStart and mo to monthStart', () => {
    const now = local(2026, 7, 15, 12, 0)
    expect(windowStart('wk', now)).toBe(weekStart(now))
    expect(windowStart('mo', now)).toBe(monthStart(now))
  })
})

describe('inWindow', () => {
  const start = local(2026, 7, 13)
  const now = local(2026, 7, 15, 12, 0)
  it('is true for a timestamp inside [start, now]', () => {
    expect(inWindow(new Date(local(2026, 7, 14, 10, 0)).toISOString(), start, now)).toBe(true)
  })
  it('is false before the window start', () => {
    expect(inWindow(new Date(local(2026, 7, 12, 23, 0)).toISOString(), start, now)).toBe(false)
  })
  it('is false after now', () => {
    expect(inWindow(new Date(local(2026, 7, 16, 1, 0)).toISOString(), start, now)).toBe(false)
  })
  it('is false for a null/empty timestamp', () => {
    expect(inWindow(null, start, now)).toBe(false)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- goals`
Expected: FAIL — `Failed to resolve import "./goals"` / functions not defined.

- [ ] **Step 3: Write the minimal implementation**

Create `src/lib/goals.js`:

```js
// Pure helpers for the Overview "Weekly & Monthly Goals" band. No React, no I/O.
// Windows use the browser's local timezone (records are stored as UTC ISO).
// Spec: docs/superpowers/specs/2026-07-13-overview-goal-metrics-design.md

// Most recent Monday at 00:00 local, as epoch ms. getDay(): 0=Sun..6=Sat.
export function weekStart(now = Date.now()) {
  const d = new Date(now)
  const daysSinceMonday = (d.getDay() + 6) % 7 // Mon->0, Sun->6
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - daysSinceMonday)
  return d.getTime()
}

// 1st of the current month at 00:00 local, as epoch ms.
export function monthStart(now = Date.now()) {
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}

export function windowStart(cadence, now = Date.now()) {
  return cadence === 'mo' ? monthStart(now) : weekStart(now)
}

// True when iso falls in [startMs, now]. Null/empty timestamps are out.
export function inWindow(iso, startMs, now = Date.now()) {
  if (!iso) return false
  const t = new Date(iso).getTime()
  return t >= startMs && t <= now
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -- goals`
Expected: PASS (window math suites green).

- [ ] **Step 5: Commit**

```bash
git add src/lib/goals.js src/lib/goals.test.js
git commit -m "Phase 12: local-time weekly/monthly window helpers (TDD)"
```

---

### Task 3: Metric registry + stage matcher (TDD)

The registry is the single source of truth for each metric's label, source kind, and match rule. `matchesStage` maps an outcome metric's match rule onto a `stages` row using the `is_won` flag or a centralized regex — no stage names in component code.

**Files:**
- Modify: `src/lib/goals.js`
- Test: `src/lib/goals.test.js`

- [ ] **Step 1: Write the failing test**

Append to `src/lib/goals.test.js`:

```js
import { METRIC_REGISTRY, matchesStage } from './goals'

describe('METRIC_REGISTRY', () => {
  it('has exactly the seven locked metrics (4 Bayway, 3 MPG)', () => {
    expect(METRIC_REGISTRY).toHaveLength(7)
    expect(METRIC_REGISTRY.filter((m) => m.business_id === 'bay')).toHaveLength(4)
    expect(METRIC_REGISTRY.filter((m) => m.business_id === 'mpg')).toHaveLength(3)
  })
  it('keys each metric uniquely by business + metric_key', () => {
    const keys = METRIC_REGISTRY.map((m) => `${m.business_id}:${m.metric_key}`)
    expect(new Set(keys).size).toBe(keys.length)
  })
  it('tags each metric as activity or outcome', () => {
    for (const m of METRIC_REGISTRY) expect(['activity', 'outcome']).toContain(m.kind)
  })
})

describe('matchesStage', () => {
  it('matches won stages via the is_won flag', () => {
    expect(matchesStage({ name: 'Funded', is_won: true }, { won: true })).toBe(true)
    expect(matchesStage({ name: 'Processing', is_won: false }, { won: true })).toBe(false)
  })
  it('matches an outcome stage via the registry regex (case-insensitive)', () => {
    const app = METRIC_REGISTRY.find((m) => m.metric_key === 'applications').match
    expect(matchesStage({ name: 'App Sent' }, app)).toBe(true)
    expect(matchesStage({ name: 'Under Contract' }, app)).toBe(true)
    expect(matchesStage({ name: 'New Lead' }, app)).toBe(false)
  })
  it('matches pre-approval stage names loosely', () => {
    const pre = METRIC_REGISTRY.find((m) => m.metric_key === 'preapprovals').match
    expect(matchesStage({ name: 'Pre-Approved' }, pre)).toBe(true)
    expect(matchesStage({ name: 'Preapproval Issued' }, pre)).toBe(true)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- goals`
Expected: FAIL — `METRIC_REGISTRY` / `matchesStage` not exported.

- [ ] **Step 3: Write the minimal implementation**

Append to `src/lib/goals.js`:

```js
// The seven locked metrics (spec Section 3), in column display order.
// - kind: 'activity' counts activity rows by type; 'outcome' counts deals whose
//   current stage matches, entered within the window.
// - match (activity): { types: [...] } against activities.type.
// - match (outcome): { won: true } (stages.is_won) or { stagePattern: /re/i }.
// - seedTarget/cadence mirror supabase/migrations/0012_goal_targets.sql — the DB
//   is authoritative at runtime; these drive the migration seed + demo mode.
export const METRIC_REGISTRY = [
  // Bayway (green) — FollowUpBoss
  { business_id: 'bay', metric_key: 'calls_made',   label: 'Calls made',            cadence: 'wk', seedTarget: 50, kind: 'activity', match: { types: ['call'] } },
  { business_id: 'bay', metric_key: 'applications', label: 'Applications received', cadence: 'wk', seedTarget: 2,  kind: 'outcome',  match: { stagePattern: /application|under contract|app sent/i } },
  { business_id: 'bay', metric_key: 'preapprovals', label: 'Pre-approvals issued',  cadence: 'wk', seedTarget: 3,  kind: 'outcome',  match: { stagePattern: /pre-?approv/i } },
  { business_id: 'bay', metric_key: 'loans_funded', label: 'Loans funded',          cadence: 'mo', seedTarget: 4,  kind: 'outcome',  match: { won: true } },
  // MPG (blue) — Zoho CRM
  { business_id: 'mpg', metric_key: 'calls_made',      label: 'Calls made',       cadence: 'wk', seedTarget: 75, kind: 'activity', match: { types: ['call'] } },
  { business_id: 'mpg', metric_key: 'appointments',    label: 'Appointments set', cadence: 'wk', seedTarget: 5,  kind: 'activity', match: { types: ['appointment', 'event', 'meeting'] } },
  { business_id: 'mpg', metric_key: 'accounts_closed', label: 'Accounts closed',  cadence: 'mo', seedTarget: 3,  kind: 'outcome',  match: { won: true } },
]

// stage: a stages row { name, is_won, is_lost }. match: an outcome match rule.
export function matchesStage(stage, match) {
  if (!stage) return false
  if (match.won) return stage.is_won === true
  if (match.stagePattern) return match.stagePattern.test(stage.name || '')
  return false
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -- goals`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/goals.js src/lib/goals.test.js
git commit -m "Phase 12: metric registry + stage matcher (TDD)"
```

---

### Task 4: Count selectors (TDD)

Two selectors turn seeded rows into a count or `null`. The `hasSource` flag carries the null-vs-zero distinction into the pure function so it stays testable.

**Files:**
- Modify: `src/lib/goals.js`
- Test: `src/lib/goals.test.js`

- [ ] **Step 1: Write the failing test**

Append to `src/lib/goals.test.js`:

```js
import { countActivityMetric, countOutcomeMetric } from './goals'

const localMs = (y, m, d, h = 0) => new Date(y, m - 1, d, h).getTime()
const iso = (y, m, d, h = 0) => new Date(y, m - 1, d, h).toISOString()

describe('countActivityMetric', () => {
  const start = localMs(2026, 7, 13) // Monday
  const now = localMs(2026, 7, 15, 12)
  const match = { types: ['call'] }

  it('returns null when the business has no source rows at all', () => {
    expect(countActivityMetric([], match, start, now, false)).toBe(null)
  })
  it('returns 0 when rows exist but none are calls in-window (logged zero)', () => {
    const rows = [{ type: 'email', occurred_at: iso(2026, 7, 14) }]
    expect(countActivityMetric(rows, match, start, now, true)).toBe(0)
  })
  it('counts only in-window, correct-type rows', () => {
    const rows = [
      { type: 'call', occurred_at: iso(2026, 7, 14, 9) },  // in
      { type: 'call', occurred_at: iso(2026, 7, 13, 8) },  // in (window start day)
      { type: 'call', occurred_at: iso(2026, 7, 12, 8) },  // out (before Monday)
      { type: 'text', occurred_at: iso(2026, 7, 14, 9) },  // wrong type
    ]
    expect(countActivityMetric(rows, match, start, now, true)).toBe(2)
  })
})

describe('countOutcomeMetric', () => {
  const start = localMs(2026, 7, 1) // month start
  const now = localMs(2026, 7, 15, 12)
  const stagesById = {
    s_funded: { name: 'Funded', is_won: true, is_lost: false },
    s_proc: { name: 'Processing', is_won: false, is_lost: false },
  }

  it('returns null when the business has no deals at all', () => {
    expect(countOutcomeMetric([], stagesById, { won: true }, start, now, false)).toBe(null)
  })
  it('returns 0 when deals exist but none entered the won stage in-window', () => {
    const deals = [{ stage_id: 's_proc', stage_entered_at: iso(2026, 7, 5) }]
    expect(countOutcomeMetric(deals, stagesById, { won: true }, start, now, true)).toBe(0)
  })
  it('counts deals whose current stage matches and was entered in-window', () => {
    const deals = [
      { stage_id: 's_funded', stage_entered_at: iso(2026, 7, 5) },  // in
      { stage_id: 's_funded', stage_entered_at: iso(2026, 6, 28) }, // out (last month)
      { stage_id: 's_proc', stage_entered_at: iso(2026, 7, 6) },    // not won
      { stage_id: 'missing', stage_entered_at: iso(2026, 7, 6) },   // unknown stage
    ]
    expect(countOutcomeMetric(deals, stagesById, { won: true }, start, now, true)).toBe(1)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- goals`
Expected: FAIL — selectors not exported.

- [ ] **Step 3: Write the minimal implementation**

Append to `src/lib/goals.js`:

```js
// activities: rows { type, occurred_at } already filtered to one business.
// hasSource: does the business have ANY activity rows (ever)? Drives null.
export function countActivityMetric(activities, match, startMs, now, hasSource) {
  if (!hasSource) return null
  return activities.filter(
    (a) => match.types.includes(a.type) && inWindow(a.occurred_at, startMs, now),
  ).length
}

// deals: rows { stage_id, stage_entered_at } already filtered to one business.
// stagesById: map of stage_id -> { name, is_won, is_lost }.
// hasSource: does the business have ANY deals (ever)? Drives null.
export function countOutcomeMetric(deals, stagesById, match, startMs, now, hasSource) {
  if (!hasSource) return null
  return deals.filter((d) => {
    const stage = stagesById[d.stage_id]
    return matchesStage(stage, match) && inWindow(d.stage_entered_at, startMs, now)
  }).length
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -- goals`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/goals.js src/lib/goals.test.js
git commit -m "Phase 12: activity + outcome count selectors (TDD)"
```

---

### Task 5: Row aggregator (TDD)

`computeGoalRows` joins the DB targets to the registry and the fetched data, producing the ordered array of row view-models the columns render.

**Files:**
- Modify: `src/lib/goals.js`
- Test: `src/lib/goals.test.js`

- [ ] **Step 1: Write the failing test**

Append to `src/lib/goals.test.js`:

```js
import { computeGoalRows } from './goals'

describe('computeGoalRows', () => {
  const now = new Date(2026, 6, 15, 12).getTime() // Wed Jul 15 2026, local
  const isoL = (y, m, d, h = 0) => new Date(y, m - 1, d, h).toISOString()

  const targets = [
    { business_id: 'bay', metric_key: 'calls_made', target: 50, cadence: 'wk' },
    { business_id: 'bay', metric_key: 'loans_funded', target: 4, cadence: 'mo' },
    { business_id: 'mpg', metric_key: 'calls_made', target: 75, cadence: 'wk' },
  ]
  const data = {
    activities: {
      bay: [
        { type: 'call', occurred_at: isoL(2026, 7, 14, 9) },
        { type: 'call', occurred_at: isoL(2026, 7, 13, 9) },
      ],
      mpg: [], // exists=false below -> null
    },
    hasActivities: { bay: true, mpg: false },
    deals: { bay: [{ stage_id: 's_funded', stage_entered_at: isoL(2026, 7, 3) }] },
    hasDeals: { bay: true, mpg: false },
    stagesById: { s_funded: { name: 'Funded', is_won: true, is_lost: false } },
  }

  it('returns rows in registry order, filtered to the requested targets', () => {
    const rows = computeGoalRows(targets, data, now)
    expect(rows.map((r) => `${r.business_id}:${r.metric_key}`)).toEqual([
      'bay:calls_made',
      'bay:loans_funded',
      'mpg:calls_made',
    ])
  })
  it('computes actual for an activity metric with data', () => {
    const rows = computeGoalRows(targets, data, now)
    expect(rows.find((r) => r.metric_key === 'calls_made' && r.business_id === 'bay').actual).toBe(2)
  })
  it('computes actual for an outcome metric with data', () => {
    const rows = computeGoalRows(targets, data, now)
    expect(rows.find((r) => r.metric_key === 'loans_funded').actual).toBe(1)
  })
  it('returns null actual when the business has no source rows', () => {
    const rows = computeGoalRows(targets, data, now)
    expect(rows.find((r) => r.business_id === 'mpg').actual).toBe(null)
  })
  it('carries label, target, and cadence onto each row', () => {
    const row = computeGoalRows(targets, data, now).find((r) => r.metric_key === 'loans_funded')
    expect(row).toMatchObject({ label: 'Loans funded', target: 4, cadence: 'mo' })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- goals`
Expected: FAIL — `computeGoalRows` not exported.

- [ ] **Step 3: Write the minimal implementation**

Append to `src/lib/goals.js`:

```js
// targets: goal_targets rows { business_id, metric_key, target, cadence }.
// data: { activities:{biz:[]}, hasActivities:{biz:bool},
//         deals:{biz:[]}, hasDeals:{biz:bool}, stagesById:{} }.
// Iterates METRIC_REGISTRY so row order is stable; skips metrics with no target.
export function computeGoalRows(targets, data, now = Date.now()) {
  const targetFor = (biz, key) =>
    targets.find((t) => t.business_id === biz && t.metric_key === key)

  const rows = []
  for (const m of METRIC_REGISTRY) {
    const t = targetFor(m.business_id, m.metric_key)
    if (!t) continue
    const startMs = windowStart(t.cadence, now)
    const biz = m.business_id
    const actual =
      m.kind === 'activity'
        ? countActivityMetric(data.activities?.[biz] || [], m.match, startMs, now, !!data.hasActivities?.[biz])
        : countOutcomeMetric(data.deals?.[biz] || [], data.stagesById || {}, m.match, startMs, now, !!data.hasDeals?.[biz])
    rows.push({
      business_id: biz,
      metric_key: m.metric_key,
      label: m.label,
      cadence: t.cadence,
      target: Number(t.target),
      actual,
    })
  }
  return rows
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -- goals`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/goals.js src/lib/goals.test.js
git commit -m "Phase 12: goal-row aggregator joining targets + registry + data (TDD)"
```

---

### Task 6: Row view-model (TDD)

`goalRowView` derives everything the row needs to render — state, display string, bar percent, hint — so `GoalRow` is a dumb renderer and the four states are unit-tested without a DOM.

**Files:**
- Modify: `src/lib/goals.js`
- Test: `src/lib/goals.test.js`

- [ ] **Step 1: Write the failing test**

Append to `src/lib/goals.test.js`:

```js
import { goalRowView } from './goals'

describe('goalRowView', () => {
  it('null actual -> no-data: em dash, empty bar, hint on', () => {
    expect(goalRowView(null, 4)).toEqual({ state: 'nodata', display: '—/4', pct: 0, hint: true })
  })
  it('zero actual (synced) -> honest zero: 0/target, empty bar, no hint', () => {
    expect(goalRowView(0, 50)).toEqual({ state: 'zero', display: '0/50', pct: 0, hint: false })
  })
  it('partial -> in-progress: rounded percent, true count', () => {
    expect(goalRowView(2, 3)).toEqual({ state: 'progress', display: '2/3', pct: 67, hint: false })
  })
  it('equal to target -> met: bar pins at 100, true count', () => {
    expect(goalRowView(50, 50)).toEqual({ state: 'met', display: '50/50', pct: 100, hint: false })
  })
  it('over target -> met: bar pins at 100, real count kept (62/50)', () => {
    expect(goalRowView(62, 50)).toEqual({ state: 'met', display: '62/50', pct: 100, hint: false })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- goals`
Expected: FAIL — `goalRowView` not exported.

- [ ] **Step 3: Write the minimal implementation**

Append to `src/lib/goals.js`:

```js
// actual: number | null. target: number (>0, seeded). Returns the render model.
// state: 'nodata' | 'zero' | 'progress' | 'met'. pct: 0..100 bar width.
export function goalRowView(actual, target) {
  if (actual === null || actual === undefined) {
    return { state: 'nodata', display: `—/${target}`, pct: 0, hint: true }
  }
  if (target > 0 && actual >= target) {
    return { state: 'met', display: `${actual}/${target}`, pct: 100, hint: false }
  }
  if (actual === 0) {
    return { state: 'zero', display: `0/${target}`, pct: 0, hint: false }
  }
  const pct = target > 0 ? Math.round((actual / target) * 100) : 0
  return { state: 'progress', display: `${actual}/${target}`, pct, hint: false }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -- goals`
Expected: PASS — the full `goals.test.js` suite is green.

- [ ] **Step 5: Commit**

```bash
git add src/lib/goals.js src/lib/goals.test.js
git commit -m "Phase 12: goalRowView render-model with the four row states (TDD)"
```

---

### Task 7: `GoalRow` + `GoalColumn` presentational components

Purely presentational, driven by `goalRowView`. Row accent always comes from the row's own business (never the global filter), per the spec's structural-color rule.

**Files:**
- Create: `src/components/GoalSection.jsx`

- [ ] **Step 1: Write the components**

Create `src/components/GoalSection.jsx`:

```jsx
import { useEffect, useState } from 'react'
import { supabase, isDemoMode } from '../lib/supabase'
import { useBusiness } from '../context/BusinessContext'
import {
  METRIC_REGISTRY,
  computeGoalRows,
  goalRowView,
  earliestWindowStart,
} from '../lib/goals'

const ACCENT = { bay: 'var(--bay)', mpg: 'var(--mpg)' }
const ACCENT_SOFT = { bay: 'var(--bay-soft)', mpg: 'var(--mpg-soft)' }
const BIZ_NAME = { bay: 'Bayway', mpg: 'MPG' }

// One goal row. business gives the accent; actual/target/cadence give the state.
function GoalRow({ label, actual, target, cadence, business }) {
  const v = goalRowView(actual, target)
  const accent = ACCENT[business]
  const met = v.state === 'met'
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <span className="truncate text-[13px] font-semibold">{label}</span>
        <span className="flex-none text-[10px] font-semibold uppercase tracking-wide text-dim">
          {cadence}
        </span>
        {v.hint && <span className="flex-none text-[11px] italic text-dim">no data yet</span>}
      </div>
      <div className="h-1.5 w-24 flex-none overflow-hidden rounded-full sm:w-32" style={{ background: 'var(--line)' }}>
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{
            width: `${v.pct}%`,
            background: accent,
            opacity: met ? 1 : 0.85,
            boxShadow: met ? `0 0 6px ${ACCENT_SOFT[business]}` : 'none',
          }}
        />
      </div>
      <div
        className="num w-16 flex-none text-right text-[13px] font-semibold tabular-nums"
        style={met ? { color: accent } : v.state === 'nodata' ? { color: 'var(--dim)' } : undefined}
      >
        {v.display}
      </div>
    </div>
  )
}

// One business column. rows: computed goal rows for this business, in order.
function GoalColumn({ business, rows, expanded }) {
  return (
    <div className={`rounded-card border border-line bg-panel ${expanded ? 'w-full' : ''}`}>
      <div className="border-b border-line px-4 py-3">
        <span className="text-sm font-semibold" style={{ color: ACCENT[business] }}>
          {BIZ_NAME[business]}
        </span>
      </div>
      <div className="divide-y divide-line">
        {rows.map((r) => (
          <GoalRow
            key={r.metric_key}
            label={r.label}
            actual={r.actual}
            target={r.target}
            cadence={r.cadence}
            business={business}
          />
        ))}
      </div>
    </div>
  )
}

export { GoalRow, GoalColumn }
export default function GoalSection() {
  return null // replaced in Task 8
}
```

- [ ] **Step 2: Verify it compiles (build)**

Run: `npm run build`
Expected: build succeeds. (`earliestWindowStart` is imported but unused for now — it is added in Task 8's lib step; if the build flags the missing export, proceed to Task 8 which defines it, then re-run. To keep this task self-contained, temporarily remove `earliestWindowStart` from the import line and re-add it in Task 8.)

- [ ] **Step 3: Commit**

```bash
git add src/components/GoalSection.jsx
git commit -m "Phase 12: GoalRow + GoalColumn presentational components"
```

---

### Task 8: `GoalSection` container — fetch, filter/collapse, skeleton

The container reads the business filter from `BusinessContext`, fetches targets + activities + deals + stages for the visible businesses, computes rows, and renders one `GoalColumn` per visible business. In demo mode it renders the registry's seeded targets with `null` actuals so the layout is visible.

**Files:**
- Modify: `src/lib/goals.js` (add `earliestWindowStart`)
- Modify: `src/lib/goals.test.js` (test `earliestWindowStart`)
- Modify: `src/components/GoalSection.jsx` (real container)

- [ ] **Step 1: Write the failing test for `earliestWindowStart`**

Append to `src/lib/goals.test.js`:

```js
import { earliestWindowStart } from './goals'

describe('earliestWindowStart', () => {
  it('is the earlier of the weekly and monthly starts', () => {
    // Wed Jul 1 2026: weekStart = Mon Jun 29, monthStart = Jul 1 -> week is earlier.
    const now = new Date(2026, 6, 1, 8).getTime()
    expect(earliestWindowStart(now)).toBe(weekStart(now))
    // Fri Jul 17 2026: weekStart = Mon Jul 13, monthStart = Jul 1 -> month is earlier.
    const now2 = new Date(2026, 6, 17, 8).getTime()
    expect(earliestWindowStart(now2)).toBe(monthStart(now2))
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm run test -- goals`
Expected: FAIL — `earliestWindowStart` not exported.

- [ ] **Step 3: Add `earliestWindowStart` to the lib**

Append to `src/lib/goals.js`:

```js
// Earliest start across cadences, so one activity fetch covers both windows.
export function earliestWindowStart(now = Date.now()) {
  return Math.min(weekStart(now), monthStart(now))
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npm run test -- goals`
Expected: PASS.

- [ ] **Step 5: Replace the `GoalSection` default export with the real container**

In `src/components/GoalSection.jsx`, ensure the import line includes `earliestWindowStart` (from Task 7), then replace the placeholder `export default function GoalSection() { return null }` with:

```jsx
// Demo rows: registry seed targets, all "no data yet", so demo shows the layout.
function demoRowsFor(business) {
  return METRIC_REGISTRY.filter((m) => m.business_id === business).map((m) => ({
    metric_key: m.metric_key,
    label: m.label,
    cadence: m.cadence,
    target: m.seedTarget,
    actual: null,
  }))
}

function SkeletonColumn({ expanded }) {
  return (
    <div className={`rounded-card border border-line bg-panel ${expanded ? 'w-full' : ''}`}>
      <div className="border-b border-line px-4 py-3">
        <div className="h-3.5 w-16 rounded bg-line" />
      </div>
      <div className="divide-y divide-line">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-2.5">
            <div className="h-3 flex-1 rounded bg-line" />
            <div className="h-1.5 w-24 flex-none rounded-full bg-line sm:w-32" />
            <div className="h-3 w-16 flex-none rounded bg-line" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function GoalSection() {
  const { biz } = useBusiness()
  const businesses = biz === 'all' ? ['bay', 'mpg'] : [biz]
  const expanded = businesses.length === 1

  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(!isDemoMode)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (isDemoMode) return
    let alive = true
    ;(async () => {
      setLoading(true)
      setError(null)
      try {
        const now = Date.now()
        const sinceIso = new Date(earliestWindowStart(now)).toISOString()

        const [targetsRes, actRes, dealsRes, stagesRes] = await Promise.all([
          supabase.from('goal_targets').select('business_id, metric_key, target, cadence').in('business_id', businesses),
          supabase.from('activities').select('business_id, type, occurred_at').in('business_id', businesses).gte('occurred_at', sinceIso),
          supabase.from('deals').select('business_id, stage_id, stage_entered_at, status').in('business_id', businesses),
          supabase.from('stages').select('id, name, is_won, is_lost'),
        ])
        // Existence probes: does each business have ANY activities/deals ever?
        const existResults = await Promise.all(
          businesses.flatMap((b) => [
            supabase.from('activities').select('id', { count: 'exact', head: true }).eq('business_id', b),
            supabase.from('deals').select('id', { count: 'exact', head: true }).eq('business_id', b),
          ]),
        )
        if (!alive) return

        const firstErr =
          targetsRes.error || actRes.error || dealsRes.error || stagesRes.error || existResults.find((r) => r.error)?.error
        if (firstErr) {
          setError(firstErr.message)
          return
        }

        const groupBy = (arr) =>
          arr.reduce((m, r) => ((m[r.business_id] ||= []).push(r), m), {})
        const stagesById = Object.fromEntries((stagesRes.data || []).map((s) => [s.id, s]))

        const hasActivities = {}
        const hasDeals = {}
        businesses.forEach((b, i) => {
          hasActivities[b] = (existResults[i * 2].count || 0) > 0
          hasDeals[b] = (existResults[i * 2 + 1].count || 0) > 0
        })

        const data = {
          activities: groupBy(actRes.data || []),
          hasActivities,
          deals: groupBy(dealsRes.data || []),
          hasDeals,
          stagesById,
        }
        setRows(computeGoalRows(targetsRes.data || [], data, now))
      } catch (e) {
        if (alive) setError(String(e?.message || e))
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
    // Re-fetch when the visible-business set changes.
  }, [biz]) // eslint-disable-line react-hooks/exhaustive-deps

  const rowsFor = (b) =>
    isDemoMode ? demoRowsFor(b) : rows.filter((r) => r.business_id === b)

  return (
    <section className="mt-6">
      <h3 className="mb-3 text-sm font-semibold text-muted">Weekly &amp; Monthly Goals</h3>

      {error && (
        <div className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
          {error}
        </div>
      )}

      <div className={`grid gap-3.5 ${expanded ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2'}`}>
        {loading
          ? businesses.map((b) => <SkeletonColumn key={b} expanded={expanded} />)
          : businesses.map((b) => (
              <GoalColumn key={b} business={b} rows={rowsFor(b)} expanded={expanded} />
            ))}
      </div>
    </section>
  )
}
```

- [ ] **Step 6: Verify it compiles**

Run: `npm run build`
Expected: build succeeds, no unused-import or missing-export errors.

- [ ] **Step 7: Commit**

```bash
git add src/lib/goals.js src/lib/goals.test.js src/components/GoalSection.jsx
git commit -m "Phase 12: GoalSection container — fetch, filter collapse, skeleton, demo"
```

---

### Task 9: Wire `GoalSection` into the Overview

The band sits directly below the KPI cards and above the Active Workbench in every view. `GoalSection` reads the filter from context, so the same element works in the All, Bayway, MPG, and demo views.

**Files:**
- Modify: `src/pages/Overview.jsx`

- [ ] **Step 1: Import the component**

In `src/pages/Overview.jsx`, add after the existing `BizBadge` import (around line 4):

```jsx
import GoalSection from '../components/GoalSection'
```

- [ ] **Step 2: Add `<GoalSection />` to `AllOverview`**

In `AllOverview`, between the KPI grid `</div>` and the `<AttentionCard ... />` (around line 257–259), insert:

```jsx
          <GoalSection />
```

So it reads:

```jsx
            <SplitKpi label="In nurture" split={kpis.nurture} />
          </div>

          <GoalSection />

          <AttentionCard
            rows={merged}
            dotClass="grad-dual"
            empty="Nothing needs attention right now."
          />
```

- [ ] **Step 3: Add `<GoalSection />` to `BayOverview`**

In `BayOverview`, after the `<p>` nurture footnote and before `<AttentionCard>` (around line 344–346), insert `<GoalSection />`:

```jsx
          <p className="mt-2.5 text-[11.5px] text-dim">
            <span className="num font-semibold text-muted">{kpis.nurture}</span> in nurture
          </p>

          <GoalSection />

          <AttentionCard
            rows={workbench}
            dotStyle={{ background: 'var(--bay)' }}
            empty="No active loans — add stages in FollowUpBoss."
          />
```

- [ ] **Step 4: Add `<GoalSection />` to `MpgOverview`**

In `MpgOverview`, after the MPG footnote `<p>` and before `<AttentionCard>` (around line 424–428), insert `<GoalSection />`:

```jsx
          <p className="mt-2.5 text-[11.5px] text-dim">
            MPG pipeline is lead-stage today — deals appear here once opened in Zoho.
          </p>

          <GoalSection />

          <AttentionCard
            rows={workbench}
            dotStyle={{ background: 'var(--mpg)' }}
            empty="No MPG leads yet — add them in Zoho CRM."
          />
```

- [ ] **Step 5: Add `<GoalSection />` to `DemoOverview`**

In `DemoOverview`, after the KPI grid `</div>` (around line 459) and before the Active Workbench card, insert:

```jsx
      </div>

      <GoalSection />

      <div className="mt-5 rounded-card border border-line bg-panel">
```

- [ ] **Step 6: Verify build + tests**

Run: `npm run build && npm run test`
Expected: build succeeds; all suites pass (existing suites + the new `goals.test.js`).

- [ ] **Step 7: Commit**

```bash
git add src/pages/Overview.jsx
git commit -m "Phase 12: render Goals band below KPIs in every Overview view"
```

---

### Task 10: Apply the migration + smoke-verify the band

Land the table in Supabase, then confirm the band renders and collapses correctly against live data (or the honest "no data yet" state).

**Files:** none (verification + DB apply).

- [ ] **Step 1: Apply the migration to Supabase**

Apply `supabase/migrations/0012_goal_targets.sql` against project ref `cnmipfxwqnbtkohfixkf` (Supabase SQL editor, or `supabase db push` if the CLI is linked). Then confirm the seed:

Run this in the SQL editor:
```sql
select business_id, metric_key, target, cadence from goal_targets order by business_id, metric_key;
```
Expected: 7 rows — 4 `bay`, 3 `mpg`, matching Section 3 of the spec.

- [ ] **Step 2: Smoke-test the "All" view**

Run: `npm run dev` (port 5199), sign in, land on the Overview with the filter set to **All**.
Expected: a "Weekly & Monthly Goals" band below the KPI cards, two columns — **Bayway** (green header, left) and **MPG** (blue header, right) — each with its metric rows. Bayway `Calls made` shows a real `n/50` if FUB activities are synced; outcome rows show `—/target` + "no data yet" until the `deals`/`stages` tables are populated (expected per spec Section 9).

- [ ] **Step 3: Smoke-test the collapse behavior**

Switch the business filter to **Bayway**, then **MPG**.
Expected: only the active column renders, full width; the other collapses away. Row accent stays the business's own color in every view.

- [ ] **Step 4: Confirm the four row states read correctly**

Verify against live data (or temporarily seed an activity/deal in Supabase to exercise each): a met row pins its bar full and tints its number the accent; an in-progress row shows a partial bar; a synced-zero row shows `0/target` with an empty bar and no hint; a no-data row shows `—/target` with the muted "no data yet" hint. These transitions are already unit-covered by `goalRowView` in `goals.test.js`; this step confirms the wiring.

- [ ] **Step 5: Final commit (if any doc/notes changed)**

If Steps 1–4 surfaced no code changes, nothing to commit. Otherwise commit fixes with a `Phase 12:` message. Do **not** push unless the user asks.

---

## Self-review notes (verification of this plan against the spec)

- **Section 3 metrics (locked):** all seven appear in `METRIC_REGISTRY` (Task 3) and the seed (Task 1) with matching targets/cadences. ✅
- **Section 4 layout:** band below KPIs / above workbench (Task 9); Bayway-left-green / MPG-right-blue and collapse-on-filter (Task 8 `GoalColumn`/`GoalSection`); row accent from the row's own business, not the global filter (Task 7 `ACCENT[business]`). ✅
- **Section 5 components:** `GoalSection` (container, reads context, wires data → presentation, owns no math), `GoalColumn` (business + rows props), `GoalRow` (presentational, props-only, four states). ✅
- **Section 6 states:** skeleton while loading (Task 8 `SkeletonColumn`); real-zero vs null distinction (Tasks 4–6); met pin; collapse. ✅
- **Section 7 data flow:** browser reads only Supabase tables; activity vs outcome selectors; weekly=Monday / monthly=1st local windows; targets from `goal_targets`, not constants. ✅
- **Section 8 testing:** `GoalRow` states via `goalRowView`; window math across month + Sunday→Monday boundaries; selectors count only in-window/in-business/correct-type-or-stage rows and return null vs 0; filter collapse is exercised in Task 10 smoke (no rendering-test harness exists, so it is verified live rather than unit-tested). ✅
- **Section 9 dependencies:** outcome rows degrade to "no data yet" until `deals`/`stages` populate — encoded as the null path, surfaced honestly. ✅
```
