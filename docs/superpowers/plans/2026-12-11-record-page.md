# Record page (borrower and merchant) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the small PersonSheet popup with one `RecordPage` for both books. It opens as a side panel from any name, expands to `/people/:id`, and is full screen on phone. It shows a header with Call / Text / Email / Book / Move stage, the next-step card, the stage track, facts (Arive read-only, quick fields, or Zoho write-back), people, docs, "Where it stands", the timeline, and a command box with a confirm preview.

**Architecture:**
- **Pure logic in `src/lib`, each with unit tests:** `recordFacts.js`, `stageTrack.js`, `recordState.js`, `timeline.js`, `outcomes.js`, `parseRecordCommand` in `voiceTask.js`.
- **One data hook,** `useRecord.js`.
- **UI** in `src/components/record/`.
- **Hosts:** `RecordHost.jsx` replaces `PersonSheetHost` in Layout. `PersonSheet.jsx` becomes a thin shim, so its two dozen importers and test mocks keep working.
- **Server:**
  - one new crm-action action, `set_fields` (MPG Zoho fields only);
  - one new edge function, `where-it-stands` (nightly, and after a call);
  - migrations 0085 and 0086.

**Spec:** `docs/superpowers/specs/2026-12-10-record-page-design.md` (with visual notes). Style: `2026-12-11-relate-restyle-design.md`. **Needs:** the navigation plan (People section, `/people/*`), and the pipeline plan (`quiet.js`, `boardGroups.js`, `closingColumns.js`).

**Decisions made while planning (in addition to the spec):**
- **MPG facts map to Zoho Leads fields that already exist.** They were checked live on 2026-12-11.

  | Fact | Zoho field | Type | Editable |
  |---|---|---|---|
  | Monthly volume | `Monthly_Volume_1` | currency | yes |
  | Current processor | `Current_Processor` | picklist | yes |
  | Pricing | `Dual_Pricing` | boolean: "Dual pricing" or "Standard" | yes |
  | Statement status | `Statement_Status` | picklist | yes |
  | POS | `Software` ("Software/Manufacturer") | text | yes |
  | Source | `Lead_Source` | picklist | no, read-only |

  No new Zoho fields are created.
- **Bayway Arive facts:** loan amount, purpose, program (`loan_type` + term), rate lock (`lock_expires_on`), lender, target close (`firm_closing_on`) and source. The Arive import has no purchase price, so **Purpose** takes that slot.
- **Sync events** come from a new `contact_stage_events` table. A trigger fills it whenever `contacts.stage_key` changes, from a sync or a Move. Tag-only changes aren't recorded; nothing stores them today.
- **Bot chip:**
  - Shows when the person has a `bot_drafts` row from the last 14 days.
  - Reads "Bot paused: you're talking to {first name}" when a human touch is newer than the newest draft.
  - Otherwise reads "Bot is following up". The Duet plan adds the real pause flag later.
- **Where it stands** is written by a new `where-it-stands` function into `contact_summaries`:
  - Nightly at 3:30 AM Central, for on-board contacts (cap 200).
  - After a call: the app calls it for that one person when an outcome is logged from the record page.
  - Uses Haiku with thinking off and the same plain-voice rules as the opportunity notes. Without `ANTHROPIC_API_KEY` it writes a template sentence.
  - Priority Leads' `ai_note` was never built, so it isn't reused.
- **Done uses a new four-outcome sheet:** Talked, Voicemail, No answer, Bad number.
  - It is `OutcomeSheet` + `outcomes.js`, built here because this page is its first user. The Today plan reuses it and adds the 5-try stop.
  - Talked logs to the CRM as `Interested`, one of FUB's six fixed outcomes, so it counts as a conversation.
