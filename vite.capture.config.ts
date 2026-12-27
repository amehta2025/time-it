import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { mergeConfig } from 'vite'
import base from './vite.config.ts'

const dir = join(homedir(), '.time-it', 'capture')
export default mergeConfig(base, {
  server: {
    strictPort: true,
    https: {
      cert: readFileSync(join(dir, 'cert.pem')),
      key: readFileSync(join(dir, 'key.pem')),
    },
  },
})
