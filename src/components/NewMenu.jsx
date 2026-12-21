// The "+ New" button and what it opens: the New Task and New Lead dialogs, a
// person pick for Log call / Note / Follow-up, and the new lead's card.
// Lives in the desktop top bar and the phone menu.
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useBusiness } from '../context/BusinessContext'
import NewTaskDialog from './NewTaskDialog'
import NewLeadDialog from './NewLeadDialog'
import PersonSheet from './PersonSheet'
import { openLogVisit } from './LogVisitHost'
import { openLogActivity } from './LogActivityHost'
import { usePointsFlag } from '../lib/activityLogs'
import QuickAddMenu from './QuickAddMenu'
import { openSearch } from './SearchPalette'
import { useWritebackFlags, useSettingFlags } from '../lib/writeback'
import { useAuth } from '../context/AuthContext'

// onBeforePick: close the phone menu before the person pick opens.
export default function NewMenu({ onBeforePick }) {
  const { biz } = useBusiness()
  const { role } = useAuth() || {}
  const assistant = role === 'assistant'
  const [newTaskOpen, setNewTaskOpen] = useState(false)
  const [newLeadOpen, setNewLeadOpen] = useState(false)
  // The lead just created (or an existing match) opens in a person sheet.
  const [personId, setPersonId] = useState(null)
  // New lead needs both switches on for a book.
  const writeback = useWritebackFlags()
  const createLead = useSettingFlags('create_lead_enabled')
  const pointsOn = usePointsFlag()
  const leadBooks = assistant ? [] : ['bay', 'mpg'].filter((b) => writeback[b] === true && createLead[b] === true)

  return (
    <>
      <QuickAddMenu
        showLead={leadBooks.length > 0}
        hide={assistant ? ['call'] : []}
        showVisit={!assistant && biz !== 'bay'}
        showActivity={!assistant && pointsOn && biz !== 'mpg'}
        onPick={(kind) => {
          if (kind === 'task') return setNewTaskOpen(true)
          if (kind === 'lead') return setNewLeadOpen(true)
          // Log visit opens through LogVisitHost (in Layout), so the phone
          // menu can close first. Task and lead still render here: no
          // onBeforePick for them, or the drawer would unmount their dialog.
          if (kind === 'visit') {
            onBeforePick?.()
            return openLogVisit()
          }
          if (kind === 'activity') {
            onBeforePick?.()
            return openLogActivity()
          }
          onBeforePick?.()
          openSearch({ pick: kind })
        }}
      />
      {/* The dialogs render into <body>: the top bar this menu sits in is
          sticky and blurred, and a blurred ancestor turns position:fixed into
          "fixed to the bar", which pushed a centered dialog off the top. */}
      {createPortal(
        <>
      {newTaskOpen && <NewTaskDialog onClose={() => setNewTaskOpen(false)} />}
      {newLeadOpen && (
        <NewLeadDialog
          books={leadBooks}
          defaultBook={biz}
          onClose={() => setNewLeadOpen(false)}
          onOpen={(id) => {
            setNewLeadOpen(false)
            setPersonId(id)
          }}
          onCreated={(id) => {
            setNewLeadOpen(false)
            if (id) setPersonId(id)
          }}
        />
      )}
      {personId && <PersonSheet id={personId} onClose={() => setPersonId(null)} />}
        </>,
        document.body,
      )}
    </>
  )
}
