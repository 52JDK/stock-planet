import type { Vector3 } from 'three'
import type { Stock } from '../market/types'

// Hover and click must pick the same projected point, even across adjacent markets.
export function pickStock(
  stocks: Stock[],
  project: (p: Vector3) => number[] | undefined,
  x: number,
  y: number,
  filtered: boolean,
  radius: number,
) {
  let nearest: Stock | null = null
  let limit = radius * radius
  for (const stock of stocks) {
    if (filtered && !stock.active) continue
    const xy = project(stock.pos)
    if (!xy) continue
    const distance = (xy[0] - x) ** 2 + (xy[1] - y) ** 2
    if (distance < limit) {
      nearest = stock
      limit = distance
    }
  }
  return nearest
}
