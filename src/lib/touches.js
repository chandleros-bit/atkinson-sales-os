// The touch columns quiet is measured from (last_outbound_at, last_inbound_at,
// crm_last_activity_at) for every contact, from v_contact_touches (migration
// 0085). v_lead_signals has the same columns but drops snoozed, nurture and
// partner leads, so board rows merge these instead (withSignals in quiet.js).
// Reads return { data, error } like a bare query.
import { supabase, isDemoMode } from './supabase'
import { fetchAllSettled } from './fetchAll'

export const TOUCH_COLUMNS = 'id, business_id, last_outbound_at, last_inbound_at, crm_last_activity_at'

// Every contact's row, paged past PostgREST's 1,000-row cap. biz 'bay' or
// 'mpg' reads only that book; anything else reads both.
export function fetchTouches(biz) {
  if (isDemoMode) return Promise.resolve({ data: [], error: null })
  const book = biz === 'bay' || biz === 'mpg' ? biz : null
  // .order stays in the .from chain for src/lib/rowCap.audit.test.js; the
  // filter after it is the same request.
  return fetchAllSettled(() => {
    const q = supabase.from('v_contact_touches').select(TOUCH_COLUMNS).order('id')
    return book ? q.eq('business_id', book) : q
  })
}

// One contact's row (null when the contact isn't there).
export function fetchContactTouch(id) {
  if (isDemoMode) return Promise.resolve({ data: null, error: null })
  return supabase.from('v_contact_touches').select(TOUCH_COLUMNS).eq('id', id).maybeSingle()
}
