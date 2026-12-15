// FollowUpBoss API client + field mapping.
//
// VERIFY BEFORE FIRST REAL RUN: this file is written from FUB's documented
// API shape (api.followupboss.com/v1, HTTP Basic auth with the API key as
// username and a blank password). Field names below - especially custom
// fields for loan amount, referral partner, and deal stage keys - should be
// checked against a live response from your FUB account and adjusted here.
// The sync function logs raw payload shape to sync_log.message on error to
// make that first-pass adjustment fast.

import { withRetry429 } from './retry.ts'

const FUB_BASE = 'https://api.followupboss.com/v1'

function authHeader() {
  const key = Deno.env.get('FUB_API_KEY')
  if (!key) throw new Error('FUB_API_KEY not set as a function secret')
  return 'Basic ' + btoa(`${key}:`)
}

function fubHeaders() {
  return {
    Authorization: authHeader(),
    'X-System': 'AtkinsonSalesOS',
    'X-System-Key': Deno.env.get('FUB_SYSTEM_KEY') || '',
  }
}

export async function fubGet(path, params = {}) {
  const url = new URL(FUB_BASE + path)
  Object.entries(params).forEach(([k, v]) => v != null && url.searchParams.set(k, String(v)))
  const res = await fetch(url, { headers: fubHeaders() })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`FUB GET ${path} -> ${res.status}: ${body.slice(0, 300)}`)
  }
  return res.json()
}

// Write to FUB (crm-action only). Same auth + X-System headers as fubGet, one
// retry on 429, and the same error shape so failures read alike in crm_actions.
export async function fubSend(method, path, body, { sleep } = {}) {
  const res = await withRetry429(
    () =>
      fetch(FUB_BASE + path, {
        method,
        headers: { ...fubHeaders(), 'Content-Type': 'application/json' },
        body: body == null ? undefined : JSON.stringify(body),
      }),
    { sleep },
  )
  const text = await res.text()
  if (!res.ok) throw new Error(`FUB ${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`)
  return text ? JSON.parse(text) : {}
}

// Paginate through a FUB list endpoint. FUB uses offset/limit with a
// top-level "_metadata" block reporting total / next; adjust if your
// account's response shape differs.
async function fubList(path, params, take = (json) => json) {
  const limit = 100
  let offset = 0
  const items = []
  while (true) {
    const json = await fubGet(path, { ...params, limit, offset })
    const page = take(json)
    if (!page || page.length === 0) break
    items.push(...page)
    if (page.length < limit) break
    offset += limit
  }
  return items
}

export async function fetchPipelinesAndStages() {
  // GET /pipelines -> [{ id, name, stages: [{ id, name, order }] }]
  const json = await fubGet('/pipelines')
  return json.pipelines || json._embedded?.pipelines || []
}

// FUB leaves custom fields off /people unless asked, so contacts.raw carries
// them. Duet doesn't use custom fields (it writes CA tags and notes instead).
export const PEOPLE_FIELDS = 'allFields'

export async function fetchPeople(sinceIso) {
  return fubList(
    '/people',
    sinceIso ? { sort: 'updated', updatedAfter: sinceIso, fields: PEOPLE_FIELDS } : { sort: 'updated', fields: PEOPLE_FIELDS },
    (json) => json.people || json._embedded?.people || [],
  )
}

// FUB does not bump a person's `updated` when tags change, so an incremental
// (updatedAfter) people pass never sees tag edits made in FUB, and the Bayway
// board is driven by tags (see bay-stages.ts). The first scheduled run each
// hour (and any run called with ?full=1) re-reads every person instead. The
// sync runs every 2 minutes (migration 0038), so "first" is the :00 run.
export function shouldFullPeopleRefresh(now, url) {
  if (url && new URL(url).searchParams.get('full') === '1') return true
  return new Date(now).getUTCMinutes() < 2
}

export async function fetchDeals(sinceIso) {
  return fubList(
    '/deals',
    sinceIso ? { sort: 'updated', updatedAfter: sinceIso } : { sort: 'updated' },
    (json) => json.deals || json._embedded?.deals || [],
  )
}

export async function fetchDealById(id) {
  return fubGet(`/deals/${id}`)
}

// Pass { fields: PEOPLE_FIELDS } when the person is stored into contacts (raw
// must carry custom fields); owner/assignee checks need no custom fields.
export async function fetchPersonById(id, { fields } = {}) {
  return fubGet(`/people/${id}`, fields ? { fields } : {})
}

// --- Mapping helpers: FUB shape -> our normalized tables -------------------

export function mapStage(fubStage, sortOrder) {
  const name = (fubStage.name || '').toLowerCase()
  return {
    business_id: 'bay',
    name: fubStage.name,
    sort_order: sortOrder,
    is_won: name.includes('funded') || name.includes('closed won') || name.includes('won'),
    is_lost: name.includes('lost') || name.includes('dead') || name.includes('nurture') === false && name.includes('lost'),
    external_id: String(fubStage.id),
  }
}

export function mapContact(person) {
  const primaryEmail = person.emails?.find((e) => e.isPrimary)?.value || person.emails?.[0]?.value
  const primaryPhone = person.phones?.find((p) => p.isPrimary)?.value || person.phones?.[0]?.value
  return {
    business_id: 'bay',
    source_crm: 'fub',
    external_id: String(person.id),
    name: [person.firstName, person.lastName].filter(Boolean).join(' ') || person.name,
    company: person.company || null,
    email: primaryEmail || null,
    phone: primaryPhone || null,
    owner: person.assignedTo || person.assignedUserName || null,
    person_stage: person.stage || null,
    last_touch_at: person.lastActivity || person.updated || null,
    raw: person,
    updated_at: new Date().toISOString(),
  }
}

// contactIdByExternal: Map of fub person id (string) -> our contacts.id (uuid)
// stageIdByExternal:   Map of fub stage id (string)  -> our stages.id (uuid)
export function mapDeal(deal, contactIdByExternal, stageIdByExternal) {
  return {
    business_id: 'bay',
    source_crm: 'fub',
    external_id: String(deal.id),
    contact_id: contactIdByExternal.get(String(deal.personId)) || null,
    stage_id: stageIdByExternal.get(String(deal.stageId)) || null,
    name: deal.name || null,
    // TODO verify: confirm "price" is the loan amount field on your account;
    // some FUB setups store this in a custom field instead.
    value: deal.price ?? deal.dealValue ?? null,
    secondary_value: null, // TODO: map commission if tracked as a custom field
    expected_close: deal.closeDate || null,
    segment_tag: null,
    // TODO: map referral partner if stored as a custom field or tag
    referral_partner: null,
    next_action_at: deal.nextTaskDue || null,
    stage_entered_at: deal.stageUpdated || null,
    status: deal.isClosed ? (deal.isWon ? 'won' : 'lost') : 'open',
    raw: deal,
    updated_at: new Date().toISOString(),
  }
}
