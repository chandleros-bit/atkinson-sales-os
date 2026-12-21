// Opens Log activity from anywhere (+ New on desktop and in the phone menu).
// Lives in Layout, like LogVisitHost, so the phone menu can close first.
import { useEffect, useState } from 'react'
import LogActivityDialog from './LogActivityDialog'

const listeners = new Set()

export function openLogActivity() {
  listeners.forEach((fn) => fn(true))
}

export default function LogActivityHost() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    listeners.add(setOpen)
    return () => listeners.delete(setOpen)
  }, [])
  return open ? <LogActivityDialog onClose={() => setOpen(false)} /> : null
}
