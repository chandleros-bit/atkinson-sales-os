// /people (the nav link) and the old /contacts land on the tab for the book
// picked last on this device: Borrowers for Bayway, Merchants for MPG.
import { Navigate } from 'react-router-dom'
import { useBusiness } from '../context/BusinessContext'

export default function PeopleHome() {
  const book = useBusiness()?.book || 'bay'
  return <Navigate replace to={book === 'mpg' ? '/people/merchants' : '/people/borrowers'} />
}
