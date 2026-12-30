import { getCapSize } from '../src/market/filters'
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

it('重叠时命中上层大盘股的实心区域，光晕不遮挡邻股', () => {
  const [a, b] = createTestUniverse().stocks
  a.marketCapUsd = 4e12
  b.marketCapUsd = 1e8
  const project = (v: Vector3) => (v === a.pos ? [100, 100, 48] : [110, 100, 48])
  expect(pickStock([a, b], project, 110, 100, false, 6)).toBe(a)
  expect(pickStock([a, b], project, 115, 100, false, 6)).toBe(b)
})

it('密集港股行业聚落按点半径留白，涨跌幅变化不会移动坐标', () => {
  const base = createTestSnapshot().markets.HK[0]
  const rows = Array.from({ length: 240 }, (_, i) => ({
    ...base,
    code: String(i).padStart(5, '0'),
    marketCapUsd: i % 9 === 0 ? 3e11 : 1e9,
    pct: i % 6,
  }))
  const layout = () =>
    buildUniverseFromSnapshot(createTestSnapshot({ HK: rows })).markets.find((m) => m.id === 'HK')!
      .stocks
  const stocks = layout()
  for (let i = 0; i < stocks.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = stocks[i],
        b = stocks[j]
      const gap = (a.sectorPos.distanceTo(b.sectorPos) * 760) / 10.5
      if (gap < 30) expect(gap).toBeGreaterThan(0.5 * (getCapSize(a) + getCapSize(b)) + 1)
    }
  }
  rows.forEach((row) => (row.pct *= -2))
  expect(layout().map((s) => s.pos.toArray())).toEqual(stocks.map((s) => s.pos.toArray()))
})
