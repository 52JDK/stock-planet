import { expect, it } from 'vitest'
import { marketBreadth } from '../src/market/summary'
import { compareStocks } from '../src/market/compare'
import type { Stock } from '../src/market/types'
const row = (key: string, pct: number, marketCap: number, sector = '科技') =>
  ({ key, pct, marketCap, sector, currency: 'USD' }) as Stock
function fixture() {
  const s = row('self', 7, 100)
  s.m = {
    stocks: [
      s,
      row('a', 2, 130),
      row('b', -1, 95),
      row('c', 9, 100, '能源'),
      { ...row('d', 8, 101), missing: true },
    ],
  } as Stock['m']
  return s
}
it('compares other quoted stocks within the sector and sorts by relative size', () => {
  const c = compareStocks(fixture())!
  expect(c.median).toBe(0.5)
  expect(c.peers.map((s) => s.key)).toEqual(['b', 'a'])
})
it('falls back to market without sector and excludes foreign currency from cap ranking', () => {
  const s = fixture()
  s.sector = ''
  s.m.stocks[3].currency = 'EUR'
  expect(compareStocks(s)).toMatchObject({
    sector: false,
    count: 3,
    median: 2,
    peers: [{ key: 'b' }, { key: 'a' }],
  })
  s.m.stocks = [s]
  expect(compareStocks(s)).toBeNull()
})

it('excludes old prices from breadth, movers and peer comparisons', () => {
  const s = fixture()
  const old = s.m.stocks[1]
  old.m = s.m
  old.retainedAt = '2026-12-30T02:30:00Z'
  expect(compareStocks(s)?.count).toBe(1)
  expect(compareStocks(old)).toBeNull()
  expect(marketBreadth([old, s.m.stocks[4]])).toEqual({
    rising: 0,
    falling: 0,
    flat: 0,
    leader: undefined,
    laggard: undefined,
  })
})
