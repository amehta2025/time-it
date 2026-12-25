// Runs the browser tests inside the same Playwright Linux image CI uses, so reference images match exactly.
// Any arguments are passed on to `playwright test`, for example `--update-snapshots`.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const { version } = JSON.parse(readFileSync(new URL('../node_modules/@playwright/test/package.json', import.meta.url), 'utf8'))
const image = `mcr.microsoft.com/playwright:v${version}-noble`
const args = process.argv.slice(2).map((a) => `'${a.replaceAll("'", "'\\''")}'`).join(' ')

const { status } = spawnSync(
  'docker',
  [
    'run', '--rm', '--ipc=host',
    '-v', `${process.cwd()}:/work`,
    // Linux packages live in their own volume, so the container never uses this machine's node_modules.
    '-v', 'time-it-browser-node-modules:/work/node_modules',
    '-w', '/work',
    '-e', 'CI=1',
    image,
    'bash', '-c', `npm ci --no-audit --no-fund && npx playwright test ${args}`,
  ],
  { stdio: 'inherit' },
)
process.exit(status ?? 1)
