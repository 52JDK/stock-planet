import type { Vector3 } from 'three'
import { getCapSize } from '../market/filters'
import { clamp, smooth } from './geo'
import type { Stock } from '../market/types'

// Match the solid core of the point shader. The diffuse halo is not a hit target.
export function coreRadius(stock: Stock, xy: number[]) {
  const px = xy[2]
  if (!px) return 0
  const near =
    0.31 *
    clamp(Math.sqrt(px / 16), 0.85, 1.6) *
    (1 - 0.28 * smooth(19, 40, px) * (1 - smooth(40, 88, px)))
  const far = 0.14 * clamp(Math.sqrt(px * 0.54), 0.95, 1.52)
  return getCapSize(stock) * (far + (near - far) * smooth(4, 13, px))
}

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
  let top: Stock | null = null
  let limit = radius * radius
  for (const stock of stocks) {
    if (stock.missing || (filtered && !stock.active)) continue
    const xy = project(stock.pos)
    if (!xy) continue
    const distance = (xy[0] - x) ** 2 + (xy[1] - y) ** 2
    if (distance > 15 * 15) continue
    if (distance <= coreRadius(stock, xy) ** 2 && (!top || stock.marketCapUsd >= top.marketCapUsd))
      top = stock
    if (distance < limit) {
      nearest = stock
      limit = distance
    }
  }
  return top ?? nearest
}
