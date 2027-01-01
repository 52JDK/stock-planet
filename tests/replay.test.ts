import { afterEach, expect, it, vi } from 'vitest'
import { openReplay, timeIndex, playbackStep, type Event } from '../src/market/replay'
import { buildUniverseFromSnapshot, syncUniverseFromSnapshot } from '../src/market/universe'
import { marketBreadth } from '../src/market/summary'
import { createTestSnapshot } from './fixtures'

const first = '2027-01-04T02:00:00.000Z'
const middle = '2027-01-04T02:01:00.000Z'
const last = '2027-01-04T02:03:00.000Z'
const events: Event[] = [
  [first, 'CN'],
  [middle, 'US'],
  [last, 'CN'],
]
const signal = new AbortController().signal
const sample = (market: string, captured: string, pct: number) => ({
  market,
  captured,
  session: '2027-01-04',
  source: 'test',
  fields: ['code', 'currency', 'price', 'pct', 'turnover', 'marketCap', 'marketCapUsd'],
  rows: [
    [market === 'CN' ? '300308' : 'AAPL', market === 'CN' ? 'CNY' : 'USD', 100, pct, 3, 100000, 12000],
  ],
})
const response = (...samples: ReturnType<typeof sample>[]) => Response.json({ samples })
afterEach(() => vi.unstubAllGlobals())

it('keeps the roster and selection stable, never borrows a later quote and restores live data', async () => {
  const base = createTestSnapshot()
  const data = buildUniverseFromSnapshot(base)
  const selected = data.stocks.find((s) => s.code === '300308')!
  const old = selected.price
  const get = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ events }))
    .mockResolvedValueOnce(response(sample('CN', first, 3)))
    .mockResolvedValueOnce(response(sample('US', middle, -2)))
    .mockResolvedValueOnce(response(sample('CN', last, -1)))
  vi.stubGlobal('fetch', get)
  const replay = await openReplay(base, '/api/replay', signal)
  const a = await replay.frame(first, signal)
  expect(a.indices).toBeUndefined()
  expect(a.marketMeta?.US.lastUpdated).toBeNull()
  expect(a.markets.US.find((s) => s.code === 'AAPL')).toMatchObject({ price: 0, missing: true })
  expect(syncUniverseFromSnapshot(data, a, null).rebuilt).toBe(false)
  expect(marketBreadth(data.stocks)).toMatchObject({ rising: 1, falling: 0, flat: 0 })
  expect(selected.price).toBe(100)
  expect(data.markets.find((m) => m.id === 'US')?.count).toBe(0)
  const b = await replay.frame(middle, signal)
  expect(b.markets.CN).toBe(a.markets.CN)
  expect(get.mock.calls[2][0]).toContain('markets=US')
  const c = await replay.frame(last, signal)
  expect(c.markets.US).toBe(b.markets.US)
  expect(c.marketMeta?.US.lastUpdated).toBe(middle)
  syncUniverseFromSnapshot(data, c, null, true, a)
  expect(selected.pct).toBe(-1)
  expect(marketBreadth(data.stocks)).toMatchObject({ rising: 0, falling: 2 })
  expect((await replay.frame(first, signal)).markets.CN).toBe(a.markets.CN)
  expect(get).toHaveBeenCalledTimes(4)
  syncUniverseFromSnapshot(data, base, null)
  expect(selected.price).toBe(old)
  expect(data.stocks.find((s) => s.code === '300308')).toBe(selected)
})

it('rejects mismatched times and incomplete frames atomically', async () => {
  const get = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ events }))
    .mockResolvedValueOnce(response(sample('CN', last, 3)))
    .mockResolvedValueOnce(response(sample('CN', first, 3)))
  vi.stubGlobal('fetch', get)
  const archive = await openReplay(createTestSnapshot(), '/api/replay', signal)
  await expect(archive.frame(first, signal)).rejects.toThrow('changed')
  await expect(archive.frame(middle, signal)).rejects.toThrow('changed')
  await expect(archive.frame('bad', signal)).rejects.toThrow('Unknown')
  expect(get).toHaveBeenCalledTimes(3)
})

it('groups concurrent samples and uses local calendar boundaries', () => {
  const now = new Date(2027, 0, 4, 12)
  const today = new Date(2027, 0, 4).toISOString()
  const yesterday = new Date(2027, 0, 3, 23, 59).toISOString()
  const archive: Event[] = [
    [yesterday, 'US'],
    [today, 'HK'],
    [today, 'CN'],
  ]
  expect(timeIndex(archive, 1, now)).toEqual([today])
  expect(timeIndex(archive, -1, now)).toEqual([yesterday])
  expect(timeIndex(archive, 5, now)).toEqual([yesterday, today])
  expect(timeIndex(archive, 30, new Date(2027, 1, 4))).toEqual([])
})

it('limits request rate and lands on the last frame at high speed', () => {
  expect(playbackStep(1, 20, 1)).toEqual({ target: 2, delay: 1200 })
  expect(playbackStep(1, 20, 10)).toEqual({ target: 6, delay: 600 })
  expect(playbackStep(17, 20, 10).target).toBe(20)
})
