/* FB-056 — double-encoded UTF-8 ("Â·" for "·", "â€”" for "—") crept into a source
   file once. This keeps it from coming back: no file under src/ may contain the
   tell-tale sequences, and none of the .ts/.tsx files may start with a BOM. */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..', '..', 'src')
const TEXT_EXT = /\.(ts|tsx|js|jsx|css|html|json|md)$/
const MOJIBAKE = /Ã|Â|â€/

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) yield* walk(full)
    else if (TEXT_EXT.test(name)) yield full
  }
}

describe('source text encoding', () => {
  it('has no double-encoded UTF-8 sequences under src/', () => {
    const offenders = [...walk(SRC)].filter((f) => MOJIBAKE.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })

  it('has no byte-order mark at the start of any .ts or .tsx file', () => {
    const offenders = [...walk(SRC)]
      .filter((f) => /\.tsx?$/.test(f))
      .filter((f) => readFileSync(f, 'utf8').charCodeAt(0) === 0xfeff)
    expect(offenders).toEqual([])
  })
})
