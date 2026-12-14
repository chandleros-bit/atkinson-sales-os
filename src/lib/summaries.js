// Asks where-it-stands to rewrite one person's summary right after a call is
// logged from the record page. Fire and forget: the page reloads the summary
// when the 'summary:refreshed' event arrives; a failure leaves last night's.
// The assistant login can't read summaries (owner-only) and the function
// refuses her, so pass the role and she is skipped here.
import { supabase, isDemoMode } from './supabase'

export function refreshSummary(contactId, role) {
  if (isDemoMode || !contactId || role === 'assistant') return Promise.resolve()
  return Promise.resolve(supabase.functions.invoke('where-it-stands', { body: { contact_id: contactId } }))
    .then((res) => {
      if (res?.error) return
      window.dispatchEvent(new CustomEvent('summary:refreshed', { detail: { contactId } }))
    })
    .catch(() => {})
}
