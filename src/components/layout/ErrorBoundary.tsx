import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  failed: boolean
}

/**
 * Catches a render error in the routes and shows a friendly page instead of a blank screen. The
 * link is a plain anchor so the page reloads; RouteErrorBoundary also resets it on navigation.
 */
export default class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { failed: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled render error', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main id="main" tabIndex={-1} className="page error-page">
        <h1>Something went wrong</h1>
        <p>This page couldn't be shown.</p>
        <p>
          <a className="button button--primary" href="/">
            Back to inventory
          </a>
        </p>
        <p>
          If it keeps happening, Reset demo (at the bottom of the page) clears your bids and purchases and restarts the
          auctions.
        </p>
      </main>
    )
  }
}
