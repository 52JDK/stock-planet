import type { Universe } from './types'

export interface LiveQuote {
  code: string
  name: string
  price: number
  pct: number
  turnover: number
  currency: string
  sector: string
  missing?: boolean
}

export interface LiveSnapshot {
  source: string
  asOf: string
  staleMarkets: string[]
  openMarkets?: string[]
  markets: Record<string, LiveQuote[]>
}

export interface FeedState {
  status: 'loading' | 'live' | 'offline'
  source?: string
  asOf?: string
  stale?: string[]
  open?: string[]
  total?: number
  error?: string
}

export const quoteApiBase = (
  import.meta.env.VITE_QUOTE_API_URL || 'http://127.0.0.1:8788'
).replace(/\/$/, '')

function assignQuotes(marketId: string, stocks: Universe['stocks'], quotes: LiveQuote[]) {
  const paired = new Array<LiveQuote | undefined>(stocks.length)
  const used = new Set<number>()
  const byCode = new Map<string, number>()
  quotes.forEach((quote, index) => {
    if (!byCode.has(quote.code)) byCode.set(quote.code, index)
  })
  // Preserve existing code-to-slot assignments so landmarks keep their sector
  // positions and refreshes do not reshuffle selected stocks.
  stocks.forEach((stock, slot) => {
    const match = byCode.get(stock.code)
    if (match === undefined || used.has(match)) return
    paired[slot] = quotes[match]
    used.add(match)
  })
  const remaining: LiveQuote[] = []
  quotes.forEach((quote, index) => {
    if (!used.has(index)) remaining.push(quote)
  })
  if (marketId === 'CN' && remaining.length > 1) {
    // Fill any unmatched CN landmark slots with the most actively traded names
    // rather than whichever stocks happen to have the lowest 6-digit codes.
    const landmarkSlots: number[] = []
    stocks.forEach((stock, slot) => {
      if (!paired[slot] && stock.tier === 2) landmarkSlots.push(slot)
    })
    if (landmarkSlots.length) {
      const ranked = remaining
        .map((quote, index) => ({ quote, index }))
        .sort((a, b) => b.quote.turnover - a.quote.turnover || a.quote.code.localeCompare(b.quote.code))
      const picked = new Set<number>()
      landmarkSlots.forEach((slot, i) => {
        const entry = ranked[i]
        if (!entry) return
        paired[slot] = entry.quote
        picked.add(entry.index)
      })
      let cursor = 0
      stocks.forEach((_, slot) => {
        if (paired[slot]) return
        while (picked.has(cursor)) cursor++
        paired[slot] = remaining[cursor++]
      })
      return paired as LiveQuote[]
    }
  }
  let cursor = 0
  stocks.forEach((_, slot) => {
    if (!paired[slot]) paired[slot] = remaining[cursor++]
  })
  return paired as LiveQuote[]
}

export function applyLiveSnapshot(
  data: Universe,
  snapshot: LiveSnapshot,
  savedWatch: Set<string> | null,
) {
  const defaultWatch = savedWatch ? null : new Set(data.stocks.filter((s) => s.isWatch).map((s) => s.key))
  for (const market of data.markets) {
    const quotes = snapshot.markets[market.id]
    if (!quotes || quotes.length !== market.stocks.length)
      return { applied: false as const, reason: `${market.name} 行情数量不匹配` }
  }
  let total = 0
  for (const market of data.markets) {
    const ordered = assignQuotes(market.id, market.stocks, snapshot.markets[market.id])
    market.stocks.forEach((stock, index) => {
      const quote = ordered[index]
      stock.code = quote.code
      stock.key = `${market.id}-${quote.code}`
      stock.name = quote.name
      stock.price = quote.price
      stock.pct = quote.pct
      stock.turnover = quote.turnover
      stock.currency = quote.currency
      stock.sector = quote.sector
      stock.netFlow = 0
      stock.live = true
      stock.missing = Boolean(quote.missing)
      stock.isLeader = stock.tier === 2
      stock.isWatch = savedWatch ? savedWatch.has(stock.key) : defaultWatch!.has(stock.key)
    })
    market.count = market.stocks.length
    market.open = !!snapshot.openMarkets?.includes(market.id)
    total += market.stocks.length
  }
  return { applied: true as const, total }
}
