import { curve, type Point } from './pen'

/**
 * Temporary hand-placed positions for Dagger against Cover 3, in yards.
 * AM7-9 replaces this file with the engine.
 */
export const offense: { id: string; at: Point }[] = [
  { id: 'X', at: [-20, -1.2] },
  { id: 'H', at: [-12, -2.2] },
  { id: 'LT', at: [-4.4, -1.6] },
  { id: 'LG', at: [-2.2, -1.4] },
  { id: 'C', at: [0, -1.2] },
  { id: 'RG', at: [2.2, -1.4] },
  { id: 'RT', at: [4.4, -1.6] },
  { id: 'Y', at: [6.8, -1.4] },
  { id: 'Z', at: [18.5, -2.2] },
  { id: 'QB', at: [0, -6.2] },
  { id: 'RB', at: [3.6, -6.4] },
]

export const defense: Point[] = [
  [-5.4, 1.4], [-1.2, 1.4], [1.8, 1.4], [5, 1.4],
  [-3.4, 5.4], [2.4, 5.4],
  [-10.6, 5.8], [9.4, 6.4],
  [-22.4, 8], [21.2, 8],
  [0, 13],
]

export const routes: { id: string; path: Point[] }[] = [
  { id: 'H', path: [[-12, -0.9], [-11.9, 12], [-11.4, 25.5]] },
  { id: 'X', path: [[-20, 0.1], [-20, 7], ...curve([[-20, 12.6], [-19.6, 14.6], [-17.8, 15.2], [-15.6, 15.3]], 6), [-3, 15.6]] },
  { id: 'Y', path: curve([[7.4, -0.3], [6.4, 2.6], [2, 3.5], [-6, 3.8], [-15, 4.4]], 8) },
  { id: 'Z', path: [[18.5, -0.9], [18.3, 12], [17.8, 23.5]] },
  { id: 'RB', path: curve([[4.8, -6.5], [8, -6.2], [11.4, -4.6], [15.6, -4]], 8) },
]

/** Where each lineman sets up to protect the quarterback. */
export const passBlocks: { from: Point; to: Point }[] = [
  { from: [-4.7, -2.5], to: [-5.4, -4] },
  { from: [-2.3, -2.3], to: [-2.6, -3.6] },
  { from: [0, -2.1], to: [0, -3.3] },
  { from: [2.3, -2.3], to: [2.6, -3.6] },
  { from: [4.7, -2.5], to: [5.4, -4] },
]
