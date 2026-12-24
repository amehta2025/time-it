import { curve, type Pen, type Point, type StrokeOptions } from './pen'

/**
 * Handwritten capitals, drawn as pen strokes so notes share the same ink as the play.
 * Each letter sits on a grid 4 wide and 6 tall. "~" marks a curved stroke.
 */
const LETTERS: Record<string, string> = {
  A: '0,0 2,6 4,0|0.8,2.2 3.3,2.3',
  B: '0.3,0 0.3,6|~0.3,6 2.8,5.7 2.9,3.7 0.4,3.2|~0.4,3.2 3.6,2.9 3.6,0.4 0.2,0',
  C: '~3.8,5 2.2,6.1 0.3,4.4 0.3,1.7 2.1,-0.1 3.9,1',
  D: '0.3,0 0.3,6|~0.1,6 3,5.5 3.9,3 2.9,0.5 0.1,0',
  E: '3.6,6 0.4,5.9 0.3,0 3.7,0.1|0.4,3.1 2.9,3.2',
  F: '3.7,6 0.4,5.9 0.3,0|0.4,3.1 2.9,3.2',
  G: '~3.7,5.1 2.1,6.1 0.3,4.3 0.3,1.7 2,-0.1 3.7,1 3.8,2.7|2.3,2.7 3.9,2.7',
  H: '0.3,6 0.3,0|3.7,6 3.7,0|0.3,3 3.7,3.2',
  I: '2,6 2,0',
  J: '~3,6 3,1.4 1.6,-0.1 0.2,1.3',
  K: '0.3,6 0.3,0|3.6,6 0.4,2.6|1.4,3.6 3.8,0',
  L: '0.4,6 0.3,0 3.6,0.1',
  M: '0.1,0 0.5,6 2,2.2 3.6,6 4,0',
  N: '0.3,0 0.4,6 3.6,0 3.7,6',
  O: '~2,6 0.3,4.6 0.2,1.6 2,0 3.8,1.6 3.8,4.5 1.8,6.1',
  P: '0.3,0 0.3,6|~0.1,6 3.4,5.8 3.5,3.2 0.4,2.8',
  Q: '~2,6 0.3,4.6 0.2,1.6 2,0 3.8,1.6 3.8,4.5 1.8,6.1|2.4,1.6 4.1,-0.5',
  R: '0.3,0 0.3,6|~0.1,6 3.4,5.8 3.4,3.3 0.4,2.9|1.6,2.9 3.8,0',
  S: '~3.6,5.2 2.1,6.1 0.5,4.8 1.8,3.2 3.5,1.8 2.2,-0.1 0.2,0.8',
  T: '0,5.9 4,6|2,6 1.9,0',
  U: '~0.3,6 0.3,1.6 2,-0.1 3.7,1.6 3.7,6',
  V: '0.1,6 2,0 3.9,6',
  W: '0,6 1,0 2,4 3.1,0 4.1,6',
  X: '0.2,6 3.8,0|3.8,6 0.2,0',
  Y: '0.2,6 2,3|3.9,6 1.4,0',
  Z: '0.3,6 3.7,5.9 0.3,0.1 3.8,0',
  0: '~2,6 0.4,4.6 0.3,1.6 2,0 3.7,1.6 3.7,4.5 1.8,6.1',
  1: '1,4.8 2.2,6 2.2,0',
  2: '~0.4,4.7 1.9,6.1 3.5,4.7 2.4,2.4 0.2,0|0.2,0 3.8,0.1',
  3: '~0.5,5.4 2.4,6.1 3.4,4.6 1.6,3.2|~1.6,3.2 3.8,2 2.3,-0.1 0.3,0.7',
  4: '2.9,0 2.8,6 0.2,1.9 4,2',
  5: '3.5,6 0.8,5.9 0.6,3.4|~0.6,3.4 2.8,3.8 3.8,1.9 2.2,-0.1 0.3,0.6',
  '=': '0.6,3.8 3.4,3.9|0.6,2.1 3.4,2.2',
  '-': '0.8,3 3.2,3.1',
  '.': '1.8,0.4 2.2,0',
  ',': '2.1,0.5 1.5,-0.9',
  "'": '2,6.2 1.8,4.9',
}
const NARROW: Record<string, number> = { I: 0.45, 1: 0.7, '.': 0.5, ',': 0.5, "'": 0.4, ' ': 0.62 }

function strokes(char: string): Point[][] {
  return (LETTERS[char] ?? '').split('|').filter(Boolean).map((part) => {
    const curved = part.startsWith('~')
    const points = part.replace('~', '').split(' ').map((p): Point => {
      const [x, y] = p.split(',').map(Number)
      return [x, y]
    })
    return curved ? curve(points, 6) : points
  })
}

export function textWidth(text: string, size: number) {
  return [...text].reduce((w, c) => w + size * 0.92 * (NARROW[c] ?? 1), 0) - size * 0.25
}

export interface WriteOptions extends StrokeOptions {
  /** Capital height in yards. */
  size?: number
  align?: 'left' | 'center'
  /** Slope in radians. */
  tilt?: number
}

/** Writes capitals with the pen. (x, y) is the bottom left, or bottom centre. */
export function write(pen: Pen, text: string, [x, y]: Point, { size = 1.5, align = 'left', tilt = 0, ...stroke }: WriteOptions = {}) {
  const unit = size / 6
  let along = align === 'center' ? -textWidth(text, size) / 2 : 0
  ;[...text].forEach((char, i) => {
    const narrow = NARROW[char] ?? 1
    const bounce = Math.sin(i * 2.4 + text.length) * size * 0.045
    for (const points of strokes(char)) {
      pen.line(
        points.map(([px, py]): Point => {
          const lx = along + (px + (narrow - 1) * 2 + py * 0.06) * unit
          const ly = py * unit + bounce
          return [x + lx * Math.cos(tilt) - ly * Math.sin(tilt), y + lx * Math.sin(tilt) + ly * Math.cos(tilt)]
        }),
        { width: size * 0.13, shake: size * 0.02, ...stroke },
      )
    }
    along += size * 0.92 * narrow
  })
}
