// Runs the browser tests inside the same Playwright Linux image CI uses, so reference images match exactly.
// Any arguments are passed on to `playwright test`, for example `--update-snapshots`.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const { version } = JSON.parse(readFileSync(new URL('../node_modules/@playwright/test/package.json', import.meta.url), 'utf8'))
const image = `mcr.microsoft.com/playwright:v${version}-noble`
const args = process.argv.slice(2).map((a) => `'${a.replaceAll("'", "'\\''")}'`).join(' ')
const here = process.cwd()

// The project is mounted read-only. Only what a run writes is mounted writable: the build, the reference
// images (for --update-snapshots) and browser-output/, which holds failure screenshots, traces and the report.
// Playwright deletes its output folder before a run, so that lives inside the mount rather than being one.
const writable = ['dist', 'e2e/screenshots', 'browser-output']
for (const dir of writable) mkdirSync(join(here, dir), { recursive: true })

const { status } = spawnSync(
  'docker',
  [
    'run', '--rm', '--ipc=host',
    '-v', `${here}:/work:ro`,
    ...writable.flatMap((dir) => ['-v', `${join(here, dir)}:/work/${dir}`]),
    // A fresh anonymous volume for Linux packages on every run, removed with the container.
    '-v', '/work/node_modules',
    '-w', '/work',
    '-e', 'CI=1',
    '-e', 'PLAYWRIGHT_HTML_OUTPUT_DIR=browser-output/report',
    image,
    'bash', '-c', `npm ci --no-audit --no-fund && npx playwright test --output=browser-output/test-results ${args}`,
  ],
  { stdio: 'inherit' },
)
process.exit(status ?? 1)
