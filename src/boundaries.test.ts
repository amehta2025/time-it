import { describe, expect, it } from 'vitest'

// The folder rules in AGENTS.md, for the folders whose rules are easiest to break by accident: what scene/, ui/ and
// ui/kit/ may import from the rest of src/. Packages from npm are not checked here.

const sources = import.meta.glob(['./scene/**/*.{ts,tsx}', './ui/**/*.{ts,tsx}', '!./**/*.test.ts'], {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>

/** The top-level parts of src/ a file imports, such as "engine" or "store", read from its import lines. */
function reaches(file: string, text: string): string[] {
  const parts = new Set<string>()
  // `import x from './a'`, `export { x } from './a'`, and side-effect-only `import './a'`.
  const lines = [...text.matchAll(/^\s*(?:import|export)\b[^'"]*from\s+['"]([^'"]+)['"]/gm), ...text.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)]
  for (const [, spec] of lines) {
    if (!spec.startsWith('.')) continue
    const path = new URL(spec, `file:///src/${file.slice(2)}`).pathname.replace(/^\/src\//, '')
    const [top, next] = path.split('/')
    parts.add(top === 'ui' && next === 'kit' ? 'ui/kit' : top.replace(/\.tsx?$/, ''))
  }
  return [...parts]
}

const rules: [string, string[]][] = [
  ['./scene/', ['scene', 'engine', 'store']],
  ['./ui/kit/', ['ui/kit']],
  ['./ui/', ['ui', 'ui/kit', 'engine', 'store', 'plays', 'library']],
]

describe('folder rules (AGENTS.md)', () => {
  it('finds the files it checks', () => {
    expect(Object.keys(sources).some((f) => f.startsWith('./scene/'))).toBe(true)
    expect(Object.keys(sources).some((f) => f.startsWith('./ui/kit/'))).toBe(true)
  })
  for (const [file, text] of Object.entries(sources)) {
    const allowed = rules.find(([folder]) => file.startsWith(folder))![1]
    it(`${file.slice(2)} imports only what its folder may`, () => {
      expect(reaches(file, text).filter((part) => !allowed.includes(part))).toEqual([])
    })
  }
})
