import { MARKET_SPECS, buildUniverseFromSnapshot } from '../src/market/universe'
import type { LiveQuote, LiveSnapshot } from '../src/market/live'

export function createTestSnapshot(overrides?: Partial<Record<string, LiveQuote[]>>): LiveSnapshot {
  const markets: Record<string, LiveQuote[]> = {}
  for (const spec of MARKET_SPECS) {
    if (overrides?.[spec.id]) {
      markets[spec.id] = overrides[spec.id]!
      continue
    }
    const count = spec.id === 'CN' ? 80 : spec.id === 'US' ? 40 : spec.id === 'HK' ? 30 : 12
    const rows: LiveQuote[] = []
    if (spec.id === 'CN') {
      rows.push(
        { code: '300308', name: '中际旭创', price: 150, pct: 8.5, turnover: 118.4, marketCap: 1.8e11, marketCapUsd: 2.5e10, currency: 'CNY', sector: '', hq: '山东·烟台', hqLon: 121.45, hqLat: 37.46 },
        { code: '600519', name: '贵州茅台', price: 1520, pct: 1.28, turnover: 82.4, marketCap: 1.96e12, marketCapUsd: 2.7e11, currency: 'CNY', sector: '', hq: '贵州·仁怀', hqLon: 106.41, hqLat: 27.81 },
        { code: '300750', name: '宁德时代', price: 245, pct: 4.65, turnover: 104.6, marketCap: 1.1e12, marketCapUsd: 1.5e11, currency: 'CNY', sector: '', hq: '福建·宁德', hqLon: 119.55, hqLat: 26.67 },
        { code: '600036', name: '招商银行', price: 38.2, pct: -1.14, turnover: 76.4, marketCap: 9.5e11, marketCapUsd: 1.3e11, currency: 'CNY', sector: '', hq: '广东·深圳', hqLon: 114.06, hqLat: 22.54 },
      )
    } else if (spec.id === 'US') {
      rows.push(
        { code: 'NVDA', name: 'NVIDIA Corporation', price: 185, pct: 6.8, turnover: 240, marketCap: 4.5e12, marketCapUsd: 4.5e12, currency: 'USD', sector: 'Technology', hq: '加州·圣克拉拉', hqLon: -121.96, hqLat: 37.35 },
        { code: 'AAPL', name: 'Apple Inc.', price: 343.4, pct: -0.1, turnover: 71, marketCap: 5.1e12, marketCapUsd: 5.1e12, currency: 'USD', sector: 'Technology', hq: '加州·库比蒂诺', hqLon: -122.03, hqLat: 37.32 },
        { code: 'JPM', name: 'JPMorgan Chase', price: 268, pct: -1.5, turnover: 35, marketCap: 7.5e11, marketCapUsd: 7.5e11, currency: 'USD', sector: 'Financial Services', hq: '纽约', hqLon: -73.98, hqLat: 40.76 },
      )
    } else if (spec.id === 'HK') {
      rows.push(
        { code: '0700.HK', name: '腾讯控股', price: 354, pct: 1.67, turnover: 45.12, marketCap: 3.3e12, marketCapUsd: 4.2e11, currency: 'HKD', sector: 'Communication Services' },
      )
    }
    while (rows.length < count) {
      const i = rows.length
      rows.push({
        code: `${spec.id}${String(i).padStart(4, '0')}`,
        name: `${spec.name} 标的 ${i}`,
        price: 12 + i,
        pct: i % 3 === 0 ? 2.4 : i % 3 === 1 ? -1.8 : 0,
        turnover: Number((10 + (i % 20)).toFixed(2)),
        marketCap: (count - i) * 1e9,
        currency: spec.currency,
        sector: i % 2 === 0 ? 'Technology' : 'Financial Services',
      })
    }
    markets[spec.id] = rows
  }
  return {
    source: 'SQLite test fixture',
    asOf: '2026-12-30T06:30:00.000Z',
    populatedMarkets: MARKET_SPECS.length,
    totalMarkets: MARKET_SPECS.length,
    staleMarkets: [],
    openMarkets: ['CN', 'HK'],
    markets,
  }
}

export function createTestUniverse(savedWatch: Set<string> | null = null) {
  return buildUniverseFromSnapshot(createTestSnapshot(), savedWatch)
}
