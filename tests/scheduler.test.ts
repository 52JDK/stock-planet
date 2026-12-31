import { afterEach, expect, it, vi } from 'vitest'
import { check, dueMarket } from '../scheduler/worker'

const now = Date.parse('2026-12-31T06:40:00Z')
const ago = (minutes: number) => new Date(now - minutes * 60000).toISOString()
const meta = (age: number) => ({
  asOf: ago(1),
  openMarkets: [],
  marketMeta: {
    CN: { tier: 'major', lastUpdated: ago(age) },
    HK: { tier: 'major', lastUpdated: ago(1) },
  },
})
const env = { GITHUB_TOKEN: 'mock-only' }
const run = (age: number, status = 'completed') => ({ status, created_at: ago(age) })
const response = (age: number) =>
  new Response(JSON.stringify({ ...meta(age), indices: {}, markets: {} }).slice(0, -4), {
    status: 206,
  })

afterEach(() => vi.unstubAllGlobals())

it('uses the individual A-share timestamp even when the global snapshot is recent', () => {
  expect(dueMarket(meta(4), now)).toBeNull()
  expect(dueMarket(meta(8), now)).toBe('CN')
  expect(dueMarket(meta(210), Date.parse('2026-12-31T04:30:00Z'))).toBeNull()
})

it('makes no GitHub request for fresh data and never sends credentials to Pages', async () => {
  const request = vi.fn().mockResolvedValueOnce(response(1))
  vi.stubGlobal('fetch', request)
  expect(await check(now, env)).toBe('fresh')
  expect(request).toHaveBeenCalledTimes(1)
  expect(request.mock.calls[0][1].headers.Authorization).toBeUndefined()
})

it.each([
  ['busy', [run(20, 'in_progress')]],
  ['busy', [run(1, 'queued')]],
  ['cooldown', [run(5)]],
] as const)('skips a duplicate deployment (%s)', async (result, runs) => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(response(20))
    .mockResolvedValueOnce(Response.json({ workflow_runs: runs }))
  vi.stubGlobal('fetch', request)
  expect(await check(now, env)).toBe(result)
  expect(request).toHaveBeenCalledTimes(2)
})

it('triggers only the incremental main workflow for overdue data', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(response(20))
    .mockResolvedValueOnce(Response.json({ workflow_runs: [run(12)] }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', request)
  expect(await check(now, env)).toBe('dispatched:CN')
  const [url, options] = request.mock.calls[2]
  expect(url).toBe(
    'https://api.github.com/repos/52JDK/stock-planet/actions/workflows/deploy.yml/dispatches',
  )
  expect(options.method).toBe('POST')
  expect(JSON.parse(options.body)).toEqual({ ref: 'main', inputs: { force_all: false } })
})

it('backs off if Pages is unavailable and fails closed when workflow state is unknown', async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockResolvedValueOnce(Response.json({ workflow_runs: [run(22)] }))
    .mockResolvedValueOnce(response(20))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
  vi.stubGlobal('fetch', request)
  expect(await check(now, env)).toBe('cooldown')
  await expect(check(now, env)).rejects.toThrow('lookup HTTP 403')
  expect(request).toHaveBeenCalledTimes(4)
})
