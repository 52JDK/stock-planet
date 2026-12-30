import { describe, expect, it } from 'vitest'
import { createMockUniverse, simulatePulse } from '../src/market/mock'
import { getNightLuminance, matchesSpotlight, searchTargets } from '../src/market/filters'
import { marketBreadth } from '../src/market/summary'
import { R } from '../src/engine/geo'

const data = createMockUniverse()
describe('市场快照基准', () => {
  it('在 36 个市场中保留 6,053 个唯一展示位与稳定的分布', () => {
    expect(data.markets).toHaveLength(36)
    expect(data.stocks).toHaveLength(6053)
    expect(new Set(data.stocks.map((s) => s.key)).size).toBe(data.stocks.length)
    expect(data.markets.map((m) => m.stocks.length)).toEqual(data.markets.map((m) => m.count))
    const breadth = marketBreadth(data.stocks)
    expect(breadth.rising + breadth.falling + breadth.flat).toBe(6053)
    expect(breadth.rising).toBeGreaterThan(0)
    expect(breadth.falling).toBeGreaterThan(0)
    expect(data.stocks.every((s, i) => s.idx === i && Math.abs(s.pos.length() - R - 0.055) < 1e-6)).toBe(
      true,
    )
  })
  it('搜索支持市场别名、代码大小写、中文和精确匹配优先', () => {
    expect(searchTargets(data, '港股')[0]).toMatchObject({ id: 'HK' })
    expect(searchTargets(data, 'A股')[0]).toMatchObject({ id: 'CN' })
    expect(searchTargets(data, '日股')[0]).toMatchObject({ id: 'JP' })
    expect(searchTargets(data, '美股')[0]).toMatchObject({ id: 'US' })
    expect(searchTargets(data, ' nvda ')[0]).toMatchObject({ key: 'US-NVDA' })
    expect(searchTargets(data, '贵州酱酒')[0]).toMatchObject({ key: 'CN-600519' })
    expect(searchTargets(data, '00700')[0]).toMatchObject({ key: 'HK-00700' })
    expect(searchTargets(data, '不存在的标的')).toEqual([])
  })
  it('持久化的空自选覆盖默认值，市场之间的自选相互独立', () => {
    expect(createMockUniverse(new Set()).stocks.some((s) => s.isWatch)).toBe(false)
    expect(
      createMockUniverse(new Set(['US-NVDA']))
        .stocks.filter((s) => s.isWatch)
        .map((s) => s.key),
    ).toEqual(['US-NVDA'])
  })
  it('选中个股的亮度优先于聚光灯过滤', () => {
    const s = data.stocks.find((s) => !s.isWatch)!
    const filter = { spotlight: 'watchlist', cnColors: true, selectedIdx: -1 } as const
    expect(matchesSpotlight(s, filter)).toBe(false)
    expect(getNightLuminance(s, filter)).toBe(0.06)
    expect(getNightLuminance(s, { ...filter, selectedIdx: s.idx })).toBe(1)
  })
  it('盘中异动不会重排节点或改变自选', () => {
    const sample = createMockUniverse().stocks.slice(0, 12)
    const before = sample.map((s) => [s.key, s.isWatch, ...s.pos.toArray()])
    simulatePulse(sample)
    expect(sample.map((s) => [s.key, s.isWatch, ...s.pos.toArray()])).toEqual(before)
    expect(sample.every((s) => Number.isFinite(s.netFlow) && s.pct >= -11 && s.pct <= 13)).toBe(true)
  })
  it('市场概览单列平盘，仅将上涨和下跌标的作为领涨领跌', () => {
    const [up, flat, down, smallerGain] = [3, 0, -4, 1].map((pct, i) => ({ ...data.stocks[i], pct }))
    expect(marketBreadth([up, flat, down, smallerGain])).toEqual({
      rising: 2,
      falling: 1,
      flat: 1,
      leader: up,
      laggard: down,
    })
    expect(marketBreadth([flat]).leader).toBeUndefined()
    expect(marketBreadth([flat]).laggard).toBeUndefined()
  })
})
