import { expect, it, vi } from 'vitest'
import { parsePlay, type Play } from '../engine'
import { dagger } from '../plays/v1/dagger'
import { sharePlay, type Sharing } from './share'
import { decodeLink, LINK_LIMIT } from './transfer'

const base = 'https://example.org/time-it/'

/**
 * A play too large for a link once compressed: 30 players, each running a long zigzag whose corners follow no
 * pattern, so they do not compress away. Deterministic, and a valid play.
 */
function hugePlay(): Play {
  let seed = 7
  const next = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  return {
    version: 1, id: 'huge', name: 'Huge', players: Array.from({ length: 30 }, (_, i) => {
      const x = -24 + (48 * i) / 29
      return {
        id: `p${i}`, team: i < 15 ? 'offense' : 'defense', label: `${i < 15 ? 'O' : 'D'}${(i % 15) + 1}`,
        role: i < 15 ? 'WR' : 'CB', start: { x, y: i < 15 ? -1 : 4 },
        actions: [{
          do: 'run', path: Array.from({ length: 40 }, (_, k) => ({
            x: Math.round((-24 + next() * 48) * 100) / 100, y: Math.round((2 + k + next() * 3) * 100) / 100,
          })),
        }],
      }
    }),
  } as Play
}

const sharing = (over: Partial<Sharing> = {}): Sharing => ({ save: vi.fn(), ...over })

it('uses the system share sheet with the link where there is one', async () => {
  const share = vi.fn(async () => {})
  const copy = vi.fn(async (_text: string) => {})
  expect(await sharePlay(dagger, base, sharing({ share, copy }))).toEqual({ how: 'shared', message: '' })
  const [[data]] = share.mock.calls as unknown as [[ShareData]]
  expect(data.title).toBe('Dagger')
  // The link opens the same play.
  const opened = await decodeLink(data.url!)
  expect(opened.ok && opened.value).toEqual(dagger)
  expect(copy).not.toHaveBeenCalled()
})

it('says nothing when the share sheet is closed, and copies nothing', async () => {
  const copy = vi.fn(async (_text: string) => {})
  const share = vi.fn(async () => { throw new DOMException('closed', 'AbortError') })
  expect(await sharePlay(dagger, base, sharing({ share, copy }))).toEqual({ how: 'cancelled', message: '' })
  expect(copy).not.toHaveBeenCalled()
})

it('copies the link and says so plainly where there is no share sheet', async () => {
  const copy = vi.fn(async (_text: string) => {})
  expect(await sharePlay(dagger, base, sharing({ copy }))).toEqual({ how: 'copied', message: 'Link copied.' })
  expect(copy.mock.calls[0][0]).toMatch(/^https:\/\/example\.org\/time-it\/#play=/)
})

it('shows the link to copy by hand when neither sharing nor copying works', async () => {
  const copy = vi.fn(async () => { throw new Error('denied') })
  const shared = await sharePlay(dagger, base, sharing({ copy }))
  expect(shared).toMatchObject({ how: 'shown', message: 'Copy this link to share the play.' })
  expect(shared.how === 'shown' && shared.link).toMatch(/#play=/)
})

it('saves a play too large for a link as a file, and says why plainly', async () => {
  const huge = hugePlay()
  expect(parsePlay(huge).ok).toBe(true)
  const save = vi.fn()
  const share = vi.fn(async () => {})
  const shared = await sharePlay(huge, base, sharing({ save, share }))
  expect(shared).toEqual({ how: 'file', message: 'This play is too large for a link, so share it as a file instead.' })
  expect(share).not.toHaveBeenCalled()
  const [[file]] = save.mock.calls as [[File]]
  expect(file.name).toBe('huge.json')
  expect(JSON.parse(await file.text())).toEqual(huge)
  expect(LINK_LIMIT).toBe(8000)
})
