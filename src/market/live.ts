import { messages, type Locale } from '../i18n'
import type { MarketIndex } from './types'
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
  retainedAt?: string
}

export interface MarketMetaEntry {
  source?: string
  tier: 'major' | 'developed' | 'regional'
  calendarUnknown?: boolean
  sessionDate?: string
  sessionClose?: string
  tradingSince?: string
  refreshSeconds?: number
  fxToUsd?: Record<string, number>
  nextOpen?: string
  retained?: number
  count: number
  lastUpdated: string | null
  lastError: string | null
}

export interface LiveSnapshot {
  heartbeatAt?: string
  source: string
  asOf: string
  rosterHash?: string
  populatedMarkets?: number
  totalMarkets?: number
  staleMarkets: string[]
  openMarkets?: string[]
  marketMeta?: Record<string, MarketMetaEntry>
  indices?: Record<string, MarketIndex>
  markets: Record<string, LiveQuote[]>
}

export interface FeedState {
  replayAt?: string
  heartbeatAt?: string
  marketMeta?: Record<string, MarketMetaEntry>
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

export function turnoverLabel(source?: string, locale: Locale = 'zh') {
  const t = messages[locale]
  if (source?.startsWith('yfinance')) return t.turnoverEst
  if (source?.includes('新浪港股')) return t.turnoverMixed
  return t.turnover
}

export const quoteApiBase = (import.meta.env.VITE_QUOTE_API_URL || 'http://127.0.0.1:8788').replace(
  /\/$/,
  '',
)

export const staticSnapshotUrl = (import.meta.env.VITE_SNAPSHOT_URL || './snapshot.json').trim()

export const useStaticSnapshot =
  Boolean(import.meta.env.VITE_SNAPSHOT_URL) ||
  (!import.meta.env.DEV && !import.meta.env.VITE_QUOTE_API_URL)

// Pages uses a static fallback snapshot and a separate API for on-demand details.
export const hasDetailsApi = !useStaticSnapshot || Boolean(import.meta.env.VITE_QUOTE_API_URL)

export const snapshotUrl = useStaticSnapshot ? staticSnapshotUrl : `${quoteApiBase}/api/snapshot`

export const applyLiveSnapshot = syncUniverseFromSnapshot
