import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Win } from './components/ui'

interface State {
  error: Error | null
}

/** Shows the error and a reload button instead of a blank window if the shell UI crashes. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[hub] shell crashed', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="flex h-full items-center justify-center p-8">
        <Win title="hub ran into a problem" color="var(--red)" style={{ width: 'min(620px, 100%)' }}>
          <div className="flex flex-col items-start gap-4 p-5">
            <pre
              className="w-full overflow-auto p-3 text-xs whitespace-pre-wrap"
              style={{
                border: '2px solid var(--ink)',
                borderRadius: 10,
                background: 'var(--surface-alt)',
                fontFamily: 'var(--f-mono)',
                color: 'var(--red-text)'
              }}
            >
              {error.message}
            </pre>
            <p className="muted m-0 text-sm">
              In development, this usually means the main process or preload changed: stop <code>npm run dev</code> and
              start it again.
            </p>
            <button type="button" onClick={() => location.reload()} className="btn">
              Reload
            </button>
          </div>
        </Win>
      </div>
    )
  }
}
