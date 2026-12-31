import type { LiveQuote, LiveSnapshot } from './live'

type Manifest = Omit<LiveSnapshot, 'markets'> & {
  revision: string
  versions: Record<string, string>
}

type VersionedSnapshot = LiveSnapshot & Manifest

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    cache: 'no-cache',
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json() as Promise<T>
}

// One initial download. Never apply a partial update if any changed market failed.
export async function readFeed(base: string, signal: AbortSignal, prev?: VersionedSnapshot) {
  const next = await read<Manifest & { markets?: LiveSnapshot['markets'] }>(
    base + (prev ? '/manifest.json' : '/snapshot.json'),
    signal,
  )
  if (!next.revision || !next.versions || !Number.isFinite(Date.parse(next.asOf))) {
    throw new Error('Invalid quote manifest')
  }
  if (prev?.revision === next.revision) return prev
  if (prev && Date.parse(next.asOf) < Date.parse(prev.asOf)) throw new Error('Older quote manifest')
  const entries = Object.entries(next.versions)
  if (
    !entries.length ||
    entries.length !== next.populatedMarkets ||
    (prev && Object.keys(prev.versions).some((id) => !next.versions[id]))
  ) {
    throw new Error('Incomplete quote manifest')
  }
  const markets: LiveSnapshot['markets'] = {}
  await Promise.all(
    entries.map(async ([id, version]) => {
      if (!/^[A-Z]+$/.test(id) || !/^[a-f0-9]{24}$/.test(version)) throw new Error('Bad market version')
      const rows = !prev
        ? next.markets?.[id]
        : prev.versions[id] === version
          ? prev.markets[id]
          : await read<LiveQuote[]>(`${base}/markets/${id}-${version}.json`, signal)
      if (!Array.isArray(rows) || !rows.length || rows.length !== next.marketMeta?.[id]?.count) {
        throw new Error(`Incomplete market: ${id}`)
      }
      markets[id] = rows
    }),
  )
  return { ...next, markets } as VersionedSnapshot
}

export function marketAge(time: string | null | undefined, locale: 'zh' | 'en', now = Date.now()) {
  if (!time || !Number.isFinite(Date.parse(time))) return ''
  const minutes = Math.max(0, Math.floor((now - Date.parse(time)) / 60000))
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  if (minutes < 1) return locale === 'zh' ? '刚刚' : 'just now'
  if (minutes < 60) return relative.format(-minutes, 'minute')
  if (minutes < 1440) return relative.format(-Math.floor(minutes / 60), 'hour')
  return relative.format(-Math.floor(minutes / 1440), 'day')
}
