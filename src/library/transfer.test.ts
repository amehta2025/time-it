/// <reference types="node" />
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import type { Play } from '../engine'
import { counter } from '../plays/v1/counter'
import { dagger } from '../plays/v1/dagger'
import { mesh } from '../plays/v1/mesh'
import { decodeLink, encodeLink, exportFile, importFile, type Transfer } from './transfer'

const base = 'https://example.org/notebook/?view=one'
const link = (json: string | Buffer) => base + '#play=' + deflateRawSync(json).toString('base64url')
const file = (json: string) => new File([json], 'play.json')
const value = <T>(result: Transfer<T>) => {
  if (!result.ok) throw new Error(result.problems.join(' '))
  return result.value
}

it.each([dagger, mesh, counter])('round trips $name through a file and raw deflate link', async play => {
  const exported = value(exportFile(play))
  expect(exported.name).toBe(play.id + '.json')
  expect(exported.type).toBe('application/json')
  expect(value(await importFile(exported))).toEqual(play)
  const href = value(await encodeLink(play, base + '#old'))
  expect(href.split('#')[0]).toBe(base)
  const token = href.split('#play=')[1]
  expect(token).toMatch(/^[a-zA-Z0-9_-]+$/)
  const raw = inflateRawSync(Buffer.from(token, 'base64url'))
  expect(JSON.parse(raw.toString())).toEqual(play)
  expect(value(await decodeLink(href))).toEqual(play)
})

const clean: Play = {
  version: 1, name: 'Caf\u00e9', id: 'one', players: [{
    team: 'offense', id: 'X', label: 'X', role: 'WR', start: { x: 0, y: 0 },
    actions: [{ do: 'run', path: [{ x: 1, y: 10 }], route: { name: 'go' } }],
  }],
}

it('omits only raw samples in links and never mutates the play', async () => {
  const inked = structuredClone(clean)
  const run = inked.players[0].actions![0]
  if (run.do !== 'run') throw new Error('Missing test run')
  run.stroke = { points: [[0, 0, 0], [1, 10, 0.5]] }
  const original = structuredClone(inked)
  expect(value(await decodeLink(value(await encodeLink(inked, base))))).toEqual(clean)
  expect(value(await importFile(value(exportFile(inked))))).toEqual(original)
  expect(inked).toEqual(original)
})

it('counts the complete URL and rejects 8000 characters before decoding', async () => {
  const href = value(await encodeLink(clean, base))
  const near = base + 'x'.repeat(7999 - href.length)
  const accepted = value(await encodeLink(clean, near))
  expect(accepted.length).toBe(7999)
  expect(value(await decodeLink(accepted))).toEqual(clean)
  expect(await encodeLink(clean, near + 'x')).toMatchObject({ ok: false, problems: [expect.stringMatching(/file/)] })
  expect(await decodeLink(accepted + 'x')).toMatchObject({ ok: false, problems: [expect.stringMatching(/too long/)] })
})

it('checks UTF-8 byte limits before JSON parsing and bounds highly compressed input', async () => {
  const json = JSON.stringify(clean)
  const full = json + ' '.repeat(256 * 1024 - Buffer.byteLength(json))
  expect(value(await importFile(file(full)))).toEqual(clean)
  expect(value(await decodeLink(link(full)))).toEqual(clean)
  for (const raw of [full + ' ', '{'.repeat(2 ** 20)]) {
    expect(link(raw).length).toBeLessThan(8000)
    for (const result of [await importFile(file(raw)), await decodeLink(link(raw))]) {
      expect(result).toMatchObject({ ok: false, problems: [expect.stringContaining('256 KB')] })
    }
  }
})

it('does not export a play too large to import', async () => {
  const huge = structuredClone(clean)
  huge.players[0].actions = Array.from({ length: 15000 }, () => ({ do: 'wait', for: 1 }))
  expect(exportFile(huge).ok).toBe(false)
  expect(await encodeLink(huge, base)).toMatchObject({ ok: false, problems: [expect.stringMatching(/file/)] })
})

it.each(['', '#play=', '#play=!!!', '#play=a', '#play=AAA=', '#play=AA', '#bad#play=AA'])('rejects malformed link %s', async fragment => {
  expect(await decodeLink(base + fragment)).toMatchObject({ ok: false, problems: [expect.any(String)] })
})

it('rejects invalid JSON, invalid UTF-8 and non-JSON files', async () => {
  const bytes = Buffer.from(JSON.stringify(clean))
  bytes[bytes.indexOf('Caf')] = 255
  for (const result of [await importFile(file('{')), await decodeLink(link('{')),
    await importFile(new File([bytes], 'bad.json')), await decodeLink(link(bytes)),
    await importFile(new File([JSON.stringify(clean)], 'play.txt'))]) {
    expect(result).toMatchObject({ ok: false, problems: [expect.any(String)] })
  }
})

it('returns player-specific parser problems from both formats', async () => {
  const json = JSON.stringify(clean).replace('"x":0', '"x":99')
  for (const result of [await importFile(file(json)), await decodeLink(link(json))]) {
    expect(result).toEqual({ ok: false, problems: ['X starts off the field.'] })
  }
})

it('offers a file for a valid play with too much path data for a link', async () => {
  const detailed = structuredClone(clean)
  detailed.players[0].actions = Array.from({ length: 3 }, (_, run) => ({
    do: 'run',
    path: Array.from({ length: 200 }, (_, point) => {
      const i = run * 200 + point
      return { x: Math.sin(i) * 12, y: Math.cos(i * 2) * 20 }
    }),
  }))
  expect(value(await importFile(value(exportFile(detailed))))).toEqual(detailed)
  expect(await encodeLink(detailed, base)).toMatchObject({ ok: false, problems: [expect.stringMatching(/file/)] })
})

it('rejects oversized files before opening the stream', async () => {
  const file = new File([new Uint8Array(256 * 1024 + 1)], 'large.json')
  const stream = vi.spyOn(file, 'stream').mockImplementation(() => { throw new Error('Unexpected read') })
  expect(await importFile(file)).toEqual({ ok: false, problems: ['This play is larger than the 256 KB limit.'] })
  expect(stream).not.toHaveBeenCalled()
})
