import { CanvasTexture, SRGBColorSpace } from 'three'
import { random } from './pen'

export const PAPER_COLOR = '#f3eee2'
export const DESK_COLOR = '#c9bda4'

/** Warm paper with fibres and a few pencil smudges, painted once in code. */
export function paperTexture(width = 1024, height = 2048): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This browser cannot draw the paper')
  const r = random(41)
  c.fillStyle = PAPER_COLOR
  c.fillRect(0, 0, width, height)

  for (let i = 0; i < 16000; i++) {
    c.fillStyle = r() > 0.5 ? 'rgba(120,98,60,0.055)' : 'rgba(255,255,255,0.12)'
    c.fillRect(r() * width, r() * height, 1 + r() * 1.6, 1 + r() * 1.6)
  }
  for (let i = 0; i < 700; i++) {
    const [x, y, a, l] = [r() * width, r() * height, r() * 6.28, 6 + r() * 20]
    c.strokeStyle = `rgba(110,88,52,${0.035 + r() * 0.05})`
    c.lineWidth = 0.8
    c.beginPath()
    c.moveTo(x, y)
    c.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.6) * l * 1.6, y + Math.sin(a + 0.6) * l * 1.6)
    c.stroke()
  }
  // Smudges where a hand dragged across wet ink. Positions are fractions of the page.
  for (const [sx, sy, angle, size] of [[0.68, 0.385, -0.22, 1.15], [0.27, 0.625, 0.16, 0.85]]) {
    for (let i = 0; i < 260; i++) {
      const along = (r() + r() - 1) * 85 * size
      const across = (r() + r() + r() - 1.5) * 24 * size
      const x = sx * width + Math.cos(angle) * along - Math.sin(angle) * across
      const y = sy * height + Math.sin(angle) * along + Math.cos(angle) * across
      c.strokeStyle = `rgba(31,29,26,${0.003 + r() * 0.007})`
      c.lineWidth = 2 + r() * 6
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + Math.cos(angle) * 34 * size, y + Math.sin(angle) * 34 * size)
      c.stroke()
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
