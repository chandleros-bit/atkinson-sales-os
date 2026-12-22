// Ticks people off a call block when a call to them is logged anywhere in the
// app. Mounted once in Layout, so it works with Today closed.
import { useEffect } from 'react'
import { onCallLogged } from '../lib/callLogged'
import { markCalled } from '../lib/callBlocksData'
import { showToast } from './Toaster'

export default function CallBlockHost() {
  useEffect(
    () =>
      onCallLogged(({ contactId, outcome }) => {
        markCalled(contactId, outcome).catch((e) => showToast({ tone: 'error', text: `The call was logged, but the call block didn't update: ${e.message}` }))
      }),
    [],
  )
  return null
}
