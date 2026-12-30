import { syncUniverseFromSnapshot } from './universe'

export interface LiveQuote {
  code: string
  name: string
  price: number
  pct: number
  turnover: number
  marketCap?: number
  marketCapUsd?: number
  currency: string
  sector: string
  hq?: string
  hqLon?: number
  hqLat?: number
  missing?: boolean
}

export interface MarketMetaEntry {
  tier: 'major' | 'developed' | 'regional'
  count: number
  lastUpdated: string | null
  lastError: string | null
}

export interface LiveSnapshot {
  source: string
  asOf: string
  rosterHash?: string
  populatedMarkets?: number
  totalMarkets?: number
  staleMarkets: string[]
  openMarkets?: string[]
  marketMeta?: Record<string, MarketMetaEntry>
  markets: Record<string, LiveQuote[]>
}

export interface FeedState {
  status: 'loading' | 'live' | 'offline'
  source?: string
  asOf?: string
  stale?: string[]
  open?: string[]
  populatedMarkets?: number
  totalMarkets?: number
  total?: number
  error?: string
}

export const quoteApiBase = (
  import.meta.env.VITE_QUOTE_API_URL || 'http://127.0.0.1:8788'
).replace(/\/$/, '')

export const staticSnapshotUrl = (import.meta.env.VITE_SNAPSHOT_URL || './snapshot.json').trim()

export const useStaticSnapshot =
  Boolean(import.meta.env.VITE_SNAPSHOT_URL) ||
  (!import.meta.env.DEV && !import.meta.env.VITE_QUOTE_API_URL)

export const snapshotUrl = useStaticSnapshot ? staticSnapshotUrl : `${quoteApiBase}/api/snapshot`

export const applyLiveSnapshot = syncUniverseFromSnapshot
