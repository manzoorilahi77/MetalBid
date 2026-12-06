/* FB-067 / FB-060 — shared controls must carry accessible names and states, and
   the copy helper must report the truth about whether it copied. */
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { Segmented, Toggle, ToggleNameContext } from '../../src/components/ui'
import { QueueStrip } from '../../src/pages/shared/finance'
import { copyText } from '../../src/lib/clipboard'

const noop = () => {}

describe('Toggle', () => {
  it('uses an explicit ariaLabel when it has no visible label', () => {
    const html = renderToString(createElement(Toggle, { checked: true, onChange: noop, ariaLabel: 'Outbid alerts' }))
    expect(html).toContain('aria-label="Outbid alerts"')
    expect(html).toContain('role="switch"')
    expect(html).toContain('aria-checked="true"')
  })

  it('inherits the name of the settings row that holds it', () => {
    const html = renderToString(createElement(
      ToggleNameContext.Provider, { value: 'Two-factor sign-in' },
      createElement(Toggle, { checked: false, onChange: noop }),
    ))
    expect(html).toContain('aria-label="Two-factor sign-in"')
  })

  it('does not override a visible label', () => {
    const html = renderToString(createElement(Toggle, { checked: false, onChange: noop, label: 'On', ariaLabel: 'ignored' }))
    expect(html).not.toContain('aria-label')
    expect(html).toContain('>On<')
  })
})

describe('Segmented and QueueStrip', () => {
  it('mark the selected option with aria-pressed', () => {
    const html = renderToString(createElement(Segmented, {
      options: [{ key: 'a', label: 'Week' }, { key: 'b', label: 'Month' }], value: 'b', onChange: noop,
    }))
    expect(html).toMatch(/aria-pressed="false"[^>]*>Week/)
    expect(html).toMatch(/aria-pressed="true"[^>]*>Month/)
  })

  it('exposes which queue is open', () => {
    const html = renderToString(createElement(MemoryRouter, null, createElement(QueueStrip, {
      steps: [
        { label: 'Unmatched', count: 5, onClick: noop, active: true },
        { label: 'Matched', count: 2, onClick: noop, active: false },
      ],
    })))
    expect(html).toContain('aria-pressed="true"')
    expect(html).toContain('aria-pressed="false"')
  })
})

describe('copyText', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else delete (globalThis as { navigator?: unknown }).navigator
  })
  const withClipboard = (writeText: (t: string) => Promise<void>) =>
    Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText } }, configurable: true })

  it('reports success when the clipboard accepts the text', async () => {
    let written = ''
    withClipboard(async (t) => { written = t })
    expect(await copyText('BSHWN')).toBe(true)
    expect(written).toBe('BSHWN')
  })

  it('reports failure when the clipboard is refused and no fallback exists', async () => {
    withClipboard(async () => { throw new Error('denied') })
    expect(await copyText('BSHWN')).toBe(false)
  })
})
