// Opens the Log visit dialog from anywhere (+ New on desktop and in the phone
// menu). The host lives in Layout, not in the menu, so the phone menu can close
// the moment Log visit opens without taking the dialog down with it.
import { useEffect, useState } from 'react'
import LogVisitDialog from './LogVisitDialog'

const listeners = new Set()

export function openLogVisit() {
  listeners.forEach((fn) => fn(true))
}

export default function LogVisitHost() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    listeners.add(setOpen)
    return () => listeners.delete(setOpen)
  }, [])
  return open ? <LogVisitDialog onClose={() => setOpen(false)} /> : null
}
