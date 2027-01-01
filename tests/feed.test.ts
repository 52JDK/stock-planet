import { afterEach, expect, it, vi } from 'vitest'
import { createTestSnapshot } from './fixtures'
import { buildUniverseFromSnapshot, syncUniverseFromSnapshot } from '../src/market/universe'
import { marketAge, readFeed } from '../src/market/feed'

const signal = new AbortController().signal
const quotes = [{ code: 'stock', price: 3 }]
const cn = 'a'.repeat(24)
const us = 'b'.repeat(24)
const next = 'c'.repeat(24)
const manifest = {
  asOf: '2026-12-31T07:30:00Z',
  revision: '1',
  marketMeta: { CN: { count: 1 }, US: { count: 1 } },
  populatedMarkets: 2,
  versions: { CN: cn, US: us },
}
const full = { ...manifest, markets: { CN: quotes, US: quotes } }
const update = { ...manifest, revision: '2', versions: { CN: next, US: us } }

afterEach(() => vi.unstubAllGlobals())

it('fetches once, skips unchanged data and replaces only the changed market', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(full))
    .mockResolvedValueOnce(Response.json(manifest))
    .mockResolvedValueOnce(Response.json(update))
    .mockResolvedValueOnce(Response.json([{ code: 'stock', price: 10 }]))
  vi.stubGlobal('fetch', request)
  const prev = await readFeed('/api', signal)
  expect(await readFeed('/api', signal, prev)).toBe(prev)
  const result = await readFeed('/api', signal, prev)
  expect(result.markets.US).toBe(prev.markets.US)
  expect(result.markets.CN[0].price).toBe(10)
  expect(request.mock.calls.map((c) => c[0])).toEqual([
    '/api/snapshot.json',
    '/api/manifest.json',
    '/api/manifest.json',
    `/api/markets/CN-${next}.json`,
  ])
})

it('rejects incomplete revisions without modifying prior data', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(full))
      .mockResolvedValueOnce(Response.json(update))
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json({ ...update, versions: { CN: next } })),
  )
  const prev = await readFeed('/api', signal)
  await expect(readFeed('/api', signal, prev)).rejects.toThrow('Incomplete market')
  await expect(readFeed('/api', signal, prev)).rejects.toThrow('Incomplete quote manifest')
  expect(prev.markets.CN).toEqual(quotes)
})

it('reports time since last refresh and handles unpopulated markets', () => {
  expect(marketAge(manifest.asOf, 'zh', Date.parse(manifest.asOf) + 300000)).toContain('5')
  expect(marketAge(null, 'zh')).toBe('')
})

it('updates market status without rereading unchanged market rows', () => {
  const prev = createTestSnapshot()
  const data = buildUniverseFromSnapshot(prev)
  const next = {
    ...prev,
    openMarkets: [],
    markets: { ...prev.markets, US: prev.markets.US.map((q) => ({ ...q, price: 22 })) },
  }
  const price = vi.spyOn(prev.markets.CN, 'map')
  const result = syncUniverseFromSnapshot(data, next, null, true, prev)
  expect(result.rebuilt).toBe(false)
  expect(price).not.toHaveBeenCalled()
  expect(data.markets.find((m) => m.id === 'CN')?.open).toBe(false)
  expect(data.stocks.find((s) => s.key === 'US-AAPL')?.price).toBe(22)
})
