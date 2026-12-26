import { Component } from 'react'
import ErrorState from './ErrorState.jsx'
import { logs } from '../../utils/logs.js'

export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    logs.error('Application render failed')
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="mx-auto max-w-lg px-6 py-24">
          <ErrorState message="Please reload the page to try again." onRetry={() => {
            logs.info('Application reload requested')
            window.location.reload()
          }} />
        </main>
      )
    }
    return this.props.children
  }
}
