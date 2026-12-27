import type { RouteName } from '../../schema/format'

/** One template per RouteName, with the depth each should report (yards past the line, which is at y = 0). */
export const ROUTES: Record<RouteName, { shape: [number, number][]; depth?: number }> = {
  go: { shape: [[0, 0], [0, 20]] },
  flat: { shape: [[0, 0], [6, 1.5]] },
  drag: { shape: [[0, 0], [-12, 2]] },
  slant: { shape: [[0, 0], [0, 2], [-5, 7]], depth: 1 },
  out: { shape: [[0, 0], [0, 10], [6, 10]], depth: 9 },
  in: { shape: [[0, 0], [0, 12], [-10, 12]], depth: 11 },
  curl: { shape: [[0, 0], [0, 12], [-1, 10]], depth: 11 },
  comeback: { shape: [[0, 0], [0, 15], [2, 12.5]], depth: 14 },
  corner: { shape: [[0, 0], [0, 10], [7, 17]], depth: 9 },
  post: { shape: [[0, 0], [0, 10], [-7, 17]], depth: 9 },
  wheel: { shape: [[0, 0], [4, 2], [5, 4], [5, 18]] },
}
