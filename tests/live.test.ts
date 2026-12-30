import { describe, expect, it } from 'vitest'
import { createMockUniverse } from '../src/market/mock'
import { applyLiveSnapshot, type LiveSnapshot } from '../src/market/live'
import { searchTargets } from '../src/market/filters'

function snapshotFor(data: ReturnType<typeof createMockUniverse>): LiveSnapshot {
  return {
    source: 'test',
    asOf: '2026-12-30T03:50:00.000Z',
    staleMarkets: [],
    openMarkets: ['CN'],
    markets: Object.fromEntries(
      data.markets.map((market) => [
        market.id,
        market.stocks.map((_, index) => ({
          code: market.id === 'CN' && index === 0 ? '600519' : `${market.id}${index}`,
          name: `${market.id} 公司 ${index}`,
          price: 10 + index,
          pct: index % 2 ? 2.5 : -1.5,
          turnover: 3,
          currency: market.currency,
          sector: market.id === 'CN' ? (index === 0 ? '金融' : '科技') : 'Technology Services',
        })),
      ]),
    ),
  }
}

describe('免费行情快照映射', () => {
  it('将 36 个市场的真实代码、名称、报价和币种写入展示位', () => {
    const data = createMockUniverse(new Set(['CN-600519']))
    const result = applyLiveSnapshot(data, snapshotFor(data), new Set(['CN-600519']))
    expect(result).toEqual({ applied: true, total: 6053 })
    const cn = data.markets.find((market) => market.id === 'CN')!
    const moutai = cn.stocks.find((stock) => stock.code === '600519')!
    expect(moutai).toMatchObject({
      code: '600519',
      key: 'CN-600519',
      name: 'CN 公司 0',
      sector: '金融',
      currency: 'CNY',
      tier: 2,
      isLeader: true,
      live: true,
      missing: false,
      isWatch: true,
    })
    expect(cn.stocks.some((stock) => stock.pct === 2.5 && !stock.isWatch)).toBe(true)
    expect(cn.open).toBe(true)
    expect(data.markets.find((m) => m.id === 'US')?.open).toBe(false)
    expect(searchTargets(data, '金融')[0]).toMatchObject({ key: 'CN-600519' })
    expect(data.markets.every((market) => market.stocks.every((stock) => stock.live))).toBe(true)
  })

  it('A 股未命中代码的地标槽位优先分配成交额最高的标的，后续刷新保持槽位稳定与自选同步', () => {
    const data = createMockUniverse(new Set(['CN-600519']))
    const snapshot = snapshotFor(data)
    snapshot.markets.CN[100] = {
      code: '999999',
      name: '高成交龙头',
      price: 88,
      pct: 5.5,
      turnover: 260,
      currency: 'CNY',
      sector: '',
    }
    const first = applyLiveSnapshot(data, snapshot, new Set(['CN-600519']))
    expect(first.applied).toBe(true)
    const cn = data.markets.find((market) => market.id === 'CN')!
    const leaderSlot = cn.stocks.find((stock) => stock.code === '999999')!
    expect(leaderSlot.tier).toBe(2)
    expect(leaderSlot.isLeader).toBe(true)
    const initialIdx = leaderSlot.idx

    // Simulate user updating watchlist and a later refresh arriving in reversed order.
    const nextWatch = new Set(['CN-999999'])
    snapshot.markets.CN.reverse()
    const second = applyLiveSnapshot(data, snapshot, nextWatch)
    expect(second.applied).toBe(true)
    expect(cn.stocks.find((stock) => stock.code === '999999')?.idx).toBe(initialIdx)
    expect(leaderSlot.isWatch).toBe(true)
    expect(cn.stocks.find((stock) => stock.code === '600519')?.isWatch).toBe(false)
  })

  it('缺少任一市场的完整行情时拒绝混合更新', () => {
    const data = createMockUniverse()
    const snapshot = snapshotFor(data)
    snapshot.markets.US.pop()
    const before = data.markets[0].stocks[0].key
    expect(applyLiveSnapshot(data, snapshot, null).applied).toBe(false)
    expect(data.markets[0].stocks[0].key).toBe(before)
  })
})
