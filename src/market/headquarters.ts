import type { Vector3 } from 'three'
import land from '../engine/land-110m.json'
import { basis, coords, ground, hash } from '../engine/geo'
import type { Market, Stock } from './types'

// Cache coastline crossings by latitude. This keeps displaced markers on land
// without reading pixels from a WebGL canvas or changing a stock's HQ metadata.
const crossings = new Map<number, number[]>()
function onLand(p: Vector3) {
  const [lon, lat] = coords(p)
  return isLand(lon, lat)
}
export function isLand(lon: number, latitude: number) {
  const lat = Math.round(latitude * 10) / 10
  let row = crossings.get(lat)
  if (!row) {
    row = []
    for (const polygon of land) {
      for (const ring of polygon) {
        for (let i = 1; i < ring.length; i++) {
          const a = ring[i - 1],
            b = ring[i]
          if (a[1] > lat !== b[1] > lat) {
            row.push(a[0] + ((lat - a[1]) * (b[0] - a[0])) / (b[1] - a[1]))
          }
        }
      }
    }
    crossings.set(lat, row)
  }
  let inside = false
  for (const x of row) if (x > lon) inside = !inside
  return inside
}

export function placeHeadquarters(market: Market) {
  const cities = new Map<string, Stock[]>()
  for (const stock of market.stocks) {
    if (stock.hqLon == null || stock.hqLat == null) continue
    const key = stock.hqLon.toFixed(2) + ',' + stock.hqLat.toFixed(2)
    const city = cities.get(key)
    if (city) city.push(stock)
    else cities.set(key, [stock])
  }

  // Share the spacing check between neighbouring cities. Spread labels and
  // picking targets from the same positions that are sent to the GPU.
  const gap = Math.max(0.09, 0.235 * market.scale)
  const cells = new Map<number, Vector3[]>()
  function clearance(p: Vector3) {
    let nearest = gap * gap
    const x = Math.floor(p.dot(market.east) / gap)
    const y = Math.floor(p.dot(market.south) / gap)
    const key = x + 8192 * y
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cell = cells.get(key + i + 8192 * j)
        if (cell) for (const q of cell) nearest = Math.min(nearest, q.distanceToSquared(p))
      }
    }
    return nearest
  }
  function reserve(p: Vector3) {
    const key = Math.floor(p.dot(market.east) / gap) + 8192 * Math.floor(p.dot(market.south) / gap)
    const cell = cells.get(key)
    if (cell) cell.push(p)
    else cells.set(key, [p])
  }

  const groups = [...cities.values()].map((stocks) => {
    stocks.sort((a, b) => b.marketCapUsd - a.marketCapUsd || b.turnover - a.turnover)
    const { hqLon, hqLat } = stocks[0]
    return { stocks, frame: basis(hqLon!, hqLat!), phase: hash(hqLon! + hqLat! * 37) * 6.28 }
  })
  // Give every city a centre before expanding its outskirts. The irregular
  // spacing avoids an artificial hard edge around large clusters.
  for (let rank = 0; groups.length; rank++) {
    for (let i = groups.length - 1; i >= 0; i--) {
      const group = groups[i]
      const stock = group.stocks[rank]
      if (rank + 1 === group.stocks.length) groups.splice(i, 1)
      // Bound the displacement, even in crowded coastal cities. If space is
      // scarce, prefer the best gap within this radius over moving farther.
      let best = ground(group.frame, 0, 0, 0.055)
      let score = -1
      const phase = group.phase + rank * 2.39996323
      for (let attempt = 0; attempt < 32; attempt++) {
        const angle = phase + attempt * 2.39996323
        // Give colocated points a tapered, irregular edge. Use the same
        // city-specific directions at every zoom and on every refresh.
        const axis = angle - group.phase * 2
        const shape = 1 + 0.19 * Math.cos(2 * axis) + 0.12 * Math.sin(5 * axis + group.phase)
        const spread = 0.77 + 0.52 * hash(rank * 37 + attempt + group.phase)
        const radius = Math.sqrt(rank) * gap * Math.min(1.46, shape * spread)
        const p = ground(group.frame, Math.cos(angle) * radius, Math.sin(angle) * radius, 0.055)
        // Small islands may be absent in the 110m atlas. Keep a distinct
        // fallback position instead of stacking the entire city at its centre.
        if (rank && market.scale >= 0.5 && !onLand(p) && (attempt < 31 || score >= 0)) continue
        const space = clearance(p)
        if (space > score) {
          best = p
          score = space
        }
        if (rank === 0 || space >= gap * gap) break
      }
      reserve(best)
      stock.geoPos = best
      stock.geoNormal = best.clone().normalize()
    }
  }
}