- **Command times:** CRM tasks are date-only through crm-action. A time in a command ("Friday 10am") also adds a timed follow-up to `contact_events`, the existing calendar plus reminder, through `followUpEventRow`.
- **The assistant login** gets Call, Text and Email. Book, Move stage and quick fields are hidden. Temperature is read-only. The command box takes notes and tasks only. Done completes the task (she can't log calls). This matches what crm-action already allows her.
- **MPG docs block** shows Zoho's Statement status. Zoho has no "reviewed" value, so requested and received map to Not yet provided and Uploaded.

**Tech Stack:** React 18, React Router 6, Tailwind (locked scale), Supabase JS, Postgres, Deno edge functions, Anthropic Messages API, Vitest (+ jsdom).

---

## Files

- **Create:**
  - `supabase/migrations/0085_record_page.sql`
  - `supabase/migrations/0086_where_it_stands_cron.sql`
  - `src/lib/recordMigration.test.js`
- **Create:** `src/lib/recordFacts.js` (+ test)
- **Modify:** `src/lib/boardGroups.js` (export the groups). **Create:** `src/lib/stageTrack.js` (+ test)
- **Create:** `src/lib/recordState.js` (+ test)
- **Create:** `src/lib/timeline.js` (+ test)
- **Modify:** `src/lib/voiceTask.js`, `src/lib/voiceTask.test.js`
- **Create:** `src/lib/outcomes.js` (+ test)
- **Modify** (crm-action `set_fields`):
  - `supabase/functions/_shared/zoho-write.ts`, `supabase/functions/_shared/write-builders.test.js`
  - `supabase/functions/crm-action/plan.ts`, `plan.test.js`, `crm.ts`, `run.ts`, `run.test.js`
  - `src/lib/crmActions.js`, `src/lib/crmActions.test.js`
- **Create** (where-it-stands):
  - `supabase/functions/_shared/where-it-stands.ts`, `supabase/functions/_shared/where-it-stands.test.js`
  - `supabase/functions/where-it-stands/index.ts`
  - `src/lib/summaries.js`
- **Modify:** `supabase/functions/deploy.json`
- **Create:** `src/lib/useRecord.js`
- **Create:**
  - `src/components/OutcomeSheet.jsx` (+ render test)
  - `src/components/record/RecordBlocks.jsx`, `src/components/record/RecordTimeline.jsx`, `src/components/record/RecordPage.jsx`, `src/components/record/RecordPage.render.test.jsx`
- **Create:** `src/components/RecordHost.jsx`, `src/pages/PersonPage.jsx`
- **Modify:**
  - `src/components/PersonSheet.jsx` (shim), `src/components/Layout.jsx`, `src/App.jsx`
  - `src/lib/roles.js` (+ test), `src/components/ScheduleEvent.jsx`
- **Delete:** `src/components/PersonSheet.render.test.jsx` (its replacement is `RecordPage.render.test.jsx`)

Commands: `npx vitest run <path>`, `npx vitest run`, `npx vite build`.

---

### Task 1: Migration 0085 (quick facts, summaries, stage events)

**Files:** Create `supabase/migrations/0085_record_page.sql`, `src/lib/recordMigration.test.js`

- [ ] **Step 1: Write the failing test** (`src/lib/recordMigration.test.js`)

```js
// Migration 0085: three owner-only tables and the stage-event trigger.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const sql = readFileSync(fileURLToPath(new URL('../../supabase/migrations/0085_record_page.sql', import.meta.url)), 'utf8')

describe('migration 0085', () => {
  it('creates the three tables', () => {
    for (const t of ['lead_quick_facts', 'contact_summaries', 'contact_stage_events']) {
      expect(sql).toMatch(new RegExp(`create table if not exists public\\.${t}`))
      expect(sql).toMatch(new RegExp(`alter table public\\.${t} enable row level security`))
    }
  })
  it('limits quick facts to the four fields', () => {
    expect(sql).toMatch(/field in \('price_range', 'program', 'timeline', 'credit_range'\)/)
  })
  it('keeps every policy owner-only', () => {
    const policies = [...sql.matchAll(/create policy[^;]+;/g)].map((m) => m[0])
    expect(policies.length).toBe(3)
    for (const p of policies) expect(p).toMatch(/public\.is_owner\(\)/)
  })
  it('logs a stage_key change', () => {
    expect(sql).toMatch(/after update of stage_key on public\.contacts/)
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/recordMigration.test.js`
Expected: FAIL, file not found.

- [ ] **Step 3: Write the migration** (`supabase/migrations/0085_record_page.sql`)

```sql
-- Record page (spec 2026-12-10 record page).
-- 1. lead_quick_facts: four editable fields on a Bayway lead before an Arive
--    file exists. Hidden (not deleted) once a loan matches.
-- 2. contact_summaries: "Where it stands", written by the where-it-stands
--    function (service role). The app only reads.
-- 3. contact_stage_events: every observed stage change (sync or Move), shown
--    as a hidden-by-default "sync event" on the timeline.

create table if not exists public.lead_quick_facts (
  contact_id uuid not null references public.contacts(id) on delete cascade,
  field      text not null check (field in ('price_range', 'program', 'timeline', 'credit_range')),
  value      text not null check (length(value) between 1 and 120),
  updated_at timestamptz not null default now(),
  primary key (contact_id, field)
);
alter table public.lead_quick_facts enable row level security;
drop policy if exists "owner all lead_quick_facts" on public.lead_quick_facts;
create policy "owner all lead_quick_facts" on public.lead_quick_facts
  for all to authenticated using (public.is_owner()) with check (public.is_owner());

create table if not exists public.contact_summaries (
  contact_id   uuid primary key references public.contacts(id) on delete cascade,
  summary      text not null,
  source       text not null default 'nightly' check (source in ('nightly', 'after_call')),
  generated_at timestamptz not null default now()
);
alter table public.contact_summaries enable row level security;
drop policy if exists "owner read contact_summaries" on public.contact_summaries;
create policy "owner read contact_summaries" on public.contact_summaries
  for select to authenticated using (public.is_owner());

create table if not exists public.contact_stage_events (
  id         bigserial primary key,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  from_stage text,
  to_stage   text,
  at         timestamptz not null default now()
);
create index if not exists contact_stage_events_contact_idx on public.contact_stage_events (contact_id, at desc);
alter table public.contact_stage_events enable row level security;
drop policy if exists "owner read contact_stage_events" on public.contact_stage_events;
create policy "owner read contact_stage_events" on public.contact_stage_events
  for select to authenticated using (public.is_owner());

-- contacts_track_stage (0029) sets stage_key BEFORE the row is written; this
-- runs AFTER, so it sees the final value.
create or replace function public.log_contact_stage() returns trigger
language plpgsql as $$
begin
  if new.stage_key is distinct from old.stage_key then
    insert into public.contact_stage_events (contact_id, from_stage, to_stage)
    values (new.id, old.stage_key, new.stage_key);
  end if;
  return new;
end $$;

drop trigger if exists contact_stage_log on public.contacts;
create trigger contact_stage_log after update of stage_key on public.contacts
  for each row execute function public.log_contact_stage();
```

`after update of stage_key` fires when stage_key is in the UPDATE's column list. The before-trigger assigns `new.stage_key` on every update, and Postgres treats a column assigned by a BEFORE trigger as updated for `UPDATE OF`. If a live check shows events missing after a sync, change the trigger to plain `after update on public.contacts` (the function already compares old and new).

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/recordMigration.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0085_record_page.sql src/lib/recordMigration.test.js
git commit -m "feat(record): migration 0085 quick facts, summaries, stage events"
```

---

### Task 2: `recordFacts.js`

**Files:** Create `src/lib/recordFacts.js`, `src/lib/recordFacts.test.js`

- [ ] **Step 1: Write the failing tests** (`src/lib/recordFacts.test.js`)

```js
import { describe, it, expect } from 'vitest'
import { QUICK_FIELDS, MPG_FIELDS, matchLoan, factsFor, zohoValue, quickFactsMap } from './recordFacts'

const NOW = new Date('2026-12-10T09:00:00').getTime()
const loan = (o = {}) => ({
  id: 'L1', contact_id: 'c1', amount: 384000, purpose: 'Purchase', loan_type: 'Conventional', term_months: 360,
  lock_expires_on: '2026-12-20', lender: 'UWM', firm_closing_on: '2026-12-29', last_seen_at: '2026-12-09T14:00:00Z',
  updated_at: '2026-12-09T14:00:00Z', scenario_auto: false, scenario_override: null, ...o,
})

describe('matchLoan', () => {
  it('picks the newest real loan for the contact', () => {
    const loans = [loan({ id: 'old', updated_at: '2026-01-01' }), loan({ id: 'new' }), loan({ id: 'sc', scenario_auto: true, updated_at: '2026-12-30' }), loan({ id: 'x', contact_id: 'c2' })]
    expect(matchLoan(loans, 'c1').id).toBe('new')
    expect(matchLoan(loans, 'c9')).toBeNull()
  })
})

describe('factsFor', () => {
  it('Bayway with an Arive file: read-only loan facts, labeled with the import date', () => {
    const f = factsFor({ biz: 'bay', loan: loan(), quick: { program: 'FHA' }, source: 'Zillow', now: NOW })
    expect(f.mode).toBe('arive')
    expect(f.note).toBe('From Arive, imported Dec 9')
    expect(f.items.map((i) => [i.label, i.value])).toEqual([
      ['Loan amount', '$384,000'],
      ['Purpose', 'Purchase'],
      ['Program', 'Conventional 30 yr'],
      ['Rate lock', 'Locked, expires Dec 20'],
      ['Lender', 'UWM'],
      ['Target close', 'Dec 29'],
      ['Source', 'Zillow'],
    ])
    expect(f.items.every((i) => !i.editable)).toBe(true)
  })
  it('says when a lock has expired or is missing', () => {
    expect(factsFor({ biz: 'bay', loan: loan({ lock_expires_on: '2026-12-01' }), now: NOW }).items[3].value).toBe('Expired Dec 1')
    expect(factsFor({ biz: 'bay', loan: loan({ lock_expires_on: null }), now: NOW }).items[3].value).toBe('Not locked')
  })
  it('Bayway with no Arive file: the four quick fields, editable', () => {
    const f = factsFor({ biz: 'bay', loan: null, quick: { program: 'FHA' }, source: 'Zillow', now: NOW })
    expect(f.mode).toBe('quick')
    expect(f.items.map((i) => i.key)).toEqual(['price_range', 'program', 'timeline', 'credit_range', 'source'])
    expect(f.items.find((i) => i.key === 'program')).toMatchObject({ value: 'FHA', editable: true, options: QUICK_FIELDS[1].options })
    expect(f.items.at(-1)).toMatchObject({ key: 'source', editable: false })
  })
  it('MPG: Zoho fields, editable except Source', () => {
    const raw = { Monthly_Volume_1: 42000, Current_Processor: 'Square', Dual_Pricing: true, Statement_Status: '-None-', Software: 'Toast', Lead_Source: 'Facebook' }
    const f = factsFor({ biz: 'mpg', raw, now: NOW })
    expect(f.mode).toBe('zoho')
    expect(f.items.map((i) => [i.key, i.value, i.editable])).toEqual([
      ['Monthly_Volume_1', '$42,000', true],
      ['Current_Processor', 'Square', true],
      ['Dual_Pricing', 'Dual pricing', true],
      ['Statement_Status', '', true],
      ['Software', 'Toast', true],
      ['Lead_Source', 'Facebook', false],
    ])
  })
})

describe('zohoValue', () => {
  it('turns the shown value back into what Zoho stores', () => {
    expect(zohoValue('Monthly_Volume_1', '$42,500')).toBe(42500)
    expect(zohoValue('Monthly_Volume_1', '')).toBeNull()
    expect(zohoValue('Dual_Pricing', 'Dual pricing')).toBe(true)
    expect(zohoValue('Dual_Pricing', 'Standard')).toBe(false)
    expect(zohoValue('Current_Processor', 'Clover')).toBe('Clover')
    expect(zohoValue('Software', '  ')).toBeNull()
  })
})

describe('quickFactsMap', () => {
  it('maps rows to field -> value', () => {
    expect(quickFactsMap([{ field: 'program', value: 'VA' }, { field: 'timeline', value: 'Now' }])).toEqual({ program: 'VA', timeline: 'Now' })
  })
})

it('MPG_FIELDS mark Lead_Source read-only only', () => {
  expect(MPG_FIELDS.filter((f) => f.readOnly).map((f) => f.key)).toEqual(['Lead_Source'])
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/recordFacts.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/lib/recordFacts.js`)

```js
// The record page's Facts block (spec 2026-12-10 record page, "Facts").
// Bayway with an Arive file: read-only loan facts. Bayway without one: four
// quick fields saved in lead_quick_facts. MPG: Zoho Leads fields, written back
// through crm-action set_fields. Pure, no I/O.
import { isScenario } from './loans'
import { localDateKey } from './crmActions'

export const QUICK_FIELDS = [
  { key: 'price_range', label: 'Price range', placeholder: '$350K to $400K' },
  { key: 'program', label: 'Program', options: ['Conventional', 'FHA', 'VA', 'USDA', 'DSCR', 'Bank statement', 'P&L', 'Other'] },
  { key: 'timeline', label: 'Timeline', options: ['Now', '1 to 3 months', '3 to 6 months', '6+ months'] },
  { key: 'credit_range', label: 'Credit range', options: ['Under 620', '620 to 679', '680 to 739', '740+'] },
]

// Zoho Leads API names, checked against the live org on 2026-12-11.
export const MPG_FIELDS = [
  { key: 'Monthly_Volume_1', label: 'Monthly volume', type: 'money' },
  {
    key: 'Current_Processor',
    label: 'Current processor',
    options: ['Square', 'Toast', 'Clover', 'Stripe', 'My Bank', 'Not yet taking cards', 'Not sure', 'Someone else'],
  },
  { key: 'Dual_Pricing', label: 'Pricing', type: 'bool', options: ['Dual pricing', 'Standard'] },
  { key: 'Statement_Status', label: 'Statement status', options: ['Uploaded', 'Sending by text', 'Not yet provided'] },
  { key: 'Software', label: 'POS' },
  { key: 'Lead_Source', label: 'Source', readOnly: true },
]

const money = (n) => (n == null || n === '' || !Number.isFinite(Number(n)) ? '' : `$${Math.round(Number(n)).toLocaleString('en-US')}`)
const day = (iso) => (iso ? new Date(`${String(iso).slice(0, 10)}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '')

// The newest real (not scenario) Arive loan matched to this contact.
export function matchLoan(loans, contactId) {
  const mine = (loans || []).filter((l) => l.contact_id === contactId && !isScenario(l))
  return mine.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))[0] || null
}

const programLabel = (l) => [l.loan_type, l.term_months ? `${Math.round(l.term_months / 12)} yr` : null].filter(Boolean).join(' ')

function lockLabel(l, now) {
  if (!l.lock_expires_on) return 'Not locked'
  return l.lock_expires_on < localDateKey(new Date(now)) ? `Expired ${day(l.lock_expires_on)}` : `Locked, expires ${day(l.lock_expires_on)}`
}

function mpgDisplay(f, v) {
  if (v == null || v === '-None-') return ''
  if (f.type === 'money') return money(v)
  if (f.type === 'bool') return v === true ? 'Dual pricing' : v === false ? 'Standard' : ''
  return String(v)
}

// { mode: 'arive' | 'quick' | 'zoho', note, items: [{ key, label, value, editable, options?, placeholder? }] }
export function factsFor({ biz, loan = null, quick = {}, raw = {}, source = null, now = Date.now() }) {
  if (biz === 'mpg') {
    return {
      mode: 'zoho',
      note: 'Saves to Zoho',
      items: MPG_FIELDS.map((f) => ({ key: f.key, label: f.label, value: mpgDisplay(f, raw?.[f.key]), editable: !f.readOnly, options: f.options, type: f.type })),
    }
  }
  const src = { key: 'source', label: 'Source', value: source || '—', editable: false }
  if (loan) {
    return {
      mode: 'arive',
      note: `From Arive, imported ${day(loan.last_seen_at || loan.updated_at)}`,
      items: [
        { key: 'amount', label: 'Loan amount', value: money(loan.amount) || '—' },
        { key: 'purpose', label: 'Purpose', value: loan.purpose || '—' },
        { key: 'program', label: 'Program', value: programLabel(loan) || '—' },
        { key: 'lock', label: 'Rate lock', value: lockLabel(loan, now) },
        { key: 'lender', label: 'Lender', value: loan.lender || '—' },
        { key: 'close', label: 'Target close', value: day(loan.firm_closing_on) || '—' },
        src,
      ].map((i) => ({ editable: false, ...i })),
    }
  }
  return {
    mode: 'quick',
    note: 'No Arive file yet',
    items: [
      ...QUICK_FIELDS.map((f) => ({ key: f.key, label: f.label, value: quick[f.key] || '', editable: true, options: f.options, placeholder: f.placeholder })),
      src,
    ],
  }
}

// The shown value -> what Zoho stores (null clears the field).
export function zohoValue(key, shown) {
  const f = MPG_FIELDS.find((x) => x.key === key)
  const s = String(shown ?? '').trim()
  if (!f || s === '') return null
  if (f.type === 'money') {
    const n = Number(s.replace(/[^\d.]/g, ''))
    return Number.isFinite(n) ? n : null
  }
  if (f.type === 'bool') return s === 'Dual pricing' ? true : s === 'Standard' ? false : null
  return s
}

export const quickFactsMap = (rows) => Object.fromEntries((rows || []).map((r) => [r.field, r.value]))
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/recordFacts.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/recordFacts.js src/lib/recordFacts.test.js
git commit -m "feat(record): recordFacts (Arive, quick fields, Zoho fields)"
```

---

### Task 3: Stage track

**Files:** Modify `src/lib/boardGroups.js`; Create `src/lib/stageTrack.js`, `src/lib/stageTrack.test.js`

- [ ] **Step 1: Export the board groups** (in `src/lib/boardGroups.js`, from the pipeline plan)

Change `const GROUPS = [` to `export const BOARD_GROUPS = [`, and replace the one use `for (const g of GROUPS)` with `for (const g of BOARD_GROUPS)`.

- [ ] **Step 2: Write the failing tests** (`src/lib/stageTrack.test.js`)

```js
import { describe, it, expect } from 'vitest'
import { stageTrack } from './stageTrack'

const states = (t) => t.groups.flatMap((g) => g.segments.map((s) => `${s.label}:${s.state}`))

describe('stageTrack', () => {
  it('Bayway: passed, current, upcoming across Lead / In process / Closing', () => {
    const t = stageTrack('bay', 'Pre-Approved', null)
    expect(t.groups.map((g) => g.label)).toEqual(['Lead', 'In process', 'Closing'])
    expect(states(t)).toEqual([
      'New Lead:passed', 'Attempted:passed', 'Contacted/Working:passed', 'Application/Estimate Sent:passed',
      'Application Received:passed', 'Pre-Approved:current', 'Disclosed:upcoming',
      'Processing:upcoming', 'Clear to Close:upcoming', 'Funded:upcoming',
    ])
    expect(t.offTrack).toBe(false)
  })
  it('an Arive loan in closing sets the stage', () => {
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'processing' }).current).toBe('Processing')
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'closing' }).current).toBe('Clear to Close')
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'funded', funded_on: '2026-12-03' }).current).toBe('Funded this month')
    expect(stageTrack('bay', 'Disclosed', { stage_group: 'prospect' }).current).toBe('Disclosed')
  })
  it('MPG uses its own stages', () => {
    const t = stageTrack('mpg', 'Open', null)
    expect(states(t)).toEqual(['Not Contacted:passed', 'Initial Lead Follow Up:passed', 'Open:current', 'Submitted:upcoming', 'Approved:upcoming'])
  })
  it('Nurture and Lost are off the track', () => {
    const t = stageTrack('bay', 'Nurture / Credit Repair', null)
    expect(t.offTrack).toBe(true)
    expect(states(t).every((s) => s.endsWith(':upcoming'))).toBe(true)
  })
})
```

- [ ] **Step 3: Run and see it fail**

Run: `npx vitest run src/lib/stageTrack.test.js`
Expected: FAIL, module not found.

- [ ] **Step 4: Implement** (`src/lib/stageTrack.js`)

```js
// The record page's stage track (spec 2026-12-10 record page, "Stage track"):
// Lead / In process / Closing, the same groups as the board headers. An
// Arive loan past the prospect stages sets the Bayway stage. Pure.
import { BOARD_GROUPS } from './boardGroups'

const MPG_GROUPS = [
  { key: 'lead', label: 'Lead', stages: ['Not Contacted', 'Initial Lead Follow Up'] },
  { key: 'process', label: 'In process', stages: ['Open', 'Submitted'] },
  { key: 'closing', label: 'Closing', stages: ['Approved'] },
]

function currentStage(biz, stage, loan) {
  if (biz !== 'bay' || !loan) return stage
  if (loan.funded_on || loan.stage_group === 'funded') return 'Funded this month'
  if (loan.stage_group === 'closing') return 'Clear to Close'
  if (loan.stage_group === 'processing') return 'Processing'
  return stage
}

export function stageTrack(biz, stage, loan) {
  const groups = biz === 'mpg' ? MPG_GROUPS : BOARD_GROUPS
  const current = currentStage(biz, stage, loan)
  const flat = groups.flatMap((g) => g.stages)
  const at = flat.indexOf(current)
  const state = (s) => (at === -1 ? 'upcoming' : flat.indexOf(s) < at ? 'passed' : s === current ? 'current' : 'upcoming')
  return {
    current,
    offTrack: at === -1,
    groups: groups.map((g) => ({
      key: g.key,
      label: g.label,
      segments: g.stages.map((s) => ({ stage: s, label: s === 'Funded this month' ? 'Funded' : s, state: state(s) })),
    })),
  }
}
```

- [ ] **Step 5: Run and see it pass**

Run: `npx vitest run src/lib/stageTrack.test.js src/lib/boardGroups.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/boardGroups.js src/lib/stageTrack.js src/lib/stageTrack.test.js
git commit -m "feat(record): stage track"
```

---

### Task 4: `recordState.js` (next step, bot chip, docs text, move targets)

**Files:** Create `src/lib/recordState.js`, `src/lib/recordState.test.js`

- [ ] **Step 1: Write the failing tests**

```js
import { describe, it, expect } from 'vitest'
import { nextStepFor, botState, docsReminderText, moveTargets } from './recordState'

// 2026-12-10 is a Thursday.
const NOW = new Date('2026-12-10T09:00:00').getTime()
const at = (d, t = '15:00:00') => new Date(`${d}T${t}`).toISOString()

describe('nextStepFor', () => {
  it('takes the earliest open task and says how late it is', () => {
    const tasks = [{ id: 'b', title: 'Send LE', due_at: at('2026-12-12') }, { id: 'a', title: 'Call about rate lock', due_at: at('2026-12-08') }]
    expect(nextStepFor({ tasks, stage: 'Disclosed', biz: 'bay', now: NOW })).toEqual({
      kind: 'task', taskId: 'a', title: 'Call about rate lock', dueAt: at('2026-12-08'), overdue: 2, label: '2 days overdue',
    })
  })
  it('due today and due later', () => {
    expect(nextStepFor({ tasks: [{ id: 'a', title: 'x', due_at: at('2026-12-10') }], stage: 'Open', biz: 'mpg', now: NOW }).label).toBe('Due today')
    expect(nextStepFor({ tasks: [{ id: 'a', title: 'x', due_at: at('2026-12-15') }], stage: 'Open', biz: 'mpg', now: NOW }).label).toBe('Due Tue, Dec 15')
  })
  it('falls back to the call cadence, then to none', () => {
    expect(nextStepFor({ tasks: [], stage: 'Attempted', biz: 'bay', now: NOW })).toMatchObject({ kind: 'cadence', title: 'Next call attempt' })
    expect(nextStepFor({ tasks: [], stage: 'Pre-Approved', biz: 'bay', now: NOW })).toEqual({ kind: 'none' })
  })
})

describe('botState', () => {
  const drafts = [{ created_at: '2026-12-08T10:00:00Z' }, { created_at: '2026-12-09T10:00:00Z' }]
  it('is null with no recent drafts', () => {
    expect(botState({ drafts: [], lastTouchAt: null, name: 'Marcus Ramirez' })).toBeNull()
  })
  it('paused when he touched the lead after the newest draft', () => {
    expect(botState({ drafts, lastTouchAt: '2026-12-09T18:00:00Z', name: 'Marcus Ramirez' })).toEqual({ state: 'paused', text: "Bot paused: you're talking to Marcus" })
  })
  it('following up otherwise', () => {
    expect(botState({ drafts, lastTouchAt: '2026-12-08T18:00:00Z', name: 'Marcus Ramirez' })).toEqual({ state: 'active', text: 'Bot is following up' })
  })
})

describe('docsReminderText', () => {
  it('lists every outstanding doc in one plain text', () => {
    expect(docsReminderText('Marcus Ramirez', ['W-2s', 'Bank statements', 'Gift letter'])).toBe(
      'Hi Marcus, quick reminder on what I still need for your file: W-2s, Bank statements and Gift letter. You can text photos back here or email them to me. Thanks.',
    )
    expect(docsReminderText('Marcus', ['W-2s'])).toContain('your file: W-2s.')
  })
})

describe('moveTargets', () => {
  it('lists the book\'s stages without Lost', () => {
    expect(moveTargets('bay').map((t) => t.key)).not.toContain('lost')
    expect(moveTargets('bay')[0]).toEqual({ key: 'new_lead', label: 'New Lead' })
    expect(moveTargets('mpg').map((t) => t.label)).toContain('Initial Lead Follow Up')
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/recordState.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/lib/recordState.js`)

```js
// Small pure helpers behind the record page: the next-step card, the bot
// chip, the docs reminder text and the Move stage menu.
import { isCadenceStage } from './dialList'
import { overdueDays } from './priorityQueue'
import { STAGE_TARGETS } from '../../supabase/functions/_shared/bay-stages.ts'
import { MPG_STAGE_TARGETS } from '../../supabase/functions/_shared/mpg-stages.ts'

const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'them'
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
const dayName = (iso) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })

// { kind: 'task', taskId, title, dueAt, overdue, label } | { kind: 'cadence', ... } | { kind: 'none' }
export function nextStepFor({ tasks, stage, biz, now = Date.now() }) {
  const open = [...(tasks || [])].sort((a, b) => String(a.due_at || '9999').localeCompare(String(b.due_at || '9999')))[0]
  if (open) {
    const late = open.due_at ? overdueDays(open.due_at, now) : null
    const label = late == null ? 'No due date' : late > 0 ? `${plural(late, 'day')} overdue` : late === 0 ? 'Due today' : `Due ${dayName(open.due_at)}`
    return { kind: 'task', taskId: open.id, title: open.title, dueAt: open.due_at, overdue: late > 0 ? late : 0, label }
  }
  if (isCadenceStage(stage, biz)) return { kind: 'cadence', title: 'Next call attempt', label: 'On the call cadence' }
  return { kind: 'none' }
}

// drafts: this person's bot_drafts from the last 14 days.
export function botState({ drafts, lastTouchAt, name }) {
  if (!drafts?.length) return null
  const newest = drafts.map((d) => d.created_at).sort().at(-1)
  if (lastTouchAt && new Date(lastTouchAt) > new Date(newest)) return { state: 'paused', text: `Bot paused: you're talking to ${first(name)}` }
  return { state: 'active', text: 'Bot is following up' }
}

const listAnd = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)

export function docsReminderText(name, docs) {
  return `Hi ${first(name)}, quick reminder on what I still need for your file: ${listAnd(docs)}. You can text photos back here or email them to me. Thanks.`
}

// Move stage menu. Lost needs a reason and stays on the board's Lost zone.
export function moveTargets(biz) {
  const list = biz === 'mpg' ? MPG_STAGE_TARGETS : STAGE_TARGETS
  return list.filter((t) => t.key !== 'lost').map((t) => ({ key: t.key, label: t.label }))
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/recordState.test.js`
Expected: PASS. If `isCadenceStage('Attempted', 'bay')` is false in this codebase, use the stage `dialList.test.js` uses for its cadence case in the fixture instead.

- [ ] **Step 5: Commit**

```bash
git add src/lib/recordState.js src/lib/recordState.test.js
git commit -m "feat(record): next step, bot chip, docs text, move targets"
```

---

### Task 5: Timeline

**Files:** Create `src/lib/timeline.js`, `src/lib/timeline.test.js`

- [ ] **Step 1: Write the failing tests**

```js
import { describe, it, expect } from 'vitest'
import { timelineItems, visibleItems, TABS } from './timeline'

const activities = [
  { id: 'e1', type: 'email', occurred_at: '2026-12-09T15:00:00Z', direction: 'inbound', notes: 'Sent the W-2s' },
  { id: 'e2', type: 'email', occurred_at: '2026-12-09T16:00:00Z', direction: 'outbound', notes: 'Got them, thanks' },
  { id: 'c1', type: 'call', occurred_at: '2026-12-08T15:00:00Z', direction: 'outbound', notes: 'Left Message' },
  { id: 'n1', type: 'note', occurred_at: '2026-12-07T15:00:00Z', direction: null, notes: 'Wants to close before Jan' },
]
const stageEvents = [{ id: 9, from_stage: 'Pre-Approved', to_stage: 'Disclosed', at: '2026-12-08T20:00:00Z' }]

describe('timelineItems', () => {
  it('sorts newest first and renders emails as bubbles, calls and notes as rows', () => {
    const items = timelineItems({ activities, stageEvents })
    expect(items.map((i) => `${i.id}:${i.kind}${i.dir ? `:${i.dir}` : ''}`)).toEqual([
      'e2:bubble:out', 'e1:bubble:in', 'stage-9:sync', 'c1:row', 'n1:row',
    ])
    expect(items.find((i) => i.id === 'stage-9').text).toBe('Stage changed to Disclosed')
  })
})

describe('visibleItems', () => {
  const items = timelineItems({ activities, stageEvents })
  it('hides sync events by default and counts them', () => {
    const v = visibleItems(items, 'conversation', false)
    expect(v.syncCount).toBe(1)
    expect(v.items.some((i) => i.kind === 'sync')).toBe(false)
  })
  it('shows them when asked', () => {
    expect(visibleItems(items, 'conversation', true).items.some((i) => i.kind === 'sync')).toBe(true)
  })
  it('the Notes tab is notes only', () => {
    expect(visibleItems(items, 'notes', true).items.map((i) => i.id)).toEqual(['n1'])
  })
})

it('has the four tabs, Conversation first', () => {
  expect(TABS.map((t) => t.label)).toEqual(['Conversation', 'Notes', 'Tasks', 'Files'])
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/timeline.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/lib/timeline.js`)

```js
// The record page timeline (spec 2026-12-10 record page, "Timeline"). Emails
// and texts are bubbles (in / out), calls, notes and appointments are rows,
// stage changes are sync events (hidden unless asked). Tasks and Files tabs
// render their own components. Pure.
export const TABS = [
  { key: 'conversation', label: 'Conversation' },
  { key: 'notes', label: 'Notes' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'files', label: 'Files' },
]

const BUBBLE = new Set(['email', 'text'])
const LABEL = { call: 'Call', note: 'Note', appointment: 'Appointment', bot_note: 'Bot note', email: 'Email', text: 'Text' }

export function timelineItems({ activities = [], stageEvents = [] }) {
  const items = [
    ...activities.map((a) => ({
      id: a.id,
      type: a.type,
      label: LABEL[a.type] || a.type,
      at: a.occurred_at,
      text: a.notes || '',
      kind: BUBBLE.has(a.type) ? 'bubble' : 'row',
      dir: BUBBLE.has(a.type) ? (a.direction === 'inbound' ? 'in' : 'out') : null,
    })),
    ...stageEvents.map((e) => ({
      id: `stage-${e.id}`,
      type: 'stage',
      label: 'Sync',
      at: e.at,
      text: e.to_stage ? `Stage changed to ${e.to_stage}` : 'Stage cleared',
      kind: 'sync',
      dir: null,
    })),
  ]
  return items.sort((a, b) => String(b.at).localeCompare(String(a.at)))
}

// { items, syncCount } for the Conversation or Notes tab.
export function visibleItems(items, tab, showSync) {
  const syncCount = items.filter((i) => i.kind === 'sync').length
  if (tab === 'notes') return { items: items.filter((i) => i.type === 'note' || i.type === 'bot_note'), syncCount }
  return { items: showSync ? items : items.filter((i) => i.kind !== 'sync'), syncCount }
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/timeline.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/timeline.js src/lib/timeline.test.js
git commit -m "feat(record): timeline items and sync-event filter"
```

---

### Task 6: Command parsing (`parseRecordCommand`)

**Files:** Modify `src/lib/voiceTask.js`, `src/lib/voiceTask.test.js`

- [ ] **Step 1: Write the failing tests** (append to `src/lib/voiceTask.test.js`; it already has `NOW` = Thu 2026-10-22 10:00 local)

Change the import line to `import { parseVoiceTask, parseRecordCommand, parseTime } from './voiceTask'`, then add:

```js
describe('parseTime', () => {
  it('reads clock times', () => {
    expect(parseTime('Friday 10am')).toBe('10:00')
    expect(parseTime('at 3:30 pm')).toBe('15:30')
    expect(parseTime('12 pm')).toBe('12:00')
    expect(parseTime('12am')).toBe('00:00')
    expect(parseTime('at 14:15')).toBe('14:15')
    expect(parseTime('Friday')).toBeNull()
  })
})

describe('parseRecordCommand', () => {
  const nextTask = { id: 't1', title: 'Call about rate lock' }
  const targets = [
    { key: 'pre_approved', label: 'Pre-Approved' },
    { key: 'disclosed', label: 'Disclosed' },
  ]
  const cmd = (text, o = {}) => parseRecordCommand(text, { now: NOW, nextTask, targets, ...o })

  it('saves plain text as a note', () => {
    expect(cmd('Talked to Marcus, he wants to wait until after the holidays')).toEqual({
      kind: 'note', body: 'Talked to Marcus, he wants to wait until after the holidays',
    })
  })
  it('reschedules the next step, with a time', () => {
    expect(cmd('push the lock call to Friday 10am')).toEqual({
      kind: 'reschedule', taskId: 't1', title: 'Call about rate lock', dueOn: '2026-10-23', time: '10:00',
      preview: 'Move "Call about rate lock" to Fri, Oct 23, 10:00 AM. Confirm?',
    })
  })
  it('reschedules to a day without a time', () => {
    expect(cmd('move it to next Monday')).toMatchObject({ kind: 'reschedule', dueOn: '2026-10-26', time: null })
  })
  it('adds a task with a date, or tomorrow', () => {
    expect(cmd('add task: order appraisal Monday')).toMatchObject({ kind: 'task', title: 'Order appraisal', dueOn: '2026-10-26', time: null })
    expect(cmd('task send the LE')).toMatchObject({ kind: 'task', title: 'Send the LE', dueOn: '2026-10-23' })
  })
  it('sets temperature', () => {
    expect(cmd('hot')).toEqual({ kind: 'temperature', temperature: 'hot', preview: 'Set temperature to Hot. Confirm?' })
    expect(cmd('mark him warm').temperature).toBe('warm')
    expect(cmd('set temperature to cold').temperature).toBe('cold')
  })
  it('moves stage when the name matches', () => {
    expect(cmd('move to pre-approved')).toEqual({ kind: 'stage', target: 'pre_approved', label: 'Pre-Approved', preview: 'Move to Pre-Approved. Confirm?' })
    expect(cmd('move him to Disclosed').target).toBe('disclosed')
  })
  it('a verb plus a day reads as a task, flagged so a note is one tap away', () => {
    expect(cmd('call him Friday about the appraisal')).toMatchObject({
      kind: 'task', title: 'Call him about the appraisal', dueOn: '2026-10-23', ambiguous: true,
    })
  })
  it('without a next step, a reschedule becomes a new task', () => {
    expect(cmd('push the lock call to Friday', { nextTask: null })).toMatchObject({ kind: 'task', title: 'The lock call', dueOn: '2026-10-23' })
  })
  it('only notes and tasks for the assistant', () => {
    expect(cmd('hot', { limited: true }).kind).toBe('note')
    expect(cmd('add task: order appraisal Monday', { limited: true }).kind).toBe('task')
  })
})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/lib/voiceTask.test.js`
Expected: FAIL, `parseRecordCommand` is not exported.

- [ ] **Step 3: Implement** (append to `src/lib/voiceTask.js`)

Add `followUpDate` to the existing import: `import { localDateKey, followUpDate } from './crmActions'`. Then append:

```js
// ---------------------------------------------------------------------------
// The record page's command box (spec 2026-12-10 record page, "Command box").
// One person, five outcomes: note, reschedule the next step, a new task,
// temperature, stage. Every command gets a one-line preview to confirm.

const TIME_RE = /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?)(?=\W|$)|\bat\s+(\d{1,2}):(\d{2})\b/i
const pad2 = (n) => String(n).padStart(2, '0')

// "10am" -> "10:00", "3:30 pm" -> "15:30", "at 14:15" -> "14:15".
export function parseTime(text) {
  const m = String(text || '').match(TIME_RE)
  if (!m) return null
  if (m[4] != null) return `${pad2(Number(m[4]) % 24)}:${m[5]}`
  let h = Number(m[1]) % 12
  if (/^p/i.test(m[3])) h += 12
  return `${pad2(h)}:${m[2] || '00'}`
}
const withoutTime = (text) => String(text || '').replace(TIME_RE, ' ').replace(/\s+/g, ' ').trim()

const TEMP_RE = /^(?:(?:set|mark|make)\s+(?:(?:him|her|them|it|the lead)\s+)?(?:(?:temp(?:erature)?\s+)?(?:to|as)\s+)?)?(hot|warm|cold)\.?$/i
const STAGE_RE = /^(?:move|set|change|put)\s+(?:(?:him|her|them|it|the stage|stage)\s+)?(?:to|in|into)\s+(.+?)\.?$/i
const RESCHEDULE_RE = /^(?:push|move|reschedule|bump)\s+(.+?)\s+(?:to|until|till)\s+(.+?)\.?$/i
const TASK_RE = /^(?:add (?:a )?task|new task|task|to-?do|remind me to)[:,]?\s+(.+)$/i
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

function whenLabel(dueOn, time) {
  const d = new Date(`${dueOn}T12:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  if (!time) return d
  const [h, m] = time.split(':').map(Number)
  return `${d}, ${h % 12 || 12}:${pad2(m)} ${h >= 12 ? 'PM' : 'AM'}`
}

// A day (and maybe a time) from a phrase; a time alone means today.
function dueFrom(phrase, now) {
  const time = parseTime(phrase)
  const { dueOn } = parseVoiceTask(withoutTime(phrase), now)
  if (dueOn) return { dueOn, time }
  return time ? { dueOn: localDateKey(new Date(now)), time } : null
}

function taskCommand(rest, now, extra = {}) {
  const time = parseTime(rest)
  const p = parseVoiceTask(withoutTime(rest), now)
  const dueOn = p.dueOn || followUpDate('tomorrow', new Date(now))
  const title = cap(p.title || 'Follow up')
  return { kind: 'task', title, dueOn, time, preview: `Add task "${title}" for ${whenLabel(dueOn, time)}. Confirm?`, ...extra }
}

// opts: { now, nextTask: { id, title } | null, targets: [{ key, label }], limited }
// limited (the assistant): notes and tasks only.
export function parseRecordCommand(text, { now = Date.now(), nextTask = null, targets = [], limited = false } = {}) {
  const s = String(text ?? '').trim()
  const note = { kind: 'note', body: s }
  if (!s) return note

  const task = s.match(TASK_RE)
  if (task) return taskCommand(task[1], now)

  if (!limited) {
    const temp = s.match(TEMP_RE)
    if (temp) {
      const t = temp[1].toLowerCase()
      return { kind: 'temperature', temperature: t, preview: `Set temperature to ${cap(t)}. Confirm?` }
    }
    const stage = s.match(STAGE_RE)
    if (stage) {
      const want = norm(stage[1])
      const hit = targets.find((t) => norm(t.label) === want || norm(t.key) === want)
      if (hit) return { kind: 'stage', target: hit.key, label: hit.label, preview: `Move to ${hit.label}. Confirm?` }
    }
    const re = s.match(RESCHEDULE_RE)
    const due = re && dueFrom(re[2], now)
    if (due) {
      if (!nextTask) return taskCommand(`${re[1]} ${re[2]}`, now)
      return {
        kind: 'reschedule', taskId: nextTask.id, title: nextTask.title, dueOn: due.dueOn, time: due.time,
        preview: `Move "${nextTask.title}" to ${whenLabel(due.dueOn, due.time)}. Confirm?`,
      }
    }
  }

  // "Call him Friday about the appraisal": a task, unless he says it's a note.
  const firstWord = s.split(/\s+/)[0]
  if (VERBS.test(firstWord) && parseVoiceTask(withoutTime(s), now).dueOn) return taskCommand(s, now, { ambiguous: true })
  return note
}
```

`VERBS` is the constant already at the top of the file.

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run src/lib/voiceTask.test.js`
Expected: PASS, the old `parseVoiceTask` tests included.

- [ ] **Step 5: Commit**

```bash
git add src/lib/voiceTask.js src/lib/voiceTask.test.js
git commit -m "feat(record): command parsing for the record page"
```

---

### Task 7: Call outcomes (shared with Today)

**Files:** Create `src/lib/outcomes.js`, `src/lib/outcomes.test.js`

- [ ] **Step 1: Write the failing tests**

```js
import { describe, it, expect } from 'vitest'
import { CALL_OUTCOMES, TALKED_FOLLOW_UPS, followUpFor, outcomeRequest } from './outcomes'

// Thu 2026-12-10, local.
const NOW = new Date('2026-12-10T09:00:00')

describe('followUpFor', () => {
  it('Voicemail +2 days, No answer next business day, Bad number none', () => {
    expect(followUpFor('voicemail', { now: NOW })).toBe('2026-12-12')
    expect(followUpFor('no_answer', { now: NOW })).toBe('2026-12-11')
    expect(followUpFor('no_answer', { now: new Date('2026-12-11T09:00:00') })).toBe('2026-12-14')
    expect(followUpFor('bad_number', { now: NOW })).toBeNull()
  })
  it('Talked uses his pick', () => {
    expect(followUpFor('talked', { choice: 'tomorrow', now: NOW })).toBe('2026-12-11')
    expect(followUpFor('talked', { choice: 'in3', now: NOW })).toBe('2026-12-13')
    expect(followUpFor('talked', { choice: 'week', now: NOW })).toBe('2026-12-17')
    expect(followUpFor('talked', { choice: 'pick', picked: '2026-12-22', now: NOW })).toBe('2026-12-22')
  })
})

describe('outcomeRequest', () => {
  const base = { contactId: 'c1', name: 'Marcus Ramirez', biz: 'bay', stage: 'Disclosed', now: NOW }
  it('Talked logs Interested with his follow-up and note', () => {
    const r = outcomeRequest({ ...base, outcome: 'talked', choice: 'in3', note: 'Wants to lock Monday', completeTaskId: 't1' })
    expect(r.action).toBe('log_call')
    expect(r.contact_id).toBe('c1')
    expect(r.payload).toMatchObject({
      outcome: 'Interested', note: 'Wants to lock Monday', next_step: 'follow_up',
      follow_up: { due_date: '2026-12-13', title: 'Follow up: Marcus' }, complete_task_id: 't1',
    })
  })
  it('Bad number has no next step', () => {
    expect(outcomeRequest({ ...base, outcome: 'bad_number' }).payload).toMatchObject({
      outcome: 'Bad Number', next_step: 'none', no_next_step_reason: 'Bad number',
    })
  })
  it('a New Lead call moves it to Attempted', () => {
    expect(outcomeRequest({ ...base, stage: 'New Lead', outcome: 'no_answer' }).payload.set_stage).toBe('attempted')
  })
})

it('has the four outcomes and four Talked choices', () => {
  expect(CALL_OUTCOMES.map((o) => o.label)).toEqual(['Talked', 'Voicemail', 'No answer', 'Bad number'])
  expect(TALKED_FOLLOW_UPS.map((o) => o.label)).toEqual(['Tomorrow', '3 days', '1 week', 'Pick a date'])
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/lib/outcomes.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/lib/outcomes.js`)

```js
// The four call outcomes (spec 2026-12-10 Today, section 5; record page Done).
// Each becomes one crm-action log_call: the call, the follow-up task, and a
// New Lead's move to Attempted. Talked is logged as FUB's "Interested" (FUB
// allows six outcomes; Interested counts as a conversation). Pure.
import { buildActionRequest, callStageAdvance, defaultFollowUpTitle, followUpDate, localDateKey } from './crmActions'

export const CALL_OUTCOMES = [
  { key: 'talked', label: 'Talked', crm: 'Interested', hint: 'Pick the next follow-up' },
  { key: 'voicemail', label: 'Voicemail', crm: 'Left Message', hint: 'Try again in 2 days' },
  { key: 'no_answer', label: 'No answer', crm: 'No Answer', hint: 'Try again tomorrow' },
  { key: 'bad_number', label: 'Bad number', crm: 'Bad Number', hint: 'No follow-up' },
]

export const TALKED_FOLLOW_UPS = [
  { key: 'tomorrow', label: 'Tomorrow' },
  { key: 'in3', label: '3 days' },
  { key: 'week', label: '1 week' },
  { key: 'pick', label: 'Pick a date' },
]

const addDays = (d, n) => {
  const out = new Date(d)
  out.setDate(out.getDate() + n)
  return out
}

// YYYY-MM-DD, or null for no follow-up.
export function followUpFor(outcome, { choice = 'tomorrow', picked, now = new Date() } = {}) {
  if (outcome === 'bad_number') return null
  if (outcome === 'voicemail') return localDateKey(addDays(now, 2))
  if (outcome === 'no_answer') return followUpDate('tomorrow', now)
  if (choice === 'week') return localDateKey(addDays(now, 7))
  return followUpDate(choice, now, picked)
}

export function outcomeRequest({ outcome, contactId, name, biz, stage, note, choice, picked, completeTaskId, now = new Date() }) {
  const o = CALL_OUTCOMES.find((x) => x.key === outcome)
  if (!o) throw new Error('Pick how the call went')
  const due = followUpFor(outcome, { choice, picked, now })
  return buildActionRequest({
    action: 'log_call',
    contactId,
    outcome: o.crm,
    note,
    nextStep: due ? 'follow_up' : 'none',
    followUp: due ? { dueDate: due, title: defaultFollowUpTitle(name) } : undefined,
    noNextStepReason: due ? undefined : 'Bad number',
    completeTaskId,
    setStage: callStageAdvance(biz, stage) || undefined,
  })
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/lib/outcomes.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/outcomes.js src/lib/outcomes.test.js
git commit -m "feat(record): four call outcomes, shared with Today"
```

---

### Task 8: crm-action `set_fields` (MPG Zoho facts)

**Files:**
- Modify `supabase/functions/_shared/zoho-write.ts`, `supabase/functions/_shared/write-builders.test.js`
- Modify `supabase/functions/crm-action/plan.ts`, `plan.test.js`, `crm.ts`, `run.ts`, `run.test.js`
- Modify `src/lib/crmActions.js`, `src/lib/crmActions.test.js`

- [ ] **Step 1: Write the failing tests**

In `supabase/functions/_shared/write-builders.test.js`, add `buildZohoLeadFields` to the import from `./zoho-write.ts` and append:

```js
describe('buildZohoLeadFields', () => {
  it('builds a Leads PUT body from the editable fields', () => {
    expect(buildZohoLeadFields({ Monthly_Volume_1: 42000, Dual_Pricing: true, Current_Processor: 'Square', Software: ' Toast ', Statement_Status: null })).toEqual({
      data: [{ Monthly_Volume_1: 42000, Dual_Pricing: true, Current_Processor: 'Square', Software: 'Toast', Statement_Status: null }],
    })
  })
  it('refuses anything else, and bad values', () => {
    expect(() => buildZohoLeadFields({ Lead_Source: 'x' })).toThrow('Field not editable from Sales OS: Lead_Source')
    expect(() => buildZohoLeadFields({ Monthly_Volume_1: -5 })).toThrow('Monthly_Volume_1 must be a number')
    expect(() => buildZohoLeadFields({ Dual_Pricing: 'yes' })).toThrow('Dual_Pricing must be true or false')
    expect(() => buildZohoLeadFields({})).toThrow('Nothing to save')
  })
})
```

In `supabase/functions/crm-action/plan.test.js`, inside `describe('planSteps'`:

```js
  it('plans one set_fields step', () => {
    expect(planSteps({ action: 'set_fields', payload: { fields: { Software: 'Toast' } } })).toEqual([{ step: 'set_fields', fields: { Software: 'Toast' } }])
  })
```

In `supabase/functions/crm-action/run.test.js`, append:

```js
describe('crm-action run: set_fields (MPG facts)', () => {
  const req = (contactId, fields, n = 40) => ({ client_action_id: uuid(n), action: 'set_fields', contact_id: contactId, payload: { fields } })
  beforeEach(() => {
    mpg.send.setFields = vi.fn(async ({ externalId }) => ({ id: externalId }))
    mpg.read.person = async (id) => ({ id, Last_Name: 'Ruiz', Lead_Status: 'Open', Monthly_Volume_1: 42000 })
    mpg.map.contact = (rec) => ({ business_id: 'mpg', source_crm: 'zoho', external_id: String(rec.id), name: 'Ana Ruiz', phone: null, person_stage: 'Open', raw: rec })
  })

  it('writes the fields to the Zoho lead and mirrors the lead back', async () => {
    const res = await go(req('c-mpg', { Monthly_Volume_1: 42000 }))
    expect(res.body.status).toBe('ok')
    expect(mpg.send.setFields).toHaveBeenCalledWith({ externalId: 'L555', fields: { Monthly_Volume_1: 42000 } })
    expect(db.tables.contacts.find((c) => c.external_id === 'L555').raw.Monthly_Volume_1).toBe(42000)
  })
  it('is MPG only', async () => {
    expect((await go(req('c-bay', { Software: 'x' }, 41))).body).toEqual({ status: 'refused', error: 'Facts write back for MPG only' })
  })
  it('refuses a field Sales OS does not edit', async () => {
    expect((await go(req('c-mpg', { Lead_Source: 'x' }, 42))).body).toEqual({ status: 'refused', error: 'Field not editable from Sales OS: Lead_Source' })
    expect(mpg.send.setFields).not.toHaveBeenCalled()
  })
})
```

In `src/lib/crmActions.test.js`, append:

```js
describe('set_fields', () => {
  it('builds the request', () => {
    const r = buildActionRequest({ action: 'set_fields', contactId: 'c1', fields: { Software: 'Toast' } })
    expect(r).toMatchObject({ action: 'set_fields', contact_id: 'c1', payload: { fields: { Software: 'Toast' } } })
  })
  it('refuses an empty save', () => {
    expect(() => buildActionRequest({ action: 'set_fields', contactId: 'c1', fields: {} })).toThrow('Nothing to save')
  })
})
```

(Add `buildActionRequest` to that file's import if it isn't there.)

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run supabase/functions/_shared/write-builders.test.js supabase/functions/crm-action src/lib/crmActions.test.js`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement the builder** (append to `supabase/functions/_shared/zoho-write.ts`)

```ts
// The MPG facts the record page edits (spec 2026-12-10 record page). Field API
// names checked against the live org on 2026-12-11. Anything else is refused.
export const ZOHO_LEAD_FIELDS: Record<string, 'number' | 'bool' | 'text'> = {
  Monthly_Volume_1: 'number',
  Current_Processor: 'text',
  Dual_Pricing: 'bool',
  Statement_Status: 'text',
  Software: 'text',
}

// PUT /crm/v2/Leads/{id}. null clears a field.
export function buildZohoLeadFields(fields) {
  const rec = {}
  for (const [k, v] of Object.entries(fields || {})) {
    const kind = ZOHO_LEAD_FIELDS[k]
    if (!kind) throw new Error(`Field not editable from Sales OS: ${k}`)
    if (v === null) {
      rec[k] = null
    } else if (kind === 'number') {
      const n = Number(v)
      if (typeof v === 'boolean' || !Number.isFinite(n) || n < 0) throw new Error(`${k} must be a number`)
      rec[k] = n
    } else if (kind === 'bool') {
      if (typeof v !== 'boolean') throw new Error(`${k} must be true or false`)
      rec[k] = v
    } else {
      const s = String(v).trim()
      if (s.length > 255) throw new Error(`${k} is too long`)
      rec[k] = s || null
    }
  }
  if (!Object.keys(rec).length) throw new Error('Nothing to save')
  return { data: [rec] }
}
```

- [ ] **Step 4: Plan, adapter and run** (crm-action)

In `plan.ts`:
- Add `'set_fields'` to `ACTIONS` and to `CONTACT_ACTIONS`.
- Add the case before `case 'whoami':`

```ts
    case 'set_fields':
      return [{ step: 'set_fields', fields: p.fields || {} }]
```

In `crm.ts`, `zohoAdapter` → `send`, after `setLeadOpen`. Add `buildZohoLeadFields` to the `zoho-write.ts` import.

```ts
      // Record page facts (spec 2026-12-10 record page): a few Lead fields.
      setFields: async ({ externalId, fields }) => {
        await send('PUT', `Leads/${externalId}`, buildZohoLeadFields(fields))
        return { id: String(externalId) }
      },
```

In `run.ts`:
- Add `import { buildZohoLeadFields } from '../_shared/zoho-write.ts'`.
- In `preflight`, before `if (req.action === 'set_stage')`:

```ts
  if (req.action === 'set_fields') {
    if (businessId !== 'mpg') return 'Facts write back for MPG only'
    try {
      buildZohoLeadFields(req.payload?.fields)
    } catch (e) {
      return msg(e)
    }
  }
```

- In `send`, before `case 'push_task':`:

```ts
    case 'set_fields':
      return adapter.send.setFields({ externalId: contact.external_id, fields: step.fields })
```

- In `mirror`, change `if (step.step === 'set_stage' || step.step === 'set_temperature') {` to:

```ts
  if (step.step === 'set_stage' || step.step === 'set_temperature' || step.step === 'set_fields') {
```

- [ ] **Step 5: The browser side** (`src/lib/crmActions.js`)

- Add `'set_fields'` to `ACTIONS`.
- Add `set_fields: 'saved to Zoho'` to `DONE`, and `set_fields: 'Save to Zoho'` to `LABEL`.
- In `buildActionRequest`, before the final `return`:

```js
  if (action === 'set_fields') {
    const fields = form.fields || {}
    if (!Object.keys(fields).length) throw new Error('Nothing to save')
    return { ...base, contact_id: form.contactId, payload: { fields } }
  }
```

- [ ] **Step 6: Run and see them pass**

Run: `npx vitest run supabase/functions/_shared/write-builders.test.js supabase/functions/crm-action src/lib/crmActions.test.js`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add supabase/functions/_shared/zoho-write.ts supabase/functions/_shared/write-builders.test.js supabase/functions/crm-action src/lib/crmActions.js src/lib/crmActions.test.js
git commit -m "feat(crm-action): set_fields writes MPG facts to Zoho"
```

Deploy `crm-action` after merge (CI deploys from `deploy.json`).

---

### Task 9: `where-it-stands` (nightly and after a call)

**Files:**
- Create `supabase/functions/_shared/where-it-stands.ts`, `supabase/functions/_shared/where-it-stands.test.js`, `supabase/functions/where-it-stands/index.ts`
- Create `supabase/migrations/0086_where_it_stands_cron.sql`, `src/lib/summaries.js`
- Modify `supabase/functions/deploy.json`

- [ ] **Step 1: Write the failing tests** (`supabase/functions/_shared/where-it-stands.test.js`)

```js
import { describe, it, expect } from 'vitest'
import { systemPrompt, userPrompt, cleanSummary, templateSummary } from './where-it-stands.ts'

const facts = {
  firstName: 'Marcus', book: 'bay', stage: 'Disclosed', daysInStage: 4, lastTouchDays: 3,
  nextTask: { title: 'Call about rate lock', due: '2026-12-12' },
  recent: [{ type: 'call', date: '2026-12-07', dir: 'outbound', text: 'Left Message' }],
  loan: { stage: 'Submitted to UW', closing: '2026-12-29', lockExpires: '2026-12-20' },
  docsNeeded: ['W-2s'],
}

describe('where-it-stands helpers', () => {
  it('the prompt keeps the house voice and the guardrails', () => {
    const s = systemPrompt()
    expect(s).toMatch(/two or three sentences/i)
    expect(s).toMatch(/no em dashes/i)
    expect(s).toMatch(/never state or imply a rate/i)
    expect(s).toMatch(/protected/i)
  })
  it('the user prompt is the facts as JSON', () => {
    expect(JSON.parse(userPrompt(facts))).toEqual(facts)
  })
  it('cleans the reply: no dashes or exclamation points, three sentences at most', () => {
    expect(cleanSummary('Marcus is in Disclosed — waiting on W-2s! Call Friday. Lock ends Dec 20. Extra line.')).toBe(
      'Marcus is in Disclosed, waiting on W-2s. Call Friday. Lock ends Dec 20.',
    )
    expect(cleanSummary('   ')).toBeNull()
    expect(cleanSummary('x'.repeat(700))).toBeNull()
  })
  it('writes a plain template without a model', () => {
    expect(templateSummary(facts)).toBe('Marcus is in Disclosed, day 4. Last touch was 3 days ago. Next up: Call about rate lock, due Dec 12.')
    expect(templateSummary({ ...facts, lastTouchDays: null, nextTask: null, daysInStage: null })).toBe(
      'Marcus is in Disclosed. No calls or notes logged yet. No next step is set.',
    )
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run supabase/functions/_shared/where-it-stands.test.js`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement the helpers** (`supabase/functions/_shared/where-it-stands.ts`)

```ts
// "Where it stands" (spec 2026-12-10 record page): two or three plain
// sentences on one deal. Pure helpers; the network call is in the function.

export type StandFacts = {
  firstName: string
  book: 'bay' | 'mpg'
  stage: string | null
  daysInStage: number | null
  lastTouchDays: number | null
  nextTask: { title: string; due: string | null } | null
  recent: { type: string; date: string; dir: string | null; text: string }[]
  loan: { stage: string | null; closing: string | null; lockExpires: string | null } | null
  docsNeeded: string[]
}

export const systemPrompt = () =>
  `You write a status note on one sales lead for the person who owns the relationship: two or three sentences. Use only the facts given. Say where the deal stands, what happened last, and what is next. Write plainly, like a seasoned loan officer or payments rep talking to himself. No em dashes, no exclamation points, no hype, no lists. Never state or imply a rate, payment, savings or approval. Never mention or guess age, race, religion, national origin, sex, familial status, disability or any other protected trait. If the facts are thin, say so in one sentence. Reply with the note only.`

export const userPrompt = (f: StandFacts) => JSON.stringify(f)

// The model's reply, made safe to show: dashes and exclamation points out,
// at most three sentences. null = use the template.
export function cleanSummary(text: string | null | undefined): string | null {
  const t = String(text || '')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/!/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
  if (!t || t.length > 600) return null
  const sentences = t.match(/[^.?]+[.?]+/g) || [t]
  return sentences.slice(0, 3).map((s) => s.trim()).join(' ')
}

const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export function templateSummary(f: StandFacts): string {
  const stage = `${f.firstName} is in ${f.stage || 'no stage'}${f.daysInStage != null ? `, day ${f.daysInStage}` : ''}.`
  const touch =
    f.lastTouchDays == null
      ? 'No calls or notes logged yet.'
      : f.lastTouchDays === 0
        ? 'Last touch was today.'
        : `Last touch was ${f.lastTouchDays} day${f.lastTouchDays === 1 ? '' : 's'} ago.`
  const next = f.nextTask ? `Next up: ${f.nextTask.title}${f.nextTask.due ? `, due ${day(f.nextTask.due)}` : ''}.` : 'No next step is set.'
  return `${stage} ${touch} ${next}`
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run supabase/functions/_shared/where-it-stands.test.js`
Expected: PASS.

- [ ] **Step 5: The function** (`supabase/functions/where-it-stands/index.ts`)

```ts
// Writes "Where it stands" (contact_summaries) for the record page.
//   pg_cron, nightly: every on-board Bayway and MPG contact (cap 200).
//   The owner's app, after a call: POST { contact_id } for one person.
// Env: ANTHROPIC_API_KEY (optional; template sentences without it),
// WHERE_MODEL (default claude-haiku-5-5).
import { serviceClient, logSync } from '../_shared/db.ts'
import { denyUnlessCron } from '../_shared/cron-auth.ts'
import { serveMonitored } from '../_shared/monitor.ts'
import { systemPrompt, userPrompt, cleanSummary, templateSummary, type StandFacts } from '../_shared/where-it-stands.ts'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX = 200
const DAY = 86_400_000
const days = (iso: string | null, now: number) => (iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY)) : null)
const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b)

function anthropicAsk(apiKey: string, model: string) {
  return async (system: string, user: string) => {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      // Thinking off: it counts against max_tokens and a note needs none (see opportunity-nightly).
      body: JSON.stringify({ model, max_tokens: 600, thinking: { type: 'disabled' }, system, messages: [{ role: 'user', content: user }] }),
    })
    if (!res.ok) throw new Error(`anthropic ${res.status}: ${(await res.text()).slice(0, 200)}`)
    const j = await res.json()
    return (j.content ?? []).map((c: { text?: string }) => c.text ?? '').join('')
  }
}

async function activeIds(db): Promise<string[]> {
  const [bay, mpg] = await Promise.all([
    db.from('v_active_pipeline').select('id').eq('business_id', 'bay').limit(MAX),
    db.from('v_mpg_contacts').select('id').limit(MAX),
  ])
  if (bay.error) throw new Error(`v_active_pipeline: ${bay.error.message}`)
  if (mpg.error) throw new Error(`v_mpg_contacts: ${mpg.error.message}`)
  return [...(bay.data ?? []), ...(mpg.data ?? [])].map((r) => r.id).slice(0, MAX)
}

async function loadFacts(db, id: string, now: number): Promise<StandFacts | null> {
  const { data: c } = await db.from('contacts').select('id, name, business_id, stage_key, stage_since').eq('id', id).maybeSingle()
  if (!c) return null
  const [sig, acts, tasks, loans, board] = await Promise.all([
    db.from('v_lead_signals').select('last_outbound_at, last_inbound_at').eq('id', id).maybeSingle(),
    db.from('activities').select('type, occurred_at, direction, notes').eq('contact_id', id)
      .in('type', ['call', 'text', 'email', 'note', 'appointment']).order('occurred_at', { ascending: false }).limit(5),
    db.from('v_tasks').select('title, due_at').eq('contact_id', id).order('due_at', { ascending: true }).limit(1),
    c.business_id === 'bay'
      ? db.from('loans').select('stage, firm_closing_on, lock_expires_on, updated_at').eq('contact_id', id).order('updated_at', { ascending: false }).limit(1)
      : { data: [] },
    c.business_id === 'bay' ? db.from('v_active_pipeline').select('docs_outstanding').eq('id', id).maybeSingle() : { data: null },
  ])
  const touch = later(sig.data?.last_outbound_at ?? null, sig.data?.last_inbound_at ?? null)
  const t = tasks.data?.[0]
  const l = loans.data?.[0]
  return {
    firstName: String(c.name || '').split(/\s+/)[0] || 'This lead',
    book: c.business_id,
    stage: c.stage_key,
    daysInStage: days(c.stage_since, now),
    lastTouchDays: days(touch, now),
    nextTask: t ? { title: t.title, due: t.due_at ? String(t.due_at).slice(0, 10) : null } : null,
    // Note text is cut to 200 characters: enough to say what happened.
    recent: (acts.data ?? []).map((a) => ({ type: a.type, date: String(a.occurred_at).slice(0, 10), dir: a.direction, text: String(a.notes || '').slice(0, 200) })),
    loan: l ? { stage: l.stage, closing: l.firm_closing_on, lockExpires: l.lock_expires_on } : null,
    docsNeeded: Array.isArray(board.data?.docs_outstanding) ? board.data.docs_outstanding : [],
  }
}

serveMonitored('where-it-stands', async (req) => {
  const db = serviceClient()
  const denied = await denyUnlessCron(req, { db, allowOwner: true })
  if (denied) return denied
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {}
  const one = typeof body?.contact_id === 'string' && UUID_RE.test(body.contact_id) ? body.contact_id : null
  const now = Date.now()
  try {
    const ids = one ? [one] : await activeIds(db)
    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    const ask = apiKey ? anthropicAsk(apiKey, Deno.env.get('WHERE_MODEL') ?? 'claude-haiku-5-5') : null
    let written = 0
    let template = 0
    for (const id of ids) {
      const facts = await loadFacts(db, id, now)
      if (!facts) continue
      let text: string | null = null
      if (ask) {
        try {
          text = cleanSummary(await ask(systemPrompt(), userPrompt(facts)))
        } catch (e) {
          console.error(`where-it-stands ${id}: ${(e as Error).message}`)
        }
      }
      if (!text) {
        text = templateSummary(facts)
        template++
      }
      const { error } = await db.from('contact_summaries').upsert(
        { contact_id: id, summary: text, source: one ? 'after_call' : 'nightly', generated_at: new Date().toISOString() },
        { onConflict: 'contact_id' },
      )
      if (error) throw new Error(`contact_summaries: ${error.message}`)
      written++
    }
    if (!one) await logSync(db, 'where-it-stands', 'ok', written, `${written} summaries, ${template} template`)
    return Response.json({ ok: true, written, template })
  } catch (e) {
    await logSync(db, 'where-it-stands', 'error', 0, (e as Error).message)
    return Response.json({ ok: false, error: (e as Error).message }, { status: 500 })
  }
})
```

- [ ] **Step 6: Register and schedule it**

In `supabase/functions/deploy.json`, add:

```json
    "where-it-stands": { "verifyJwt": false, "caller": "pg_cron (x-cron-secret) or the owner's app after a call; denyUnlessCron with allowOwner" },
```

Create `supabase/migrations/0086_where_it_stands_cron.sql`:

```sql
-- "Where it stands" nightly at 09:30 UTC (3:30 AM Central), after
-- score-fub-leads. Same private.invoke_edge pattern as 0083: no address or
-- key in the job.
select cron.schedule(
  'where-it-stands-nightly',
  '30 9 * * *',
  format('select private.invoke_edge(%L, %s);', 'where-it-stands', 150000)
);
```

- [ ] **Step 7: The app's after-call call** (`src/lib/summaries.js`)

```js
// Asks where-it-stands to rewrite one person's summary right after a call is
// logged from the record page. Fire and forget: the page reloads the summary
// when the 'summary:refreshed' event arrives; a failure leaves last night's.
import { supabase, isDemoMode } from './supabase'

export function refreshSummary(contactId) {
  if (isDemoMode || !contactId) return Promise.resolve()
  return Promise.resolve(supabase.functions.invoke('where-it-stands', { body: { contact_id: contactId } }))
    .then(() => window.dispatchEvent(new CustomEvent('summary:refreshed', { detail: { contactId } })))
    .catch(() => {})
}
```

- [ ] **Step 8: Run the checks**

Run: `npx vitest run supabase/functions/deploy.test.js supabase/functions/_shared/where-it-stands.test.js`
Expected: PASS (the deploy test finds `denyUnlessCron` in the new function).

- [ ] **Step 9: Commit**

```bash
git add supabase/functions/_shared/where-it-stands.ts supabase/functions/_shared/where-it-stands.test.js supabase/functions/where-it-stands supabase/functions/deploy.json supabase/migrations/0086_where_it_stands_cron.sql src/lib/summaries.js
git commit -m "feat(record): where-it-stands summaries, nightly and after a call"
```

After merge, set the `ANTHROPIC_API_KEY` function secret for `where-it-stands` if it isn't project-wide already, then apply 0085 and 0086.

---

### Task 10: `useRecord` (one hook for the page's data)

**Files:** Create `src/lib/useRecord.js`

This hook is I/O only; the render tests mock it, and the pure pieces it feeds are already tested.

- [ ] **Step 1: Write it** (`src/lib/useRecord.js`)

```js
// Everything the record page shows about one person, in one load: the
// v_people row, the board row (stage, health), touch signals, the matched
// Arive loan, quick facts, the Zoho record (MPG), Where it stands, recent bot
// drafts, stage events, open tasks and recent activity. Plus the two fact
// writers. Reloads after any crm-action and when a summary is rewritten.
import { useCallback, useEffect, useState } from 'react'
import { supabase, isDemoMode } from './supabase'
import { demoPerson } from './demoData'
import { friendlyError } from './friendlyError'
import { LOAN_COLUMNS } from './loansData'
import { matchLoan, quickFactsMap, zohoValue } from './recordFacts'
import { invokeCrmAction } from './writeback'
import { buildActionRequest, summarizeResult } from './crmActions'

const HEALTH = 'id, stage, stage_since, crm_created_at, last_outbound_call_at, open_task_count, oldest_open_due_at'
const BOARD = { bay: 'v_active_pipeline', mpg: 'v_mpg_contacts' }
const TYPES = ['call', 'text', 'email', 'note', 'appointment', 'bot_note']
const BOT_DAYS = 14

const EMPTY = {
  status: 'loading', error: null, person: null, board: null, signal: null, loan: null, quick: {}, raw: {},
  summary: null, drafts: [], stageEvents: [], tasks: [], activity: [],
}

export function useRecord(id) {
  const [s, setS] = useState(EMPTY)

  const load = useCallback(async () => {
    if (!id) return
    if (isDemoMode) {
      const p = demoPerson(id)
      return setS({ ...EMPTY, status: p ? 'ready' : 'missing', person: p || null })
    }
    try {
      const { data: person, error } = await supabase.from('v_people').select('*').eq('id', id).maybeSingle()
      if (error) throw error
      if (!person) return setS({ ...EMPTY, status: 'missing' })
      const biz = person.business_id
      const since = new Date(Date.now() - BOT_DAYS * 86_400_000).toISOString()
      const none = Promise.resolve({ data: null })
      const [board, signal, loans, quick, raw, summary, drafts, stageEvents, tasks, activity] = await Promise.all([
        person.on_board && BOARD[biz] ? supabase.from(BOARD[biz]).select(HEALTH).eq('id', id).maybeSingle() : none,
        supabase.from('v_lead_signals').select('lead_source, crm_created_at, last_outbound_at, last_inbound_at, crm_last_activity_at').eq('id', id).maybeSingle(),
        biz === 'bay' ? supabase.from('loans').select(LOAN_COLUMNS).eq('contact_id', id).limit(10) : none,
        biz === 'bay' ? supabase.from('lead_quick_facts').select('field, value').eq('contact_id', id) : none,
        biz === 'mpg' ? supabase.from('contacts').select('raw').eq('id', id).maybeSingle() : none,
        supabase.from('contact_summaries').select('summary, generated_at').eq('contact_id', id).maybeSingle(),
        supabase.from('bot_drafts').select('id, bot, created_at, status').eq('contact_id', id).gte('created_at', since),
        supabase.from('contact_stage_events').select('id, from_stage, to_stage, at').eq('contact_id', id).order('at', { ascending: false }).limit(50),
        supabase.from('v_tasks').select('id, title, due_at').eq('contact_id', id).order('due_at', { ascending: true }).limit(50),
        supabase.from('activities').select('id, type, occurred_at, notes, direction').eq('contact_id', id).in('type', TYPES)
          .order('occurred_at', { ascending: false }).limit(60),
      ])
      setS({
        status: 'ready',
        error: null,
        person,
        board: board.data || null,
        signal: signal.data || null,
        loan: matchLoan(loans.data, id),
        quick: quickFactsMap(quick.data),
        raw: raw.data?.raw || {},
        summary: summary.data || null,
        drafts: drafts.data || [],
        stageEvents: stageEvents.data || [],
        tasks: tasks.data || [],
        activity: activity.data || [],
      })
    } catch (e) {
      setS((x) => ({ ...x, status: x.person ? 'ready' : 'error', error: friendlyError(e) }))
    }
  }, [id])

  useEffect(() => {
    setS(EMPTY)
    load()
  }, [load])

  useEffect(() => {
    const again = () => load()
    const mine = (e) => e.detail?.contactId === id && load()
    window.addEventListener('crm-action:done', again)
    window.addEventListener('summary:refreshed', mine)
    return () => {
      window.removeEventListener('crm-action:done', again)
      window.removeEventListener('summary:refreshed', mine)
    }
  }, [id, load])

  // Bayway quick field: '' deletes it. Returns an error string or null.
  const saveQuick = async (field, value) => {
    const v = String(value || '').trim()
    const q = v
      ? supabase.from('lead_quick_facts').upsert({ contact_id: id, field, value: v, updated_at: new Date().toISOString() }, { onConflict: 'contact_id,field' })
      : supabase.from('lead_quick_facts').delete().eq('contact_id', id).eq('field', field)
    const { error } = await q
    if (error) return friendlyError(error)
    setS((x) => ({ ...x, quick: { ...x.quick, [field]: v || undefined } }))
    return null
  }

  // MPG Zoho field through crm-action. Nothing is kept locally on failure.
  const saveZoho = async (field, shown) => {
    const res = await invokeCrmAction(buildActionRequest({ action: 'set_fields', contactId: id, fields: { [field]: zohoValue(field, shown) } }))
    if (res?.status === 'ok') {
      await load()
      return null
    }
    return summarizeResult(res, 'mpg').text || "Couldn't save to Zoho, try again"
  }

  return { ...s, reload: load, saveQuick, saveZoho }
}
```

- [ ] **Step 2: Build check**

Run: `npx vite build`
Expected: `✓ built` (the hook isn't imported yet; this only checks syntax through the next tasks' imports, so also run `npx eslint src/lib/useRecord.js` if the project has ESLint configured).

- [ ] **Step 3: Commit**

```bash
git add src/lib/useRecord.js
git commit -m "feat(record): useRecord data hook"
```

---

### Task 11: The outcome sheet

**Files:** Create `src/components/OutcomeSheet.jsx`, `src/components/OutcomeSheet.render.test.jsx`

- [ ] **Step 1: Write the failing render test**

```jsx
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const sent = []
let reply = { status: 'ok', results: [{ step: 'log_call', ok: true }] }
vi.mock('../lib/writeback', () => ({ invokeCrmAction: async (r) => (sent.push(r), reply) }))
const refreshed = []
vi.mock('../lib/summaries', () => ({ refreshSummary: (id) => refreshed.push(id) }))
const { default: OutcomeSheet } = await import('./OutcomeSheet')

let host
const person = { id: 'c1', name: 'Marcus Ramirez', biz: 'bay', stage: 'Disclosed' }
async function render(props = {}) {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<OutcomeSheet person={person} completeTaskId="t1" onClose={() => {}} onLogged={() => {}} {...props} />))
}
const click = async (text) => act(async () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text).click())

beforeEach(() => {
  document.body.innerHTML = ''
  sent.length = 0
  refreshed.length = 0
  reply = { status: 'ok', results: [{ step: 'log_call', ok: true }] }
})

describe('OutcomeSheet', () => {
  it('Voicemail logs Left Message with a follow-up and refreshes the summary', async () => {
    await render()
    await click('Voicemail')
    await click('Log call')
    expect(sent[0].payload).toMatchObject({ outcome: 'Left Message', next_step: 'follow_up', complete_task_id: 't1' })
    expect(refreshed).toEqual(['c1'])
  })
  it('Talked asks when to follow up', async () => {
    await render()
    await click('Talked')
    expect(document.body.textContent).toContain('1 week')
    await click('1 week')
    await click('Log call')
    expect(sent[0].payload.outcome).toBe('Interested')
  })
  it('shows the CRM error and stays open', async () => {
    reply = { status: 'refused', error: 'Write-back is off for Bayway' }
    await render()
    await click('No answer')
    await click('Log call')
    expect(document.body.textContent).toContain('Write-back is off for Bayway')
    expect(refreshed).toEqual([])
  })
})
```

- [ ] **Step 2: Run and see it fail**

Run: `npx vitest run src/components/OutcomeSheet.render.test.jsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/components/OutcomeSheet.jsx`)

```jsx
// How the call went: Talked, Voicemail, No answer, Bad number (outcomes.js).
// One crm-action log_call writes the call, the follow-up and a New Lead's
// move to Attempted; then Where it stands is rewritten for this person.
// person: { id, name, biz, stage }
import { useState } from 'react'
import { Sheet, quickActionTone, inputCls } from './QuickActions'
import Button from './ui/Button'
import { CALL_OUTCOMES, TALKED_FOLLOW_UPS, outcomeRequest } from '../lib/outcomes'
import { invokeCrmAction } from '../lib/writeback'
import { summarizeResult } from '../lib/crmActions'
import { refreshSummary } from '../lib/summaries'

const pill = (on) =>
  `min-h-[44px] rounded-full border px-4 text-body font-semibold ${on ? 'border-[color:var(--heading)] bg-[color:var(--heading)] text-white' : 'border-line2 bg-panel text-ink2 hover:bg-hoverbg'}`

export default function OutcomeSheet({ person, completeTaskId, onClose, onLogged }) {
  const [outcome, setOutcome] = useState(null)
  const [choice, setChoice] = useState('tomorrow')
  const [picked, setPicked] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      const req = outcomeRequest({
        outcome, contactId: person.id, name: person.name, biz: person.biz, stage: person.stage,
        note, choice, picked: picked || undefined, completeTaskId,
      })
      const res = await invokeCrmAction(req)
      const sum = summarizeResult(res, person.biz)
      if (sum.tone === 'error') return setError(sum.text)
      refreshSummary(person.id)
      onLogged?.(sum)
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title="How did the call go?" subtitle={person.name} t={quickActionTone(person.biz)} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Outcome">
          {CALL_OUTCOMES.map((o) => (
            <button key={o.key} type="button" aria-pressed={outcome === o.key} onClick={() => setOutcome(o.key)} className={pill(outcome === o.key)}>
              {o.label}
            </button>
          ))}
        </div>
        {outcome && outcome !== 'talked' && (
          <div className="text-body text-muted">{CALL_OUTCOMES.find((o) => o.key === outcome).hint}</div>
        )}
        {outcome === 'talked' && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Follow up">
            {TALKED_FOLLOW_UPS.map((f) => (
              <button key={f.key} type="button" aria-pressed={choice === f.key} onClick={() => setChoice(f.key)} className={pill(choice === f.key)}>
                {f.label}
              </button>
            ))}
            {choice === 'pick' && <input type="date" aria-label="Follow-up date" value={picked} onChange={(e) => setPicked(e.target.value)} className={inputCls} />}
          </div>
        )}
        {outcome && (
          <input aria-label="Note" placeholder="One line about the call (optional)" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
        )}
        {error && <div className="rounded-lg border border-neg-line bg-neg-bg px-3 py-2 text-body text-neg-ink">{error}</div>}
        <Button onClick={save} disabled={!outcome || busy || (outcome === 'talked' && choice === 'pick' && !picked)} className="w-full rounded-full">
          {busy ? 'Saving…' : 'Log call'}
        </Button>
      </div>
    </Sheet>
  )
}
```

- [ ] **Step 4: Run and see it pass**

Run: `npx vitest run src/components/OutcomeSheet.render.test.jsx src/designSystem.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/components/OutcomeSheet.jsx src/components/OutcomeSheet.render.test.jsx
git commit -m "feat(record): four-outcome call sheet"
```

---

### Task 12: Record blocks (header, next step, stage track, facts, people, docs, where it stands)

**Files:** Create `src/components/record/RecordBlocks.jsx`; Modify `src/components/ScheduleEvent.jsx`

- [ ] **Step 1: A "Book" pill on ScheduleButton** (in `src/components/ScheduleEvent.jsx`)

Add `import Button from './ui/Button'`. Inside `ScheduleButton`, change the opening of the existing ternary from

```jsx
      {variant === 'icon' ? (
```

to

```jsx
      {variant === 'record' ? (
        <Button variant="secondary" className={`rounded-full ${className}`} onClick={() => setOpen(true)} data-action="book">
          Book
        </Button>
      ) : variant === 'icon' ? (
```

Nothing else changes: the icon and pill branches and the closing `)}` stay as they are.

- [ ] **Step 2: Write the blocks** (`src/components/record/RecordBlocks.jsx`)

```jsx
// The record page's blocks (spec 2026-12-10 record page, sections 3 and 4;
// visual notes). Each takes plain props; RecordPage wires the data.
import { useState } from 'react'
import Button, { buttonClass } from '../ui/Button'
import TemperaturePicker from '../TemperaturePicker'
import { ScheduleButton } from '../ScheduleEvent'
import PersonLink from '../PersonLink'
import { formatPhone, telHref } from '../../lib/phone'
import { callAttrs } from '../../lib/pendingCall'
import { smsHref } from '../../lib/dialTexts'
import { TEMP_LABEL } from '../../lib/leadRatings'
import { AGENT_LABEL } from '../../lib/loanAgents'
import { docsReminderText } from '../../lib/recordState'

const BIZ = {
  bay: { soft: 'var(--bay-soft)', line: 'var(--bay-line)', ink: 'var(--bay-ink)', fill: 'var(--bay)' },
  mpg: { soft: 'var(--mpg-soft)', line: 'var(--mpg-line)', ink: 'var(--mpg-ink)', fill: 'var(--mpg)' },
}
const initials = (name) => String(name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
const secondary = `${buttonClass({ variant: 'secondary' })} rounded-full`
const LABEL = 'text-micro font-semibold uppercase tracking-[.5px] text-dim'

export function Card({ title, children, className = '', ...rest }) {
  return (
    <section className={`cc-card rounded-card border border-line bg-panel p-4 shadow-card ${className}`} {...rest}>
      {title && <h2 className={`${LABEL} mb-2`}>{title}</h2>}
      {children}
    </section>
  )
}

// Name, subtitle, chips, actions, phone and email, bot chip.
export function RecordHeader({ person, biz, subtitle, stageChip, rating, quietText, bot, role, onMove, moveTargets, phone }) {
  const c = BIZ[biz] || BIZ.bay
  const [moving, setMoving] = useState(false)
  const tall = phone ? 'min-h-[44px]' : 'min-h-[40px]'
  return (
    <header className="flex flex-col gap-3" data-record-header>
      <div className="flex items-start gap-3">
        <span aria-hidden className="grid h-12 w-12 flex-none place-items-center rounded-full text-ui font-semibold" style={{ background: c.soft, color: c.ink }}>
          {initials(person.name)}
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-title font-semibold text-[color:var(--heading)]">{person.name || '(no name)'}</h1>
          <div className="truncate text-body text-muted">{subtitle}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {stageChip && (
          <span data-stage-chip className="rounded-full border px-3 py-1 text-caption font-semibold" style={{ background: c.soft, borderColor: c.line, color: c.ink }}>
            {stageChip}
          </span>
        )}
        {role === 'assistant' ? (
          rating?.temperature ? <span className="text-caption text-muted">{TEMP_LABEL[rating.temperature]}</span> : null
        ) : (
          <TemperaturePicker key={rating?.temperature || 'none'} contactId={person.id} businessId={biz} rating={rating} />
        )}
        {quietText && <span data-last-touch className="text-caption font-semibold text-[color:var(--warn-ink)]">{quietText}</span>}
        {bot && (
          <span data-bot-chip={bot.state} className="rounded-full bg-[color:var(--chrome-soft)] px-3 py-1 text-caption font-semibold text-[color:var(--chrome)]">
            {bot.text}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-2" data-actions>
        <a
          data-action="call"
          href={telHref(person.phone) || undefined}
          aria-disabled={!person.phone}
          {...callAttrs({ id: person.id, book: biz, name: person.name })}
          className={`${buttonClass()} ${tall} rounded-full`}
        >
          Call
        </a>
        <a data-action="text" href={smsHref(person.phone, '') || undefined} aria-disabled={!person.phone} className={`${secondary} ${tall}`}>
          Text
        </a>
        <a data-action="email" href={person.email ? `mailto:${person.email}` : undefined} aria-disabled={!person.email} className={`${secondary} ${tall}`}>
          Email
        </a>
        {role !== 'assistant' && (
          <>
            <ScheduleButton variant="record" businessId={biz} contactId={person.id} contactName={person.name} className={tall} />
            <div className="relative">
              <button type="button" data-action="move" aria-expanded={moving} onClick={() => setMoving((v) => !v)} className={`${secondary} ${tall}`}>
                Move stage
              </button>
              {moving && (
                <ul role="menu" className="absolute left-0 top-full z-20 mt-1 w-64 rounded-lg border border-line bg-panel p-1 shadow-float">
                  {moveTargets.map((t) => (
                    <li key={t.key}>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoving(false)
                          onMove(t)
                        }}
                        className="w-full rounded-md px-3 py-2 text-left text-body hover:bg-hoverbg"
                      >
                        {t.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-body">
        {person.phone ? (
          <a href={telHref(person.phone)} {...callAttrs({ id: person.id, book: biz, name: person.name })} className="font-semibold">
            {formatPhone(person.phone)}
          </a>
        ) : (
          <span className="text-muted">No phone</span>
        )}
        {person.email && (
          <a href={`mailto:${person.email}`} className="text-link">
            {person.email}
          </a>
        )}
      </div>
    </header>
  )
}

// The dark card (task or cadence), or the amber "No next step" card.
export function NextStepCard({ step, person, biz, onTomorrow, onDone, onAdd }) {
  if (step.kind === 'none') {
    return (
      <section data-next-step="none" className="flex items-center justify-between gap-3 rounded-card border border-[color:var(--warn-line)] bg-[color:var(--warn-bg)] px-5 py-4">
        <div className="text-ui font-semibold text-[color:var(--warn-ink)]">No next step</div>
        <Button onClick={onAdd} className="rounded-full">
          Add one
        </Button>
      </section>
    )
  }
  const outline = 'min-h-[40px] rounded-full border border-night-edge px-4 text-body font-semibold text-white hover:bg-white/10'
  return (
    <section data-next-step={step.kind} className="flex flex-col gap-3 rounded-card bg-night px-5 py-4 text-white">
      <div className="text-caption text-night-dim">Next step</div>
      <div className="text-lead font-semibold">{step.title}</div>
      <div className={`text-body ${step.overdue ? 'text-[color:var(--warn-line)]' : 'text-night-soft'}`}>{step.label}</div>
      <div className="flex flex-wrap gap-2">
        <a
          href={telHref(person.phone) || undefined}
          {...callAttrs({ id: person.id, book: biz, name: person.name })}
          className="inline-flex min-h-[40px] items-center rounded-full bg-white px-4 text-body font-semibold text-night"
        >
          Call now
        </a>
        {step.kind === 'task' && (
          <button type="button" onClick={onTomorrow} className={outline}>
            Tomorrow
          </button>
        )}
        <button type="button" onClick={onDone} className={outline}>
          Done
        </button>
      </div>
    </section>
  )
}

export function StageTrack({ track, biz, quietLine }) {
  const c = BIZ[biz] || BIZ.bay
  const color = (s) => (s.state === 'passed' ? c.fill : s.state === 'current' ? c.ink : 'var(--line)')
  return (
    <Card title="Stage" data-stage-track>
      {track.offTrack && <div className="mb-2 text-body text-muted">Off the board: {track.current || 'no stage'}</div>}
      <div className="flex gap-3">
        {track.groups.map((g) => (
          <div key={g.key} className="min-w-0 flex-1">
            <div className="mb-1 text-caption text-dim">{g.label}</div>
            <div className="flex gap-1">
              {g.segments.map((s) => (
                <span key={s.stage} title={s.label} data-segment={s.state} className="h-1.5 flex-1 rounded-full" style={{ background: color(s) }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      {quietLine && <div className="mt-2 text-caption text-muted">{quietLine}</div>}
    </Card>
  )
}

// facts: factsFor(); onSave(key, value) -> Promise<error | null>
export function FactsBlock({ facts, onSave, readOnly }) {
  const [errors, setErrors] = useState({})
  const [drafts, setDrafts] = useState({})
  const save = async (key, value) => {
    const err = await onSave(key, value)
    setErrors((e) => ({ ...e, [key]: err }))
    if (err) setDrafts((d) => ({ ...d, [key]: undefined }))
  }
  return (
    <Card title="Facts" data-facts={facts.mode}>
      <div data-facts-source className="mb-2 text-caption text-dim">
        {facts.note}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {facts.items.map((f) => {
          const editable = f.editable && !readOnly
          const value = drafts[f.key] ?? f.value
          return (
            <div key={f.key} className="min-w-0">
              <dt className="text-caption text-dim">{f.label}</dt>
              <dd data-fact={f.key} className="mt-0.5 text-lead">
                {!editable ? (
                  f.value || '—'
                ) : f.options ? (
                  <select
                    data-fact-input={f.key}
                    aria-label={f.label}
                    value={value}
                    onChange={(e) => {
                      setDrafts((d) => ({ ...d, [f.key]: e.target.value }))
                      save(f.key, e.target.value)
                    }}
                    className="w-full rounded-lg border border-line2 bg-panel px-2 py-1.5 text-body"
                  >
                    <option value="">—</option>
                    {f.options.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    data-fact-input={f.key}
                    aria-label={f.label}
                    value={value}
                    placeholder={f.placeholder || ''}
                    onChange={(e) => setDrafts((d) => ({ ...d, [f.key]: e.target.value }))}
                    onBlur={(e) => e.target.value !== f.value && save(f.key, e.target.value)}
                    className="w-full rounded-lg border border-line2 bg-panel px-2 py-1.5 text-body"
                  />
                )}
                {errors[f.key] && <div data-fact-error={f.key} className="mt-1 text-caption text-neg-ink">{errors[f.key]}</div>}
              </dd>
            </div>
          )
        })}
      </dl>
    </Card>
  )
}

// people: [{ key, role, name, contactId?, phone? }]
export function PeopleBlock({ people }) {
  if (!people.length) return null
  return (
    <Card title="People on the deal">
      <ul className="flex flex-col gap-2">
        {people.map((p) => (
          <li key={p.key} className="flex items-baseline justify-between gap-3 text-body">
            <span className="text-dim">{p.role}</span>
            {p.contactId ? (
              <PersonLink id={p.contactId} className="truncate font-semibold">
                {p.name}
              </PersonLink>
            ) : (
              <span className="truncate font-semibold">{p.name}</span>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function peopleFor({ biz, loan, agents, raw }) {
  if (biz === 'mpg') {
    return [
      raw?.Company && { key: 'co', role: 'Business', name: raw.Company },
      raw?.Owner?.name && { key: 'owner', role: 'Zoho owner', name: raw.Owner.name },
    ].filter(Boolean)
  }
  return [
    ...(agents || []).map((a) => ({ key: `a-${a.id}`, role: AGENT_LABEL[a.kind] || 'Agent', name: a.matched_name || a.name, contactId: a.matched_contact_id || null })),
    loan?.title_company && { key: 'title', role: 'Title company', name: loan.title_company },
    loan?.co_borrower_name && { key: 'co', role: 'Co-borrower', name: loan.co_borrower_name },
  ].filter(Boolean)
}

// Bayway: outstanding docs (docRows), oldest in amber, one reminder text.
// MPG: Zoho's Statement status.
export function DocsBlock({ biz, person, needed, statementStatus }) {
  if (biz === 'mpg') {
    return (
      <Card title="Statements">
        <div className="text-body">{statementStatus || 'Not asked yet'}</div>
      </Card>
    )
  }
  if (!needed.length) return null
  const oldest = Math.max(...needed.map((d) => d.days ?? 0))
  const href = smsHref(person.phone, docsReminderText(person.name, needed.map((d) => d.name)))
  return (
    <section data-docs className="rounded-lg border border-[color:var(--warn-line)] bg-[color:var(--warn-bg)] p-4">
      <h2 className={`${LABEL} mb-2`}>Docs outstanding</h2>
      <ul className="flex flex-col gap-1 text-body">
        {needed.map((d) => (
          <li key={d.id} className="flex justify-between gap-3">
            <span>{d.name}</span>
            <span className={`num ${d.days === oldest ? 'font-semibold text-[color:var(--warn-ink)]' : 'text-dim'}`}>{d.label}</span>
          </li>
        ))}
      </ul>
      {href && (
        <a href={href} data-docs-reminder className={`${secondary} mt-3`}>
          Text a reminder
        </a>
      )}
    </section>
  )
}

export function WhereItStands({ summary }) {
  return (
    <section data-where-it-stands className="rounded-lg bg-panel2 p-4">
      <h2 className={`${LABEL} mb-1`}>Where it stands</h2>
      {summary ? (
        <>
          <p className="text-ui">{summary.summary}</p>
          <div className="mt-1 text-caption text-dim">
            Updated {new Date(summary.generated_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </div>
        </>
      ) : (
        <p className="text-body text-muted">No summary yet. One is written tonight, or right after the next call you log here.</p>
      )}
    </section>
  )
}
```

- [ ] **Step 3: Check the design system**

Run: `npx vitest run src/designSystem.test.js src/components/ScheduleEvent.render.test.jsx`
Expected: PASS. If the design-system test flags `h-1.5` or another class, swap it for the nearest allowed one; don't loosen the test.

- [ ] **Step 4: Commit**

```bash
git add src/components/record/RecordBlocks.jsx src/components/ScheduleEvent.jsx
git commit -m "feat(record): header, next step, stage, facts, people, docs, summary blocks"
```

---

### Task 13: Timeline and command box

**Files:** Create `src/components/record/RecordTimeline.jsx`

- [ ] **Step 1: Write it** (`src/components/record/RecordTimeline.jsx`)

```jsx
// Timeline (Conversation, Notes, Tasks, Files) and the command box, which
// saves a note or runs one confirmed command for this person.
import { forwardRef, useImperativeHandle, useRef, useState } from 'react'
import Button, { buttonClass } from '../ui/Button'
import ContactTasks from '../ContactTasks'
import DocsChecklist from '../DocsChecklist'
import { TABS, timelineItems, visibleItems } from '../../lib/timeline'
import { parseRecordCommand } from '../../lib/voiceTask'
import { buildActionRequest, summarizeResult } from '../../lib/crmActions'
import { invokeCrmAction } from '../../lib/writeback'
import { followUpEventRow, insertContactEvent, notifyContactEventsChanged } from '../../lib/contactEvents'
import { useSpeech } from '../../lib/useSpeech'

const when = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export function Timeline({ rec, biz }) {
  const [tab, setTab] = useState('conversation')
  const [showSync, setShowSync] = useState(false)
  const items = timelineItems({ activities: rec.activity, stageEvents: rec.stageEvents })
  const view = visibleItems(items, tab, showSync)
  return (
    <section aria-label="Timeline" data-timeline>
      <div role="tablist" className="flex gap-4 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px min-h-[40px] border-b-2 text-body ${tab === t.key ? 'border-[color:var(--chrome)] font-semibold text-[color:var(--text)]' : 'border-transparent text-muted'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="pt-3">
        {tab === 'tasks' && (
          <ContactTasks businessId={biz} contactId={rec.person.id} contactName={rec.person.name} tasks={{ tasks: rec.tasks, loading: false, reload: rec.reload }} />
        )}
        {tab === 'files' && (biz === 'bay' ? <DocsChecklist contactId={rec.person.id} onChange={rec.reload} /> : <div className="text-body text-muted">Statements and files live in Zoho.</div>)}
        {(tab === 'conversation' || tab === 'notes') && (
          <>
            {tab === 'conversation' && view.syncCount > 0 && (
              <label className="mb-2 flex items-center gap-2 text-caption text-dim">
                <input type="checkbox" checked={showSync} onChange={(e) => setShowSync(e.target.checked)} />
                Show sync events ({view.syncCount})
              </label>
            )}
            {view.items.length === 0 && <div className="text-body text-muted">Nothing logged yet.</div>}
            <ol className="flex flex-col gap-2">
              {view.items.map((i) =>
                i.kind === 'bubble' ? (
                  <li key={i.id} data-item="bubble" data-dir={i.dir} className={`flex ${i.dir === 'out' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[80%] rounded-lg px-3 py-2 text-body ${
                        i.dir === 'out' ? 'rounded-br-md bg-[color:var(--chrome)] text-white' : 'rounded-bl-md bg-panel2'
                      }`}
                    >
                      <div className="whitespace-pre-line break-words">{i.text}</div>
                      <div className={`mt-1 text-caption ${i.dir === 'out' ? 'text-white/80' : 'text-dim'}`}>
                        {i.label} · {when(i.at)}
                      </div>
                    </div>
                  </li>
                ) : (
                  <li key={i.id} data-item={i.kind} className="flex gap-3 rounded-lg border border-line px-3 py-2 text-body">
                    <span className="w-20 flex-none text-caption font-semibold text-dim">{i.label}</span>
                    <span className="min-w-0 flex-1 break-words">{i.text}</span>
                    <span className="num flex-none text-caption text-dim">{when(i.at)}</span>
                  </li>
                ),
              )}
            </ol>
          </>
        )}
      </div>
    </section>
  )
}

// ref: { focus(prefill?), listen() } for the phone thumb bar.
export const CommandBox = forwardRef(function CommandBox({ rec, biz, nextTask, targets, limited }, ref) {
  const [text, setText] = useState('')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const input = useRef(null)
  const speech = useSpeech({ onFinal: (t) => setText((x) => `${x ? `${x} ` : ''}${t}`.trim()) })

  useImperativeHandle(ref, () => ({
    focus: (prefill) => {
      if (prefill) setText(prefill)
      input.current?.focus()
    },
    listen: () => speech.start(),
  }))

  const contactId = rec.person.id
  const send = async (req) => {
    const res = await invokeCrmAction(req)
    return summarizeResult(res, biz)
  }

  const run = async (cmd) => {
    setBusy(true)
    setMsg(null)
    try {
      let sum
      if (cmd.kind === 'note') sum = await send(buildActionRequest({ action: 'add_note', contactId, body: cmd.body }))
      if (cmd.kind === 'task') sum = await send(buildActionRequest({ action: 'create_task', contactId, title: cmd.title, dueDate: cmd.dueOn }))
      if (cmd.kind === 'reschedule') sum = await send(buildActionRequest({ action: 'push_task', taskId: cmd.taskId, dueDate: cmd.dueOn }))
      if (cmd.kind === 'temperature') sum = await send(buildActionRequest({ action: 'set_temperature', contactId, temperature: cmd.temperature }))
      if (cmd.kind === 'stage') sum = await send(buildActionRequest({ action: 'set_stage', contactId, target: cmd.target }))
      // A time said out loud becomes a timed follow-up on the calendar too.
      if (sum.tone !== 'error' && cmd.time && (cmd.kind === 'task' || cmd.kind === 'reschedule')) {
        const row = followUpEventRow({ businessId: biz, contactId, dayKey: cmd.dueOn, time: cmd.time, title: cmd.title })
        if (row) {
          await insertContactEvent(row)
          notifyContactEventsChanged()
        }
      }
      setMsg(sum)
      if (sum.tone !== 'error') {
        setText('')
        setPreview(null)
      }
    } finally {
      setBusy(false)
    }
  }

  const submit = () => {
    if (!text.trim() || busy) return
    if (preview) return run(preview)
    const cmd = parseRecordCommand(text, { nextTask, targets, limited })
    if (cmd.kind === 'note') return run(cmd)
    setPreview(cmd)
  }

  return (
    <div data-command-box className="flex flex-col gap-2">
      {preview && (
        <div data-command-preview className="flex flex-wrap items-center gap-2 rounded-lg bg-[color:var(--chrome-soft)] px-3 py-2 text-body">
          <span className="min-w-0 flex-1">{preview.preview}</span>
          {preview.ambiguous && (
            <button type="button" className="text-caption font-semibold text-link" onClick={() => run({ kind: 'note', body: text.trim() })}>
              Save as note instead
            </button>
          )}
          <Button size="sm" className="rounded-full" onClick={() => run(preview)} disabled={busy}>
            Confirm
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>
            Cancel
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        <input
          ref={input}
          aria-label="Add a note or a command"
          placeholder="Add a note, or: push the lock call to Friday 10am"
          value={speech.listening && speech.interim ? `${text} ${speech.interim}` : text}
          onChange={(e) => {
            setText(e.target.value)
            setPreview(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              submit()
            }
            if (e.key === 'Escape') setPreview(null)
          }}
          className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-line2 bg-panel px-3 text-body"
        />
        <button
          type="button"
          aria-label={speech.listening ? 'Stop listening' : 'Say it'}
          aria-pressed={speech.listening}
          onClick={() => (speech.listening ? speech.stop() : speech.start())}
          className={`${buttonClass({ variant: 'secondary' })} min-h-[44px] rounded-full`}
        >
          {speech.listening ? 'Stop' : 'Mic'}
        </button>
        <Button onClick={submit} disabled={busy || !text.trim()} className="min-h-[44px] rounded-full">
          Send
        </Button>
      </div>
      {msg && <div className={`text-caption ${msg.tone === 'error' ? 'text-neg-ink' : 'text-dim'}`}>{msg.text}</div>}
    </div>
  )
})
```

`Button variant="ghost"` must exist in `ui/Button.jsx`'s `VARIANT`. If it doesn't, use `variant="secondary"` for Cancel.

- [ ] **Step 2: Check the design system**

Run: `npx vitest run src/designSystem.test.js`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/components/record/RecordTimeline.jsx
git commit -m "feat(record): timeline and command box"
```

---

### Task 14: `RecordPage` (panel, full page, phone)

**Files:** Create `src/components/record/RecordPage.jsx`, `src/components/record/RecordPage.render.test.jsx`

- [ ] **Step 1: Write the failing render tests** (`src/components/record/RecordPage.render.test.jsx`)

```jsx
// @vitest-environment jsdom
// RecordPage: same action order for both books; Bayway facts read-only with
// an Arive file, quick fields without; MPG write-back success and failure;
// bot chip; panel, full and phone layouts.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let REC
vi.mock('../../lib/useRecord', () => ({ useRecord: () => REC }))
vi.mock('../../lib/useLeadRatings', () => ({ useLeadRatings: () => new Map() }))
vi.mock('../../lib/usePriorityQueue', () => ({ usePriorityQueue: () => ({ rules: (globalThis.__RULES) }) }))
vi.mock('../../lib/useBorrowerDocs', () => ({ useBorrowerDocs: () => ({ docs: [], loading: false }) }))
vi.mock('../../lib/loanAgents', () => ({ AGENT_LABEL: { buyer_agent: "Buyer's agent" }, useLoanAgents: () => ({ byContact: new Map() }) }))
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ role: globalThis.__ROLE || 'owner' }) }))
vi.mock('../TemperaturePicker', () => ({ default: () => <span data-temp /> }))
vi.mock('../ContactTasks', () => ({ default: () => null }))
vi.mock('../DocsChecklist', () => ({ default: () => null }))
vi.mock('../../lib/writeback', () => ({ invokeCrmAction: vi.fn() }))

const { DEFAULT_RULES } = await import('../../lib/priorityQueue')
globalThis.__RULES = DEFAULT_RULES
const { default: RecordPage } = await import('./RecordPage')

const base = (o = {}) => ({
  status: 'ready', error: null,
  person: { id: 'c1', business_id: 'bay', name: 'Marcus Ramirez', phone: '7135550142', email: 'm@x.com', stage: 'Disclosed', on_board: true, company: null },
  board: { id: 'c1', stage: 'Disclosed', stage_since: new Date(Date.now() - 4 * 86400000).toISOString() },
  signal: { lead_source: 'Zillow', last_outbound_at: new Date(Date.now() - 86400000).toISOString() },
  loan: null, quick: {}, raw: {}, summary: null, drafts: [], stageEvents: [], tasks: [], activity: [],
  reload: vi.fn(), saveQuick: vi.fn(async () => null), saveZoho: vi.fn(async () => null),
  ...o,
})

let host
async function render(layout = 'panel') {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () => createRoot(host).render(<MemoryRouter><RecordPage id="c1" layout={layout} onClose={() => {}} onExpand={() => {}} /></MemoryRouter>))
}
const actions = () => [...host.querySelectorAll('[data-actions] [data-action]')].map((a) => a.getAttribute('data-action'))

beforeEach(() => {
  document.body.innerHTML = ''
  globalThis.__ROLE = 'owner'
  REC = base()
})

describe('RecordPage', () => {
  it('keeps the same actions, in the same order, for both books', async () => {
    await render()
    expect(actions()).toEqual(['call', 'text', 'email', 'book', 'move'])
    document.body.innerHTML = ''
    REC = base({ person: { ...base().person, business_id: 'mpg', stage: 'Open' }, board: { id: 'c1', stage: 'Open' } })
    await render()
    expect(actions()).toEqual(['call', 'text', 'email', 'book', 'move'])
  })
  it('Call is a tel: link that PostCallHost can follow', async () => {
    await render()
    expect(host.querySelector('[data-action="call"]').getAttribute('href')).toBe('tel:7135550142')
  })
  it('Bayway with an Arive file: facts are read-only and labeled', async () => {
    REC = base({ loan: { id: 'L1', contact_id: 'c1', amount: 384000, purpose: 'Purchase', loan_type: 'Conventional', term_months: 360, lender: 'UWM', last_seen_at: '2026-12-09T14:00:00Z' } })
    await render()
    expect(host.querySelector('[data-facts]').getAttribute('data-facts')).toBe('arive')
    expect(host.querySelector('[data-facts-source]').textContent).toMatch(/^From Arive, imported/)
    expect(host.querySelector('[data-fact-input]')).toBeNull()
    expect(host.querySelector('[data-fact="amount"]').textContent).toBe('$384,000')
  })
  it('Bayway without one: quick fields save', async () => {
    await render()
    const sel = host.querySelector('select[data-fact-input="program"]')
    await act(async () => {
      sel.value = 'FHA'
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(REC.saveQuick).toHaveBeenCalledWith('program', 'FHA')
  })
  it('MPG: a failed Zoho save shows the old value and the error', async () => {
    REC = base({
      person: { ...base().person, business_id: 'mpg', stage: 'Open' },
      raw: { Current_Processor: 'Square' },
      saveZoho: vi.fn(async () => "Couldn't save to Zoho, try again"),
    })
    await render()
    const sel = host.querySelector('select[data-fact-input="Current_Processor"]')
    await act(async () => {
      sel.value = 'Clover'
      sel.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(REC.saveZoho).toHaveBeenCalledWith('Current_Processor', 'Clover')
    expect(host.querySelector('[data-fact-error="Current_Processor"]').textContent).toBe("Couldn't save to Zoho, try again")
    expect(sel.value).toBe('Square')
  })
  it('shows the bot chip only when a bot is involved', async () => {
    await render()
    expect(host.querySelector('[data-bot-chip]')).toBeNull()
    document.body.innerHTML = ''
    REC = base({ drafts: [{ created_at: new Date().toISOString() }] })
    await render()
    expect(host.querySelector('[data-bot-chip]').getAttribute('data-bot-chip')).toBe('active')
  })
  it('No next step shows the amber card', async () => {
    await render()
    expect(host.querySelector('[data-next-step]').getAttribute('data-next-step')).toBe('none')
  })
  it('lays out as panel, full page or phone', async () => {
    await render('panel')
    expect(host.querySelector('[data-record-layout]').getAttribute('data-record-layout')).toBe('panel')
    expect(host.querySelector('[data-where-it-stands]')).toBeNull()
    document.body.innerHTML = ''
    await render('full')
    expect(host.querySelector('[data-record-layout="full"] [data-where-it-stands]')).not.toBeNull()
    document.body.innerHTML = ''
    await render('phone')
    const bar = host.querySelector('[data-thumb-bar]')
    expect([...bar.querySelectorAll('a,button')].map((b) => b.textContent)).toEqual(['Call', 'Text', 'Note', 'Say it'])
  })
  it('the assistant gets Call, Text and Email only', async () => {
    globalThis.__ROLE = 'assistant'
    await render()
    expect(actions()).toEqual(['call', 'text', 'email'])
  })
})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/components/record/RecordPage.render.test.jsx`
Expected: FAIL, module not found.

- [ ] **Step 3: Implement** (`src/components/record/RecordPage.jsx`)

```jsx
// One person, both books (spec 2026-12-10 record page). layout:
//   'panel' side panel (one column, command box pinned at the bottom)
//   'full'  /people/:id on desktop (two columns, Where it stands)
//   'phone' /people/:id on phone (one column, thumb bar)
import { useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useRecord } from '../../lib/useRecord'
import { useLeadRatings } from '../../lib/useLeadRatings'
import { usePriorityQueue } from '../../lib/usePriorityQueue'
import { useBorrowerDocs } from '../../lib/useBorrowerDocs'
import { useLoanAgents } from '../../lib/loanAgents'
import { docRows } from '../../lib/docChecklist'
import { factsFor } from '../../lib/recordFacts'
import { stageTrack } from '../../lib/stageTrack'
import { nextStepFor, botState, moveTargets } from '../../lib/recordState'
import { quietFor, lastTouchAt } from '../../lib/quiet'
import { calendarDaysSince } from '../../lib/priorityQueue'
import { buildActionRequest, followUpDate } from '../../lib/crmActions'
import { invokeCrmAction } from '../../lib/writeback'
import { telHref } from '../../lib/phone'
import { callAttrs } from '../../lib/pendingCall'
import { smsHref } from '../../lib/dialTexts'
import { buttonClass } from '../ui/Button'
import { Loading, SkeletonLines } from '../ui/Skeleton'
import OutcomeSheet from '../OutcomeSheet'
import { RecordHeader, NextStepCard, StageTrack, FactsBlock, PeopleBlock, peopleFor, DocsBlock, WhereItStands } from './RecordBlocks'
import { Timeline, CommandBox } from './RecordTimeline'

const BOOK = { bay: 'Bayway', mpg: 'MPG' }
const CRM = { bay: 'FUB', mpg: 'Zoho' }
const ago = (n) => (n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`)

export default function RecordPage({ id, layout = 'panel', onClose, onExpand }) {
  const rec = useRecord(id)
  const { role } = useAuth() || {}
  const ratings = useLeadRatings()
  const { rules } = usePriorityQueue()
  const docs = useBorrowerDocs(rec.person?.business_id === 'bay' ? id : null)
  const agents = useLoanAgents(rec.person?.business_id === 'bay' ? [id] : [])
  const [outcome, setOutcome] = useState(null)
  const box = useRef(null)
  const now = Date.now()

  if (rec.status === 'loading') {
    return (
      <div data-record-layout={layout} className="p-5">
        <Loading label="Loading">
          <SkeletonLines lines={6} />
        </Loading>
      </div>
    )
  }
  if (rec.status !== 'ready') {
    return (
      <div data-record-layout={layout} className="p-5 text-body text-muted">
        {rec.status === 'missing' ? 'This person is not in Sales OS.' : rec.error || 'Couldn’t load this person.'}
      </div>
    )
  }

  const { person } = rec
  const biz = person.business_id
  const limited = role === 'assistant'
  const stage = rec.board?.stage || person.stage
  const row = { ...person, ...rec.board, ...rec.signal, stage }
  const quiet = rules ? quietFor(row, rules, now) : null
  const touch = rules ? lastTouchAt(row, rules) : null
  const touchDays = calendarDaysSince(touch, now)
  const daysIn = calendarDaysSince(rec.board?.stage_since, now)
  const step = nextStepFor({ tasks: rec.tasks, stage, biz, now })
  const nextTask = step.kind === 'task' ? { id: step.taskId, title: step.title } : null
  const facts = factsFor({ biz, loan: rec.loan, quick: rec.quick, raw: rec.raw, source: rec.signal?.lead_source, now })
  const track = stageTrack(biz, stage, rec.loan)
  const bot = botState({ drafts: rec.drafts, lastTouchAt: touch, name: person.name })
  const needed = docRows(docs.docs || [], now).filter((d) => d.status === 'needed')
  const targets = moveTargets(biz)
  const subtitle = [biz === 'mpg' ? person.company : rec.loan?.loan_type, rec.raw?.City || rec.loan?.property_state, `${BOOK[biz]} · ${CRM[biz]}`].filter(Boolean).join(' · ')

  const move = async (t) => {
    await invokeCrmAction(buildActionRequest({ action: 'set_stage', contactId: id, target: t.key }))
  }
  const tomorrow = async () => {
    await invokeCrmAction(buildActionRequest({ action: 'push_task', taskId: step.taskId, dueDate: followUpDate('tomorrow') }))
  }
  const done = async () => {
    if (limited) {
      if (step.kind === 'task') await invokeCrmAction(buildActionRequest({ action: 'complete_task', taskId: step.taskId }))
      return
    }
    setOutcome({ completeTaskId: step.kind === 'task' ? step.taskId : undefined })
  }
  const saveFact = (key, value) => (biz === 'mpg' ? rec.saveZoho(key, value) : rec.saveQuick(key, value))

  const header = (
    <RecordHeader
      person={person}
      biz={biz}
      subtitle={subtitle}
      stageChip={stage ? `${stage}${daysIn != null ? ` · day ${daysIn}` : ''}` : null}
      rating={ratings.get(id) || null}
      quietText={quiet && touchDays != null ? `Last touch ${ago(touchDays)}` : null}
      bot={bot}
      role={role}
      onMove={move}
      moveTargets={targets}
      phone={layout === 'phone'}
    />
  )
  const next = <NextStepCard step={step} person={person} biz={biz} onTomorrow={tomorrow} onDone={done} onAdd={() => box.current?.focus('add task: ')} />
  const quietLine = quiet ? `Quiet limit for this stage: ${quiet.limit} days. Last touch ${ago(quiet.daysSinceTouch)}.` : null
  const stageBlock = <StageTrack track={track} biz={biz} quietLine={layout === 'full' ? quietLine : null} />
  const factsBlock = <FactsBlock facts={facts} onSave={saveFact} readOnly={limited} />
  const peopleBlock = <PeopleBlock people={peopleFor({ biz, loan: rec.loan, agents: agents.byContact.get(id), raw: rec.raw })} />
  const docsBlock = <DocsBlock biz={biz} person={person} needed={needed} statementStatus={rec.raw?.Statement_Status} />
  const timeline = <Timeline rec={rec} biz={biz} />
  const command = <CommandBox ref={box} rec={rec} biz={biz} nextTask={nextTask} targets={targets} limited={limited} />
  const sheet = outcome && (
    <OutcomeSheet person={{ id, name: person.name, biz, stage }} completeTaskId={outcome.completeTaskId} onClose={() => setOutcome(null)} onLogged={rec.reload} />
  )

  if (layout === 'full') {
    return (
      <div data-record-layout="full" className="mx-auto flex max-w-[1200px] flex-col gap-5">
        {header}
        <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
          <div className="flex flex-col gap-4">
            {factsBlock}
            {stageBlock}
            {docsBlock}
            {peopleBlock}
          </div>
          <div className="flex flex-col gap-4">
            {next}
            <WhereItStands summary={rec.summary} />
            {timeline}
            {command}
          </div>
        </div>
        {sheet}
      </div>
    )
  }

  const body = (
    <div className="flex flex-col gap-4">
      {header}
      {next}
      {stageBlock}
      {factsBlock}
      {peopleBlock}
      {docsBlock}
      {timeline}
    </div>
  )

  if (layout === 'phone') {
    const thumb = 'min-h-[52px] flex-1 rounded-full'
    return (
      <div data-record-layout="phone" className="flex flex-col gap-4 pb-28">
        {body}
        {command}
        <nav data-thumb-bar className="fixed inset-x-0 bottom-0 z-30 flex gap-2 bg-panel px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-float">
          <a href={telHref(person.phone) || undefined} {...callAttrs({ id, book: biz, name: person.name })} className={`${buttonClass()} ${thumb}`}>
            Call
          </a>
          <a href={smsHref(person.phone, '') || undefined} className={`${buttonClass({ variant: 'secondary' })} ${thumb}`}>
            Text
          </a>
          <button type="button" onClick={() => box.current?.focus()} className={`${buttonClass({ variant: 'secondary' })} ${thumb}`}>
            Note
          </button>
          <button type="button" onClick={() => box.current?.listen()} className={`${buttonClass({ variant: 'secondary' })} ${thumb}`}>
            Say it
          </button>
        </nav>
        {sheet}
      </div>
    )
  }

  // Side panel: header bar with Expand and Close, body scrolls, command box pinned.
  return (
    <div data-record-layout="panel" className="flex h-full flex-col">
      <div className="flex justify-end gap-2 border-b border-line px-4 py-2">
        <button type="button" aria-label="Open full page" onClick={onExpand} className={`${buttonClass({ variant: 'secondary' })} h-9 w-9 rounded-full px-0`}>
          ⤢
        </button>
        <button type="button" aria-label="Close" onClick={onClose} className={`${buttonClass({ variant: 'secondary' })} h-9 w-9 rounded-full px-0`}>
          ✕
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">{body}</div>
      <div className="border-t border-line bg-panel p-4">{command}</div>
      {sheet}
    </div>
  )
}
```

`PeopleBlock` returns null when empty, so the render test's empty agent map is fine. `useLoanAgents([])` must do nothing for an empty list; it already skips when the key is empty.

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run src/components/record/RecordPage.render.test.jsx src/designSystem.test.js`
Expected: PASS. If `docRows` complains about `[]`, it won't (it filters an array); if the `useLoanAgents` mock shape differs from the real one, keep the real return shape `{ byContact, checked }` in the mock.

- [ ] **Step 5: Commit**

```bash
git add src/components/record/RecordPage.jsx src/components/record/RecordPage.render.test.jsx
git commit -m "feat(record): RecordPage with panel, full and phone layouts"
```

---

### Task 15: Hosts, route and the PersonSheet shim

**Files:**
- Create `src/components/RecordHost.jsx`, `src/pages/PersonPage.jsx`
- Modify `src/components/PersonSheet.jsx`, `src/components/Layout.jsx`, `src/App.jsx`, `src/lib/roles.js`, `src/lib/roles.test.js`
- Delete `src/components/PersonSheet.render.test.jsx`

- [ ] **Step 1: Write the failing tests**

Append to `src/lib/roles.test.js`:

```js
describe('record page route', () => {
  it('the assistant can open a person', () => {
    expect(canVisit('assistant', '/people/0b9a3c2e-1f5d-4a8b-9c7e-2d4f6a8b0c1e')).toBe(true)
    expect(canVisit('assistant', '/people/borrowers')).toBe(false)
  })
})
```

Create `src/components/RecordHost.render.test.jsx`:

```jsx
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
vi.mock('./record/RecordPage', () => ({ default: ({ id, layout }) => <div data-record={id} data-layout={layout} /> }))
const { RecordHost } = await import('./RecordHost')
const { openPerson } = await import('../lib/openPerson')

let host
let path
function Where() {
  path = useLocation().pathname
  return null
}
async function render() {
  host = document.createElement('div')
  document.body.appendChild(host)
  await act(async () =>
    createRoot(host).render(
      <MemoryRouter initialEntries={['/pipeline']}>
        <Routes>
          <Route path="*" element={<><RecordHost /><Where /></>} />
        </Routes>
      </MemoryRouter>,
    ),
  )
}

beforeEach(() => {
  document.body.innerHTML = ''
  window.matchMedia = (q) => ({ matches: globalThis.__PHONE && q.includes('max-width'), addEventListener() {}, removeEventListener() {} })
})

describe('RecordHost', () => {
  it('opens the side panel on desktop; Esc closes it', async () => {
    globalThis.__PHONE = false
    await render()
    await act(async () => openPerson('c1'))
    expect(host.querySelector('[data-record="c1"]').getAttribute('data-layout')).toBe('panel')
    expect(host.querySelector('aside[aria-label="Person"]')).not.toBeNull()
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(host.querySelector('[data-record]')).toBeNull()
  })
  it('goes full screen on phone', async () => {
    globalThis.__PHONE = true
    await render()
    await act(async () => openPerson('c1'))
    expect(path).toBe('/people/c1')
  })
})
```

- [ ] **Step 2: Run and see them fail**

Run: `npx vitest run src/lib/roles.test.js src/components/RecordHost.render.test.jsx`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/lib/openPerson.js`:

```js
// One way to open a person from anywhere: any name calls openPerson(id) and
// RecordHost (mounted in Layout) shows the record. A ?person=<id> link opens
// it once on load (Slack alerts, briefing emails).
const listeners = new Set()
export function openPerson(id) {
  if (id) listeners.forEach((fn) => fn(id))
}
export function onOpenPerson(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
```

`src/components/RecordHost.jsx`:

```jsx
// Shows the record page as a right-side panel (no backdrop: the page behind
// stays usable), or, on a phone, goes to /people/:id full screen.
// Spec 2026-12-10 record page, section 2.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import RecordPage from './record/RecordPage'
import { onOpenPerson } from '../lib/openPerson'

const isPhone = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches

export function RecordHost() {
  const [id, setId] = useState(null)
  const navigate = useNavigate()

  useEffect(
    () =>
      onOpenPerson((next) => {
        if (isPhone()) {
          setId(null)
          navigate(`/people/${next}`)
        } else setId(next)
      }),
    [navigate],
  )

  // ?person=<id> opens that person once.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const linked = params.get('person')
    if (!linked) return
    params.delete('person')
    const qs = params.toString()
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`)
    if (isPhone()) navigate(`/people/${linked}`)
    else setId(linked)
  }, [navigate])

  useEffect(() => {
    if (!id) return undefined
    const onKey = (e) => e.key === 'Escape' && setId(null)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [id])

  if (!id) return null
  return (
    <aside aria-label="Person" className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[520px] flex-col border-l border-line bg-panel shadow-float">
      <RecordPage
        key={id}
        id={id}
        layout="panel"
        onClose={() => setId(null)}
        onExpand={() => {
          setId(null)
          navigate(`/people/${id}`)
        }}
      />
    </aside>
  )
}
```

`src/pages/PersonPage.jsx`:

```jsx
// /people/:id: the record page as a full page (two columns), or full screen
// with the thumb bar on a phone.
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import RecordPage from '../components/record/RecordPage'

const query = '(max-width: 767px)'
const phoneNow = () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches

export default function PersonPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [phone, setPhone] = useState(phoneNow)
  useEffect(() => {
    const m = window.matchMedia?.(query)
    if (!m) return undefined
    const on = () => setPhone(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return <RecordPage key={id} id={id} layout={phone ? 'phone' : 'full'} onClose={() => navigate(-1)} />
}
```

Replace the whole of `src/components/PersonSheet.jsx` with the shim:

```jsx
// Kept so the many `openPerson` imports (and their test mocks) keep working.
// The contact card is now the record page: RecordHost (side panel) and
// /people/:id. Spec 2026-12-10 record page.
import RecordPage from './record/RecordPage'
import { openPerson } from '../lib/openPerson'

export { openPerson }

// Older callers render a sheet inline with an id; give them the panel.
export default function PersonSheet({ id, onClose }) {
  return (
    <aside aria-label="Person" className="fixed inset-y-0 right-0 z-40 flex w-full max-w-[520px] flex-col border-l border-line bg-panel shadow-float">
      <RecordPage id={id} layout="panel" onClose={onClose} onExpand={() => {
        onClose?.()
        window.location.assign(`/people/${id}`)
      }} />
    </aside>
  )
}
```

`src/components/Layout.jsx`: replace `import { PersonSheetHost } from './PersonSheet'` with `import { RecordHost } from './RecordHost'`, and `<PersonSheetHost />` with `<RecordHost />`.

`src/App.jsx`: add `const PersonPage = lazyPage(() => import('./pages/PersonPage'))` beside the other lazy pages. Add `<Route path="/people/:id" element={<PersonPage />} />` inside the Layout routes, next to the People `SectionTabs` routes from the navigation plan. React Router ranks `/people/borrowers` (static) above `/people/:id`, so the People tabs keep their pages.

`src/lib/roles.js`, change `ASSISTANT_PATHS` to:

```js
const ASSISTANT_PATHS = /^\/(?:(?:workbench|priority|tasks|pipeline|bayway\/pipeline|reference)(?:\/|$)|people\/[0-9a-f-]{36}$)/
```

Delete `src/components/PersonSheet.render.test.jsx` (`git rm`). Its cases now live in `RecordPage.render.test.jsx`.

- [ ] **Step 4: Run and see them pass**

Run: `npx vitest run src/lib/roles.test.js src/components/RecordHost.render.test.jsx src/components/Layout.nav.render.test.jsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/openPerson.js src/components/RecordHost.jsx src/components/RecordHost.render.test.jsx src/pages/PersonPage.jsx src/components/PersonSheet.jsx src/components/Layout.jsx src/App.jsx src/lib/roles.js src/lib/roles.test.js
git rm src/components/PersonSheet.render.test.jsx
git commit -m "feat(record): side panel host, /people/:id, PersonSheet shim"
```

---

### Task 16: Full check

- [ ] **Step 1:** `npx vitest run` → all PASS. Tests that rendered the old `PersonSheet` inline (SearchPalette, WorkLane, NewMenu) now get the shim. If one asserted the old popup's text ("Open contact card", tabs), update the assertion to the record page's (`[data-record-layout]`), not the behavior.
- [ ] **Step 2:** `npx vite build` → `✓ built`.
- [ ] **Step 3:** Demo check (`npx vite`):
  - A name on Pipeline opens the panel at the right, and the board still scrolls behind it.
  - Expand goes to `/people/<id>`.
  - Under 768px, a name goes straight to the full screen with the thumb bar.
- [ ] **Step 4:** After merge:
  1. Apply 0085 and 0086, deploy `crm-action` and `where-it-stands`.
  2. Run `where-it-stands` once from the SQL editor with `select private.invoke_edge('where-it-stands', 150000);`.
  3. Open a Bayway lead with an Arive file and an MPG lead.
  4. Change an MPG field and confirm it in Zoho on the "ZZ Test Sales OS" lead first.
