import { expect, it } from 'vitest'
import type { Vector3 } from 'three'
import { createTestSnapshot, createTestUniverse } from './fixtures'
import { buildUniverseFromSnapshot } from '../src/market/universe'
import { pickStock } from '../src/engine/pickStock'

it('密集区域悬停和点击命中同一个可见点，跳过背面和筛选外的股票', () => {
  const [a, b, c] = createTestUniverse().stocks
  const project = (v: Vector3) => (v === a.pos ? [100, 120] : v === b.pos ? [103, 120] : undefined)
  a.active = true
  b.active = false
  for (const radius of [6, 12]) {
    expect(pickStock([c, a, b], project, 102, 120, false, radius)).toBe(b)
    expect(pickStock([c, a, b], project, 102, 120, true, radius)).toBe(a)
    expect(pickStock([c, a, b], project, 150, 120, false, radius)).toBeNull()
  }
})

it('同一总部的股票各有独立点位，刷新后位置一致且总部资料不变', () => {
  const first = createTestSnapshot().markets.CN[0]
  const rows = Array.from({ length: 450 }, (_, i) => ({
    ...first,
    code: String(600000 + i),
    hqLon: 121.47,
    hqLat: 31.23,
  }))
  const snapshot = createTestSnapshot({ CN: rows })
  const positions = () =>
    buildUniverseFromSnapshot(snapshot)
      .markets.find((m) => m.id === 'CN')!
      .stocks.map((s) => s.pos.toArray().join(','))
  const layout = positions()
  expect(new Set(layout).size).toBe(rows.length)
  expect(positions()).toEqual(layout)
  expect(rows.every((s) => s.hqLon === 121.47 && s.hqLat === 31.23)).toBe(true)
})
