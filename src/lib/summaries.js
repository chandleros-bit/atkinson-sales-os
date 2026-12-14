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
