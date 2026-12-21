// Opens the "Schedule call or meeting" sheet from anywhere. Release 1 #9: a
// call logged as Meeting set opens it on Meeting, so the meeting goes on the
// calendar (contact_events) right after the call. Lives in Layout.
import { useEffect, useState } from 'react'
import { Sheet, quickActionTone } from './QuickActions'
import { ScheduleEventForm } from './ScheduleEvent'

const listeners = new Set()

// person: { businessId, contactId, contactName }; kind: 'call' | 'meeting'
export function openSchedule(person, kind = 'meeting') {
  listeners.forEach((fn) => fn({ ...person, kind }))
}

export default function ScheduleHost() {
  const [open, setOpen] = useState(null)
  useEffect(() => {
    listeners.add(setOpen)
    return () => listeners.delete(setOpen)
  }, [])
  if (!open?.contactId || !['bay', 'mpg'].includes(open.businessId)) return null
  const t = quickActionTone(open.businessId)
  const close = () => setOpen(null)
  return (
    <Sheet title="Schedule the meeting" subtitle={open.contactName} t={t} onClose={close}>
      <ScheduleEventForm businessId={open.businessId} contactId={open.contactId} contactName={open.contactName} t={t} defaultKind={open.kind} onSaved={close} />
    </Sheet>
  )
}
