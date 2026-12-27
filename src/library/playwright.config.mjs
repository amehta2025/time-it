// Run with npm run test:browser -- -c src/library/playwright.config.mjs
import base from '../../playwright.config.ts'
import { fileURLToPath } from 'node:url'

export default {
  ...base,
  testDir: '.',
  webServer: { ...base.webServer, cwd: fileURLToPath(new URL('../../', import.meta.url)) },
}
