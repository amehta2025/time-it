import { parsePlay, type Play } from '../engine'

export const MAX_PLAY_BYTES = 256 * 1024
export const LINK_LIMIT = 8000
export type Transfer<T> = { ok: true; value: T } | { ok: false; problems: string[] }

const fail = (message: string) => ({ ok: false as const, problems: [message] })
const tooLarge = 'This play is larger than the 256 KB limit.'
const useFile = 'This play is too large for a link, so share it as a file instead.'
const brokenLink = 'This play link is incomplete or damaged.'
const unsupported = 'This browser cannot open compressed links, so ask for a play file instead.'

/** Read no more than one chunk beyond the limit, before decoding text or parsing JSON. */
async function readPlay(stream: ReadableStream<Uint8Array>, invalid: string): Promise<Transfer<Play>> {
  const reader = stream.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let length = 0
  let text = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > MAX_PLAY_BYTES) {
        await reader.cancel().catch(() => {})
        return fail(tooLarge)
      }
      text += decoder.decode(value, { stream: true })
    }
    const result = parsePlay(JSON.parse(text + decoder.decode()))
    return result.ok ? { ok: true, value: result.play }
      : { ok: false, problems: result.problems.map(p => p.message) }
  } catch {
    await reader.cancel().catch(() => {})
    return fail(invalid)
  } finally {
    reader.releaseLock()
  }
}

/** The editor supplies a validated current-version play. Keep the file importable. */
export function exportFile(play: Play): Transfer<File> {
  const file = new File([JSON.stringify(play)], play.id + '.json', { type: 'application/json' })
  return file.size > MAX_PLAY_BYTES ? fail(tooLarge) : { ok: true, value: file }
}

export async function importFile(file: File): Promise<Transfer<Play>> {
  if (!/\.json$/i.test(file.name)) return fail('Choose a .json play file.')
  if (file.size > MAX_PLAY_BYTES) return fail(tooLarge)
  const invalid = 'This file could not be read as a JSON play.'
  try {
    return await readPlay(file.stream(), invalid)
  } catch {
    return fail(invalid)
  }
}

function base64url(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

/** Count the full serialized URL, including the origin and any deployment path. */
export async function encodeLink(play: Play, base: string): Promise<Transfer<string>> {
  const json = JSON.stringify(play, (key, value) => key === 'stroke' ? undefined : value)
  const blob = new Blob([json])
  if (blob.size > MAX_PLAY_BYTES) return fail(useFile)
  try {
    const url = new URL(base)
    const stream = blob.stream().pipeThrough(new CompressionStream('deflate-raw'))
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    if (bytes.length >= LINK_LIMIT) return fail(useFile)
    url.hash = 'play=' + base64url(bytes)
    return url.href.length >= LINK_LIMIT ? fail(useFile) : { ok: true, value: url.href }
  } catch {
    return fail('Could not create a play link, so share the play as a file instead.')
  }
}

export async function decodeLink(href: string): Promise<Transfer<Play>> {
  if (href.length >= LINK_LIMIT) return fail('This link is too long, so ask for a play file instead.')
  const hash = href.indexOf('#')
  if (hash < 0 || !href.startsWith('#play=', hash)) return fail(brokenLink)
  const token = href.slice(hash + '#play='.length)
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return fail(brokenLink)
  let bytes: Uint8Array<ArrayBuffer>
  try {
    const binary = atob(token.replaceAll('-', '+').replaceAll('_', '/'))
    bytes = Uint8Array.from(binary, c => c.charCodeAt(0))
    if (base64url(bytes) !== token) return fail(brokenLink)
  } catch {
    return fail(brokenLink)
  }
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    return await readPlay(stream, brokenLink)
  } catch {
    return fail(unsupported)
  }
}
