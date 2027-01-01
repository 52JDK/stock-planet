import type { Stock } from './types'

export function compareStocks(stock: Stock) {
  if (stock.retainedAt || stock.missing || !Number.isFinite(stock.pct)) return null
  const market = stock.m.stocks.filter(
    (other) =>
      other.key !== stock.key && !other.retainedAt && !other.missing && Number.isFinite(other.pct),
  )
  const sector = stock.sector ? market.filter((other) => other.sector === stock.sector) : []
  const pool = sector.length ? sector : market
  if (!pool.length) return null
  const sorted = pool.map((other) => other.pct).sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  const cap = (s: Stock) => (s.currency === stock.currency ? s.marketCap : 0)
  const close = cap(stock) > 0
  const peers = pool
    .filter((s) => cap(s) > 0)
    .sort((a, b) => {
      if (!close) return cap(b) - cap(a)
      return Math.abs(Math.log(cap(a) / cap(stock))) - Math.abs(Math.log(cap(b) / cap(stock)))
    })
    .slice(0, 3)
  return { sector: !!sector.length, count: pool.length, median, peers, close }
}
