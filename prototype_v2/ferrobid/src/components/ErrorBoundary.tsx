/* ---------------------------------------------------------------------------
   Error boundaries (FB-008).

   Before this existed, one render error anywhere unmounted the whole React
   tree: a white screen, and — because the root was gone — every later
   navigation in the same tab stayed blank until a full reload. Now a failing
   page shows a short, friendly message while the header, footer and every other
   page keep working.

   Two pieces:
     • ErrorBoundary — the class component. `resetKey` clears the error when it
       changes, so moving to another page recovers without a reload.
     • RouteBoundary / BoundedOutlet — the router-aware wrappers. They key the
       boundary on the current location, so every route gets a fresh start.

   The fallback uses inline styles on purpose: it is shared by the manager app
   (Tailwind) and the public site (its own stylesheet), and the last thing a
   broken page needs is to depend on either one's CSS having loaded.
--------------------------------------------------------------------------- */
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

interface BoundaryProps {
  children: ReactNode
  /** When this value changes, a caught error is cleared and the children render again. */
  resetKey?: string
  /** Where the "Go to the home page" link points. Defaults to the manager app's root. */
  homeHref?: string
  /** Shown in the console so a report says which boundary caught the error. */
  scope?: string
  /** `page` fills a content area; `app` is the last-resort full-screen fallback. */
  variant?: 'page' | 'app'
}

interface BoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null }

  static getDerivedStateFromError(error: unknown): BoundaryState {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[ErrorBoundary:${this.props.scope ?? 'page'}]`, error, info.componentStack)
  }

  componentDidUpdate(prev: BoundaryProps) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) {
      this.setState({ error: null })
    }
  }

  /* A boundary with no resetKey (the two roots sit above the router) clears
     itself when the address changes, so moving to another page recovers. */
  private onHashChange = () => { if (this.state.error) this.setState({ error: null }) }
  componentDidMount() {
    if (this.props.resetKey === undefined) window.addEventListener('hashchange', this.onHashChange)
  }
  componentWillUnmount() {
    window.removeEventListener('hashchange', this.onHashChange)
  }

  private retry = () => this.setState({ error: null })

  render() {
    if (!this.state.error) return this.props.children
    return (
      <ErrorFallback
        variant={this.props.variant ?? 'page'}
        homeHref={this.props.homeHref ?? '#/browse'}
        onRetry={this.retry}
      />
    )
  }
}

const wrapStyle = (variant: 'page' | 'app') => ({
  display: 'flex',
  flexDirection: 'column' as const,
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center' as const,
  gap: 12,
  padding: '64px 24px',
  minHeight: variant === 'app' ? '100vh' : '50vh',
  color: 'inherit',
  fontFamily: 'inherit',
})

const buttonStyle = {
  padding: '8px 16px',
  borderRadius: 8,
  border: '1px solid currentColor',
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  fontWeight: 600,
  cursor: 'pointer',
  textDecoration: 'none',
}

function ErrorFallback({
  variant, homeHref, onRetry,
}: { variant: 'page' | 'app'; homeHref: string; onRetry: () => void }) {
  return (
    <div role="alert" style={wrapStyle(variant)} data-testid="error-fallback">
      <h2 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>This page ran into a problem</h2>
      <p style={{ maxWidth: 460, margin: 0, opacity: 0.75 }}>
        Something went wrong while showing this screen. The rest of the site is still working. You can try
        again, go back to the home page, or reload.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button type="button" onClick={onRetry} style={buttonStyle}>Try again</button>
        <a href={homeHref} style={buttonStyle}>Go to the home page</a>
        <button type="button" onClick={() => window.location.reload()} style={buttonStyle}>Reload</button>
      </div>
    </div>
  )
}

/** Boundary that recovers whenever the location changes. Must sit inside a router. */
export function RouteBoundary({
  children, homeHref, scope, variant,
}: Omit<BoundaryProps, 'resetKey'>) {
  const { pathname, search } = useLocation()
  return (
    <ErrorBoundary resetKey={pathname + search} homeHref={homeHref} scope={scope} variant={variant}>
      {children}
    </ErrorBoundary>
  )
}

/** Drop-in replacement for `<Outlet />`: the matched child route is rendered
 *  inside its own boundary, so a throwing page cannot take its layout down. */
export function BoundedOutlet() {
  return (
    <RouteBoundary scope="route">
      <Outlet />
    </RouteBoundary>
  )
}
