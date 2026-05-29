import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { err: Error | null }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { err: null }

  static getDerivedStateFromError(err: Error): State {
    return { err }
  }

  componentDidCatch(err: Error, info: ErrorInfo) {
    console.error('[XoY]', err, info.componentStack)
  }

  render() {
    if (this.state.err) {
      return (
        <div
          style={{
            padding: 24,
            fontFamily: 'system-ui, sans-serif',
            maxWidth: 720,
            margin: '40px auto',
            background: '#fff1f2',
            border: '1px solid #fda4af',
            borderRadius: 12,
            color: '#881337',
          }}
        >
          <h1 style={{ marginTop: 0 }}>Render error</h1>
          <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {this.state.err.message}
            {'\n\n'}
            {this.state.err.stack}
          </pre>
          <p style={{ color: '#64748b', fontSize: 14 }}>
            Open DevTools (F12) → Console for the full log.
          </p>
        </div>
      )
    }
    return this.props.children
  }
}
