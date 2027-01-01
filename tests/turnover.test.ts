import { expect, it } from 'vitest'
import { createTestSnapshot } from './fixtures'
import { matchesSpotlight } from '../src/market/filters'
import { buildUniverseFromSnapshot, syncUniverseFromSnapshot } from '../src/market/universe'

const active = { spotlight: 'inflow', cnColors: true, selectedIdx: -1 } as const
it('ranks each market separately and recomputes on an incremental update', () => {
  const snapshot = createTestSnapshot()
  for (const [id, scale] of [
    ['GB', 0.001],
    ['JP', 500],
  ] as const) {
    snapshot.markets[id].forEach((q, i) => (q.turnover = (i + 1) * scale))
  }
  const data = buildUniverseFromSnapshot(snapshot)
  const hits = (id: string) =>
    data.stocks
      .filter((s) => s.m.id === id && matchesSpotlight(s, active))
      .map((s) => s.code)
      .sort()
  expect(hits('JP')).toEqual(['JP0010', 'JP0011'])
  expect(hits('GB')).toEqual(['GB0010', 'GB0011'])
  const GB = snapshot.markets.GB.map((q, i) => ({
    ...q,
    turnover: i === 0 ? NaN : i === 1 ? 0 : q.turnover,
    missing: i === 10,
    retainedAt: i === 11 ? snapshot.asOf : undefined,
    pct: 10,
  }))
  syncUniverseFromSnapshot(
    data,
    { ...snapshot, markets: { ...snapshot.markets, GB } },
    null,
    true,
    snapshot,
  )
  expect(hits('GB')).toEqual(['GB0009'])
  const old = data.stocks.find((s) => s.key === 'GB-GB0011')!
  expect(matchesSpotlight(old, { ...active, spotlight: 'surge' })).toBe(false)
  expect(hits('JP')).toEqual(['JP0010', 'JP0011'])
})

it('normalizes currencies within mixed markets and resolves ties by code', () => {
  const snapshot = createTestSnapshot()
  const row = snapshot.markets.ME[0]
  snapshot.markets.ME = [
    { ...row, code: 'A', turnover: 101, currency: 'SAR' },
    { ...row, code: 'C', turnover: 100, currency: 'AED' },
    { ...row, code: 'B', turnover: 100, currency: 'AED' },
  ]
  snapshot.marketMeta = {
    ME: {
      count: 3,
      tier: 'regional',
      lastUpdated: snapshot.asOf,
      lastError: null,
      fxToUsd: { SAR: 0.267, AED: 0.272 },
    },
  }
  const data = buildUniverseFromSnapshot(snapshot)
  expect(
    data.stocks.filter((s) => s.m.id === 'ME' && matchesSpotlight(s, active)).map((s) => s.code),
  ).toEqual(['B'])
})
