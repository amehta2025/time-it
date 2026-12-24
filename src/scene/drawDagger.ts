import { textWidth, write } from './lettering'
import { defense, offense, passBlocks, routes } from './fakePlay'
import { Pen, type Point } from './pen'

export interface Drawing {
  /** Already on the page when it opens: field lines, players and notes. */
  page: Pen
  /** Drawn while you watch. */
  play: Pen
}

const LINEMEN = ['LT', 'LG', 'RG', 'RT']

/** Draws the whole notebook page. */
export function drawDagger(): Drawing {
  const page = new Pen(7)
  const play = new Pen(23)

  // Yard lines every 5 yards, light so the play stays on top.
  for (let y = -5; y <= 25; y += 5) {
    if (y === 0) page.line([[-24.5, 0.05], [24.5, -0.05]], { width: 0.34 })
    else page.line([[-24, y], [24, y + 0.1]], { width: 0.13, fade: 0.55, shake: 0.12 })
  }
  for (let y = -4; y <= 25; y++) {
    if (y % 5 === 0) continue
    for (const x of [-3.1, 3.1]) page.line([[x - 0.35, y], [x + 0.35, y]], { width: 0.12, fade: 0.6, shake: 0.02 })
  }

  for (const y of [5, 10, 15, 20]) write(page, String(y), [22.9, y + 0.45], { size: 1.2, align: 'center', fade: 0.35 })

  // Offense: circles, with the center as a square.
  for (const { id, at } of offense) {
    const [x, y] = at
    if (id === 'C') {
      const r = 0.92
      page.line([[x - r, y + r], [x + r, y + r], [x + r, y - r], [x - r, y - r], [x - r, y + r + 0.15]], { shake: 0.05 })
      continue
    }
    page.circle(at, LINEMEN.includes(id) ? 0.95 : 1.15, { width: 0.3 })
    if (!LINEMEN.includes(id)) {
      const nudge = id === 'RB' ? 0.4 : id === 'Y' ? 2.6 : 0
      const below: Point = [x + nudge, y - (id === 'Y' ? 2.1 : 3.3)]
      write(page, id, below, { size: 1.55, align: 'center' })
    }
  }
  for (const at of defense) page.cross(at, 0.85, { width: 0.32 })

  // The play itself.
  for (const { from, to } of passBlocks) {
    play.line([from, to], { width: 0.24, shake: 0.03 })
    play.line([[to[0] - 0.75, to[1]], [to[0] + 0.75, to[1]]], { width: 0.24, shake: 0.03 })
  }
  for (const id of ['H', 'X', 'Y', 'Z', 'RB']) {
    const route = routes.find((r) => r.id === id)
    if (!route) continue
    // The dig is the main throw, so the coach went over it twice.
    play.arrow(route.path, { width: id === 'X' ? 0.46 : 0.32 })
    if (id === 'X') play.line(route.path.map(([x, y]): Point => [x + 0.16, y - 0.1]), { width: 0.26 })
  }

  // Title and margin notes.
  write(page, 'DAGGER', [-22, 34.5], { size: 4.2, tilt: 0.012, width: 0.5 })
  const w = textWidth('DAGGER', 4.2)
  page.line([[-22.2, 33], [-22 + w * 0.6, 33.5], [-22 + w, 33.3]], { width: 0.34, shake: 0.14 })
  write(page, 'VS COVER 3', [1.5, 35], { size: 1.9, tilt: 0.012 })

  write(page, 'H PULLS THE SAFETY DEEP', [-13.4, 27.6], { size: 1.45, tilt: 0.014 })
  write(page, 'X CUTS IN', [-1.6, 18.2], { size: 1.45, tilt: 0.02 })
  write(page, 'BEHIND HIM', [-1.4, 16.2], { size: 1.45, tilt: 0.02 })

  const notes = [
    'DAGGER = ONE GUY CLEARS SPACE,',
    'ANOTHER GUY CUTS INTO IT.',
    'QB LOOKS AT H, THEN X, THEN Y.',
    'THROW IT AS X CUTS.',
  ]
  notes.forEach((text, i) => write(page, text, [-21.5, -15.6 - i * 2.7 - (i > 1 ? 1.2 : 0)], { size: 1.5, tilt: 0.006 }))
  const last = textWidth(notes[3], 1.5)
  page.line([[-21.5, -25.6], [-21.5 + last, -25.2]], { width: 0.24, shake: 0.1 })
  page.line([[-21 + last, -26], [-21.5, -26.1]], { width: 0.2, shake: 0.1 })

  return { page, play }
}
