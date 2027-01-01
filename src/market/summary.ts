import type { Stock } from './types'

export function marketBreadth(stocks: readonly Stock[]) {
  let rising = 0
  let falling = 0
  let flat = 0
  let leader: Stock | undefined
  let laggard: Stock | undefined
  for (const stock of stocks) {
    if (stock.retainedAt || stock.missing || !Number.isFinite(stock.pct)) continue
    if (stock.pct > 0) {
      rising++
      if (!leader || stock.pct > leader.pct) leader = stock
    } else if (stock.pct < 0) {
      falling++
      if (!laggard || stock.pct < laggard.pct) laggard = stock
    } else flat++
  }
  return { rising, falling, flat, leader, laggard }
}
