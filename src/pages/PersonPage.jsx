// /people/:id: the record page as a full page (two columns), or full screen
// with the thumb bar on a phone. Back returns to where the person was opened
// from; a link opened directly (no page before it in the app) goes to People,
// or home for a login that can't open People.
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import RecordPage from '../components/record/RecordPage'
import { useAuth } from '../context/AuthContext'
import { canVisit, homeFor } from '../lib/roles'

const query = '(max-width: 767px)'
const phoneNow = () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches

export default function PersonPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { role } = useAuth() || {}
  const [phone, setPhone] = useState(phoneNow)
  useEffect(() => {
    const m = window.matchMedia?.(query)
    if (!m) return undefined
    const on = () => setPhone(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  // React Router keys the first page of a visit 'default': nothing to go back to.
  const back = () => {
    if (location.key !== 'default') navigate(-1)
    else navigate(canVisit(role, '/people') ? '/people' : homeFor(role), { replace: true })
  }
  return <RecordPage key={id} id={id} layout={phone ? 'phone' : 'full'} onClose={back} />
}
