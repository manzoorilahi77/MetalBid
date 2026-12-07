/* FB-008 / FB-058 — the public catalogue page must survive the payload the API
   really sends (no `documents`, possibly no `inspectionContact`, possibly a lot
   with no `preBidEmd`), and a throwing page must show a fallback, not a white screen.

   There is no jsdom here, so the page is rendered to a string with react-dom/server
   inside a MemoryRouter — enough to prove it no longer throws and prints the right
   content. The real error-boundary behaviour (catch a render error, recover on
   navigation) is covered in the browser run recorded in the progress notes. */
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeAll, describe, expect, it } from 'vitest'
import { useStore } from '../../src/store/store'
import { CatalogueDetail } from '../../src/guest1/pages/CatalogueDetail.jsx'
import { ErrorBoundary } from '../../src/components/ErrorBoundary'

function renderCatalogue(id: string): string {
  return renderToString(
    createElement(
      MemoryRouter,
      { initialEntries: [`/catalogue/${id}`] },
      createElement(Routes, null, createElement(Route, { path: '/catalogue/:id', element: createElement(CatalogueDetail) })),
    ),
  )
}

/* react-dom/server reads zustand's *initial* snapshot (useSyncExternalStore's
   server snapshot), so setState would be invisible to the render. The seeded
   objects are therefore reshaped in place — they are throwaway test data. */
describe('guest CatalogueDetail with the public API payload shape', () => {
  let catId = ''
  beforeAll(() => {
    const initial = useStore.getInitialState()
    const base = initial.catalogues.find((c) => c.status !== 'draft')!
    catId = base.id
    // What /api/home actually returns: no documents, no inspection contact.
    delete (base as Partial<typeof base>).documents
    ;(base as { inspectionContact: unknown }).inspectionContact = null
  })

  it('renders when the catalogue has no documents array', () => {
    const html = renderCatalogue(catId)
    expect(html).toContain('Documents')
    expect(html).not.toContain('Catalogue not found')
  })

  it('renders when a lot has no preBidEmd and the catalogue has no inspection contact', () => {
    const lot = useStore.getInitialState().lots.find((l) => l.catalogueId === catId)!
    delete (lot as Partial<typeof lot>).preBidEmd
    expect(() => renderCatalogue(catId)).not.toThrow()
    expect(renderCatalogue(catId)).not.toContain('NaN')
  })

  it('shows a loading state, not "not found", until the server has answered', () => {
    useStore.getInitialState().serverStatus = 'checking'
    const html = renderCatalogue('cat-nope')
    expect(html).toContain('Loading catalogue')
    expect(html).not.toContain('Catalogue not found')
  })

  it('says the server is unreachable when it is offline', () => {
    useStore.getInitialState().serverStatus = 'offline'
    expect(renderCatalogue('cat-nope')).toContain("Can&#x27;t reach the server")
  })

  it('shows a clear not-found message for an unknown id once data has loaded', () => {
    useStore.getInitialState().serverStatus = 'connected'
    const html = renderCatalogue('cat-nope')
    expect(html).toContain('Catalogue not found')
    expect(html).toContain('<h1')
  })
})

describe('ErrorBoundary', () => {
  it('turns a caught error into a friendly fallback with a way out', () => {
    const boundary = new ErrorBoundary({ children: 'child', homeHref: '#/home' })
    boundary.state = ErrorBoundary.getDerivedStateFromError(new Error('boom'))
    const html = renderToString(boundary.render() as never)
    expect(html).toContain('This page ran into a problem')
    expect(html).toContain('href="#/home"')
    expect(html).toContain('role="alert"')
    expect(html).not.toContain('boom')
  })

  it('renders children untouched while nothing has failed', () => {
    const boundary = new ErrorBoundary({ children: 'child content' })
    expect(boundary.render()).toBe('child content')
  })

  it('clears the error when the reset key changes', () => {
    const boundary = new ErrorBoundary({ children: 'x', resetKey: '/a' })
    boundary.state = ErrorBoundary.getDerivedStateFromError(new Error('boom'))
    let next: unknown = boundary.state
    boundary.setState = ((s: unknown) => { next = s }) as never
    /* React types props as read-only; the test stands in for React passing new props. */
    Object.assign(boundary, { props: { children: 'x', resetKey: '/b' } })
    boundary.componentDidUpdate({ children: 'x', resetKey: '/a' })
    expect(next).toEqual({ error: null })
  })
})
