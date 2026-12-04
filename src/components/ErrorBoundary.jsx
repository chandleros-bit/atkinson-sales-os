// Catches a crash while rendering, so one bad row from a sync shows a card
// with a way out instead of a blank white page.
//
//   scope="page"  inside Layout around the page: the sidebar and top bar stay
//                 usable, and the card clears itself when resetKey changes
//                 (the route), so navigating away recovers.
//   scope="app"   the last resort in main.jsx, outside the router: plain links.
import { Component } from 'react'
import { friendlyError } from '../lib/friendlyError'
import { reportError } from '../lib/reportError'

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null, key: props.resetKey }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  static getDerivedStateFromProps(props, state) {
    // A new route clears the card: the next page gets a fresh try.
    if (props.resetKey !== state.key) return { error: null, key: props.resetKey }
    return null
  }

  componentDidCatch(error, info) {
    reportError(error, { scope: this.props.scope || 'page', path: this.props.resetKey, componentStack: info?.componentStack })
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    const app = this.props.scope === 'app'
    const card = (
      <div role="alert" data-crash={app ? 'app' : 'page'} className="cc-card mx-auto mt-10 max-w-md p-6 text-center">
        <p className="text-lead font-semibold">{app ? "Couldn't load Sales OS." : "Couldn't show this page."}</p>
        <p className="mt-2 text-body text-muted">
          {app ? 'Reload to try again. If it keeps happening, sign out and back in.' : 'The rest of the app still works. Reload, or pick another page.'}
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary min-h-[40px] rounded-lg px-4 text-body font-semibold"
          >
            Reload
          </button>
          <a href="/" className="flex min-h-[40px] items-center rounded-lg border border-line2 px-4 text-body font-semibold text-ink2">
            Go to Overview
          </a>
        </div>
        <details className="mt-4 text-left text-caption text-dim">
          <summary className="cursor-pointer">Details</summary>
          <p className="mt-1 break-words">{friendlyError(error)}</p>
        </details>
      </div>
    )
    return app ? <div className="flex min-h-screen items-start justify-center px-4">{card}</div> : card
  }
}
