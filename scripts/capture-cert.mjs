import { execFileSync } from 'node:child_process'
import { X509Certificate } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { homedir, networkInterfaces } from 'node:os'
import { join } from 'node:path'

// Keep the private key outside the tree served by Vite.
const dir = join(homedir(), '.time-it', 'capture')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const cert = join(dir, 'cert.pem')
const key = join(dir, 'key.pem')
const gitOpenSSL = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Git', 'usr', 'bin', 'openssl.exe')
const openssl = process.platform === 'win32' && existsSync(gitOpenSSL) ? gitOpenSSL : 'openssl'

const addresses = Object.values(networkInterfaces()).flat()
  .filter(info => info && info.family === 'IPv4' && !info.internal)
  .map(info => info.address)
const names = ['DNS:localhost', 'IP:127.0.0.1', 'IP:::1', ...addresses.map(ip => 'IP:' + ip)]
try {
  execFileSync(openssl, [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '7', '-sha256',
    '-subj', '/CN=Time-It local capture',
    '-addext', 'subjectAltName=' + names.join(','),
    '-addext', 'basicConstraints=critical,CA:FALSE',
    '-addext', 'extendedKeyUsage=serverAuth',
    '-keyout', key, '-out', cert,
  ], { windowsHide: true, stdio: 'pipe' })
} catch (error) {
  if (error.code === 'ENOENT') throw new Error('Install Git for Windows or put openssl on PATH.')
  throw error
}

const leaf = new X509Certificate(readFileSync(cert))
console.log('Capture certificate valid until', leaf.validTo)
console.log('SHA-256 fingerprint', leaf.fingerprint256)
console.log('Run npx vite --config vite.capture.config.ts --host on a trusted private network.')
