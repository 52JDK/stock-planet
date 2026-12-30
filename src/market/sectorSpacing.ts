import { ground, hash } from '../engine/geo'
import { getCapSize } from './filters'
import type { Market } from './types'

// Sector coordinates are illustrative. Reserve space at the market camera's
// reference scale, sharing one grid across sectors so their edges can meet.
export function spaceSectorDots(market: Market) {
  if (market.groups.length > 3 || !market.stocks.length) return
  const pixels = 760 / Math.max(10.5, 74 * market.scale)
  const cell = 12
  type Disc = { x: number; y: number; r: number }
  const grid = new Map<number, Disc[]>()
  function fits(x: number, y: number, r: number) {
    const reach = r + 15
    for (let j = Math.floor((y - reach) / cell); j <= Math.floor((y + reach) / cell); j++) {
      for (let i = Math.floor((x - reach) / cell); i <= Math.floor((x + reach) / cell); i++) {
        const bucket = grid.get(i + j * 8192)
        if (bucket)
          for (const p of bucket) if ((p.x - x) ** 2 + (p.y - y) ** 2 < (p.r + r) ** 2) return false
      }
    }
    return true
  }
  // Expand crowded clusters before the local search, keeping their original angular structure.
  const spread = Math.max(1, Math.min(1.85, Math.sqrt(market.stocks.length / 850)))
  const ranked = market.stocks
    .slice()
    .sort((a, b) => b.marketCapUsd - a.marketCapUsd || a.code.localeCompare(b.code))
  for (const s of ranked) {
    const r = 0.5 * getCapSize(s) + 0.85
    const originX = s.sectorPos.dot(market.east) * pixels * spread
    const originY = s.sectorPos.dot(market.south) * pixels * spread
    const phase = hash(originX + originY * 37) * Math.PI * 2
    let x = originX,
      y = originY
    for (let k = 1; !fits(x, y, r); k++) {
      const a = phase + 2.39996323 * k
      const d = Math.sqrt(k) * (r + 3.5)
      x = originX + Math.cos(a) * d
      y = originY + Math.sin(a) * d
    }
    const key = Math.floor(x / cell) + 8192 * Math.floor(y / cell)
    const bucket = grid.get(key) ?? []
    bucket.push({ x, y, r })
    grid.set(key, bucket)
    // Before HQ placement, the geography fallback shares these vectors.
    s.sectorPos.copy(ground(market, x / pixels, y / pixels, 0.055))
    s.sectorNormal.copy(s.sectorPos).normalize()
  }
}
