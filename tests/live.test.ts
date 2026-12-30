import { describe, expect, it } from 'vitest'
import { createEmptyUniverse } from '../src/market/universe'
import { applyLiveSnapshot } from '../src/market/live'
import { searchTargets } from '../src/market/filters'
import { createTestSnapshot } from './fixtures'

describe('真实行情快照入库与动态宇宙构建', () => {
  it('空宇宙不包含任何 mock 股票，接入快照后动态构建全市场与真实行业', () => {
    const data = createEmptyUniverse()
    expect(data.markets).toHaveLength(36)
    expect(data.stocks).toHaveLength(0)

    const snapshot = createTestSnapshot()
    const result = applyLiveSnapshot(data, snapshot, new Set(['CN-600519']))
    expect(result.applied).toBe(true)
    expect(result.rebuilt).toBe(true)
    expect(result.total).toBeGreaterThan(400)

    const cn = data.markets.find((market) => market.id === 'CN')!
    const moutai = cn.stocks.find((stock) => stock.code === '600519')!
    expect(moutai).toMatchObject({
      code: '600519',
      key: 'CN-600519',
      name: '贵州茅台',
      currency: 'CNY',
      tier: 2,
      isLeader: true,
      live: true,
      isWatch: true,
    })
    expect(cn.open).toBe(true)

    const us = data.markets.find((market) => market.id === 'US')!
    const nvda = us.stocks.find((stock) => stock.code === 'NVDA')!
    expect(us.open).toBe(false)
    expect(nvda.sector).toBe('科技')
    expect(nvda.c.name).toBe('科技与芯片')
    expect(searchTargets(data, '科技').some((t) => 'key' in t && t.key === 'US-NVDA')).toBe(true)
  })

  it('同股票池刷新走原地更新不重建，扩容新市场时触发重建并保留自选', () => {
    const data = createEmptyUniverse()
    const partial = createTestSnapshot()
    const jpQuotes = partial.markets.JP
    delete partial.markets.JP

    const first = applyLiveSnapshot(data, partial, new Set(['US-NVDA']))
    expect(first.rebuilt).toBe(true)
    expect(data.markets.find((m) => m.id === 'JP')?.count).toBe(0)
    const nvdaBefore = data.stocks.find((s) => s.key === 'US-NVDA')!

    // Same roster, price updated -> in-place update without rebuild
    partial.markets.US[0] = { ...partial.markets.US[0], price: 199.5, pct: 9.2 }
    const second = applyLiveSnapshot(data, partial, new Set(['US-NVDA', 'CN-600519']))
    expect(second.rebuilt).toBe(false)
    expect(nvdaBefore.price).toBe(199.5)
    expect(data.stocks.find((s) => s.key === 'CN-600519')?.isWatch).toBe(true)

    // Idle sync populates JP -> triggers rebuild with JP stocks added
    partial.markets.JP = jpQuotes
    const third = applyLiveSnapshot(data, partial, new Set(['US-NVDA', 'CN-600519']))
    expect(third.rebuilt).toBe(true)
    expect(data.markets.find((m) => m.id === 'JP')?.count).toBe(jpQuotes.length)
    expect(data.stocks.find((s) => s.key === 'US-NVDA')?.isWatch).toBe(true)
  })
})
