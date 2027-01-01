import type { LiveQuote, LiveSnapshot, MarketMetaEntry } from './live'

export type Event = [stamp: string, market: string]
export type WindowDays = 1 | -1 | 5 | 30

// Keep requests below two per second, including accelerated playback.
export function playbackStep(index: number, last: number, speed: number) {
  const stride = Math.max(1, Math.ceil(speed / 2))
  return { target: Math.min(index + stride, last), delay: (1200 * stride) / speed }
}

export function timeIndex(events: Event[], days: WindowDays, today = new Date()) {
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const end = days === -1 ? midnight.getTime() : Infinity
  midnight.setDate(midnight.getDate() - (days === -1 ? 1 : days - 1))
  const start = midnight.getTime()
  const times = new Set<string>()
  for (const [stamp] of events) {
    const t = Date.parse(stamp)
    if (t >= start && t < end) times.add(stamp)
  }
  return [...times].sort()
}

// The archive stores only time-dependent fields. Freeze the current roster,
// names and coordinates at entry, but never carry a live price into a gap.
type Sample = {
  market: string
  captured: string
  session: string | null
  source: string
  fields: string[]
  rows: [string, string, number, number, number, number, number][]
}
type Slice = { rows: LiveQuote[]; meta: MarketMetaEntry }
function materialize(base: LiveSnapshot, id: string, sample?: Sample): Slice {
  if (
    sample &&
    (sample.fields.join(',') !== 'code,currency,price,pct,turnover,marketCap,marketCapUsd' ||
      !sample.rows.length)
  )
    throw Error('Unsupported quote archive')
  const quotes = new Map(sample?.rows.map((row) => [row[0], row]))
  let count = 0
  const rows = base.markets[id].map((quote) => {
    const row = quotes.get(quote.code)
    if (!row)
      return {
        ...quote,
        retainedAt: undefined,
        missing: true,
        price: 0,
        pct: 0,
        turnover: 0,
        marketCap: 0,
        marketCapUsd: 0,
      }
    const [, currency, price, pct, turnover, marketCap, marketCapUsd] = row
    if (!currency || ![price, pct, turnover, marketCap, marketCapUsd].every(Number.isFinite))
      throw Error('Invalid sample')
    count++
    return {
      ...quote,
      retainedAt: undefined,
      missing: false,
      currency,
      price,
      pct,
      turnover,
      marketCap,
      marketCapUsd,
    }
  })
  const old = base.marketMeta?.[id]
  return {
    rows,
    meta: {
      count,
      tier: old?.tier ?? 'regional',
      fxToUsd: old?.fxToUsd,
      source: sample?.source,
      sessionDate: sample?.session ?? undefined,
      lastUpdated: sample?.captured ?? null,
      lastError: null,
    },
  }
}

async function read(url: string, signal: AbortSignal) {
  const r = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    cache: 'no-store',
  })
  if (!r.ok) throw Error('Archive unavailable')
  return r.json()
}

export async function openReplay(base: LiveSnapshot, url: string, signal: AbortSignal) {
  const { events } = (await read(url, signal)) as { events: Event[] }
  if (
    !Array.isArray(events) ||
    !events.every(([t, id]) => new Date(t).toISOString() === t && /^[A-Z]+$/.test(id))
  )
    throw Error('Invalid time index')
  const timeline = events.filter(([, id]) => base.markets[id]).sort(([a], [b]) => a.localeCompare(b))
  const cache = new Map<string, Slice>()
  let size = 0
  async function frame(at: string, signal: AbortSignal): Promise<LiveSnapshot> {
    const wanted = new Map<string, string>()
    for (const [t, id] of timeline) {
      if (t > at) break
      wanted.set(id, t)
    }
    if (![...wanted.values()].includes(at)) throw Error('Unknown capture')
    const slices = new Map<string, Slice>()
    const need: string[] = []
    for (const id of Object.keys(base.markets)) {
      const stamp = wanted.get(id)
      const key = id + stamp
      const cached = cache.get(key)
      if (cached) slices.set(id, cached)
      else if (stamp) need.push(id)
      else slices.set(id, materialize(base, id))
    }
    if (need.length) {
      const { samples } = (await read(
        url + '?' + new URLSearchParams({ at, markets: need.join(',') }),
        signal,
      )) as { samples: Sample[] }
      signal.throwIfAborted()
      for (const id of need) {
        const sample = samples.find((s) => s.market === id)
        if (!sample || sample.captured !== wanted.get(id)) throw Error('Archive has changed')
        slices.set(id, materialize(base, id, sample))
      }
    }
    // Keep recent rows for backward scrubbing. A frame is committed only once complete.
    const markets: LiveSnapshot['markets'] = {}
    const marketMeta: Record<string, MarketMetaEntry> = {}
    let populatedMarkets = 0
    for (const [id, slice] of slices) {
      const key = id + wanted.get(id)
      if (!cache.delete(key)) size += slice.rows.length
      cache.set(key, slice)
      markets[id] = slice.rows
      marketMeta[id] = slice.meta
      if (slice.meta.count) populatedMarkets++
    }
    for (const [key, value] of cache) {
      if (size <= 70000) break
      cache.delete(key)
      size -= value.rows.length
    }
    return {
      asOf: at,
      source: 'Stock Planet · Archive',
      markets,
      marketMeta,
      staleMarkets: [],
      openMarkets: [],
      populatedMarkets,
      totalMarkets: Object.keys(markets).length,
    }
  }
  return { timeline, frame }
}
