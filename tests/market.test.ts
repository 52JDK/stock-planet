import { describe, expect, it } from 'vitest'
import { createTestUniverse } from './fixtures'
import { getNightLuminance, matchesSpotlight, searchTargets } from '../src/market/filters'
import { marketBreadth } from '../src/market/summary'
import { R } from '../src/engine/geo'

const data = createTestUniverse()
describe('真实市场快照基准', () => {
  it('在 36 个市场中保持唯一键、合法球面坐标与一致的市场计数', () => {
    expect(data.markets).toHaveLength(36)
    expect(data.stocks.length).toBeGreaterThan(0)
    expect(new Set(data.stocks.map((s) => s.key)).size).toBe(data.stocks.length)
    expect(data.markets.map((m) => m.stocks.length)).toEqual(data.markets.map((m) => m.count))
    const breadth = marketBreadth(data.stocks)
    expect(breadth.rising + breadth.falling + breadth.flat).toBe(data.stocks.length)
    expect(breadth.rising).toBeGreaterThan(0)
    expect(breadth.falling).toBeGreaterThan(0)
    expect(
      data.stocks.every((s, i) => s.idx === i && Math.abs(s.pos.length() - R - 0.055) < 1e-6),
    ).toBe(true)
  })
  it('搜索支持市场别名、代码大小写、中文和精确匹配优先', () => {
    expect(searchTargets(data, '港股')[0]).toMatchObject({ id: 'HK' })
    expect(searchTargets(data, 'A股')[0]).toMatchObject({ id: 'CN' })
    expect(searchTargets(data, '日股')[0]).toMatchObject({ id: 'JP' })
    expect(searchTargets(data, '美股')[0]).toMatchObject({ id: 'US' })
    expect(searchTargets(data, ' nvda ')[0]).toMatchObject({ key: 'US-NVDA' })
    expect(searchTargets(data, '贵州茅台')[0]).toMatchObject({ key: 'CN-600519' })
    expect(searchTargets(data, '0700.hk')[0]).toMatchObject({ key: 'HK-0700.HK' })
    expect(searchTargets(data, '不存在的标的')).toEqual([])
  })
  it('持久化的空自选覆盖默认值，市场之间的自选相互独立', () => {
    expect(createTestUniverse(new Set()).stocks.some((s) => s.isWatch)).toBe(false)
    expect(
      createTestUniverse(new Set(['US-NVDA']))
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
