// The task a call completes: the contact's oldest open task due today or
// earlier (v_tasks), or null. PostCallHost and Today both use it. A failed
// read is null: the call still logs, it just completes no task.
import { supabase } from './supabase'
import { endOfTodayIso } from './crmActions'

export async function loadCallTask(contactId) {
  if (!supabase || !contactId) return null
  try {
    const { data } = await supabase
      .from('v_tasks')
      .select('id, title, due_at')
      .eq('contact_id', contactId)
      .lte('due_at', endOfTodayIso())
      .order('due_at', { ascending: true })
      .limit(1)
    return data?.[0] || null
  } catch {
    return null
  }
}
