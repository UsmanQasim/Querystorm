import { Component, type ReactNode } from 'react'

/**
 * Keeps one broken page from blanking the whole app. The nav stays usable,
 * and moving to another page (resetKey changes) tries again.
 */
export class ErrorBoundary extends Component<{ resetKey: string; children: ReactNode }, { error: Error | null; key: string }> {
  state = { error: null as Error | null, key: this.props.resetKey }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  static getDerivedStateFromProps(props: { resetKey: string }, state: { error: Error | null; key: string }) {
    return props.resetKey !== state.key ? { error: null, key: props.resetKey } : null
  }

  componentDidCatch(error: Error) {
    console.error('Page crashed:', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="pane-loading" role="alert">
        <div>
          <p><b>Something went wrong on this page.</b></p>
          <p className="small muted">Your saved design is safe. Pick another page above, or reload.</p>
          <button className="btn" onClick={() => location.reload()}>Reload</button>
        </div>
      </div>
    )
  }
}
