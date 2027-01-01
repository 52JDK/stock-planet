import { afterEach, expect, it, vi } from 'vitest'
import { createTestSnapshot } from './fixtures'
import { buildUniverseFromSnapshot, syncUniverseFromSnapshot } from '../src/market/universe'
import { feedHealth, marketAge, readFeed } from '../src/market/feed'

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

it('refreshes heartbeat without replacing rows or advancing asOf', async () => {
  const heartbeatAt = '2027-01-01T04:00:00Z'
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json(full))
      .mockResolvedValueOnce(Response.json({ ...manifest, heartbeatAt })),
  )
  const prev = await readFeed('/api', signal)
  const current = await readFeed('/api', signal, prev)
  expect(current.markets).toBe(prev.markets)
  expect(current.asOf).toBe(prev.asOf)
  expect(current.heartbeatAt).toBe(heartbeatAt)
  expect(feedHealth(current, Date.parse(heartbeatAt)).error).toBeUndefined()
  expect(feedHealth(current, Date.parse(heartbeatAt) + 181000).error).toBe('heartbeat')
  expect(feedHealth(prev, Date.parse(heartbeatAt)).error).toBe('heartbeat')
})

it('rejects a single regressing market even if the global timestamp advances', async () => {
  const dated = (old: boolean) => ({
    CN: { count: 1, lastUpdated: old ? '2026-12-30T01:00:00Z' : manifest.asOf },
    US: { count: 1 },
  })
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ ...full, marketMeta: dated(false) }))
      .mockResolvedValueOnce(
        Response.json({ ...update, asOf: '2027-01-01T00:00:00Z', marketMeta: dated(true) }),
      ),
  )
  const prev = await readFeed('/api', signal)
  await expect(readFeed('/api', signal, prev)).rejects.toThrow('Older market: CN')
})

it('allows lunch, reopening grace and holidays but detects a missing close', () => {
  const data = createTestSnapshot()
  const meta = {
    count: 1,
    tier: 'major' as const,
    lastUpdated: '2027-01-04T03:28:00Z',
    lastError: null,
    tradingSince: '2027-01-04T05:00:00Z',
    sessionClose: '2027-01-04T07:00:00Z',
    refreshSeconds: 180,
  }
  data.marketMeta = { CN: meta }
  const check = (stamp: string, open = false) =>
    feedHealth({ ...data, openMarkets: open ? ['CN'] : [], heartbeatAt: stamp }, Date.parse(stamp))
  expect(check('2027-01-04T04:35:00Z').stale).toEqual([])
  expect(check('2027-01-04T05:05:00Z', true).stale).toEqual([])
  expect(check('2027-01-04T05:07:00Z', true).marketMeta.CN.lastError).toBe('overdue')
  expect(check('2027-01-04T07:08:00Z').stale).toEqual(['CN'])
  expect(meta.lastError).toBeNull()
  meta.lastUpdated = '2027-01-04T07:03:00Z'
  expect(check('2027-01-09T05:00:00Z').stale).toEqual([])
})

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
