import { spaceSectorDots } from './sectorSpacing'
import { placeHeadquarters } from './headquarters'
import { R, basis, ground, hash, ll } from '../engine/geo'
import type { City, Market, Stock, Universe } from './types'
import type { LiveQuote, LiveSnapshot } from './live'

const { sin, cos, PI, min, max, sqrt } = Math

export const SECTOR_ZH: Record<string, string> = {
  Technology: '科技',
  'Communication Services': '通信传媒',
  'Financial Services': '金融',
  Healthcare: '医疗健康',
  'Consumer Cyclical': '可选消费',
  'Consumer Defensive': '必选消费',
  Industrials: '工业制造',
  Energy: '能源',
  'Basic Materials': '周期资源',
  Utilities: '公用事业',
  'Real Estate': '房地产',
}

const CN_LAYOUT = [
  { id: 'ai', name: 'AI 算力都会', gx: -18, gz: -12, spread: 8.8 },
  { id: 'semi', name: '半导体湾区', gx: -1, gz: -17, spread: 9.2 },
  { id: 'ev', name: '新能源走廊', gx: 17, gz: -11, spread: 8.5 },
  { id: 'mfg', name: '高端制造带', gx: 23, gz: 4, spread: 8.0 },
  { id: 'finance', name: '大金融中心', gx: -22, gz: 5, spread: 8.6 },
  { id: 'med', name: '创新医药谷', gx: -7, gz: 2, spread: 8.2 },
  { id: 'consume', name: '高端消费圈', gx: 9, gz: 6, spread: 8.4 },
  { id: 'res', name: '周期资源带', gx: -1, gz: 15, spread: 8.2 },
] as const

const US_NAMES = [
  '科技与芯片',
  '通信与传媒',
  '消费与零售',
  '工业与制造',
  '华尔街金融',
  '医疗与健康',
  '能源与公用',
] as const

const DEFAULT_NAMES = ['科技与医药', '金融与消费', '工业与能源'] as const

const GEO_HUBS: Record<string, readonly (readonly [string, number, number])[]> = {
  CN: [
    ['北京', 116.41, 39.9],
    ['上海', 121.47, 31.23],
    ['深圳', 114.06, 22.54],
    ['杭州', 120.15, 30.27],
    ['广州', 113.26, 23.13],
    ['苏州', 120.58, 31.3],
    ['成都', 104.07, 30.67],
    ['武汉', 114.3, 30.59],
    ['西安', 108.94, 34.34],
    ['南京', 118.8, 32.06],
    ['贵州', 106.41, 27.81],
    ['宁德', 119.55, 26.67],
    ['长沙', 112.94, 28.23],
    ['合肥', 117.23, 31.82],
    ['青岛', 120.38, 36.07],
    ['沈阳', 123.43, 41.8],
    ['乌鲁木齐', 87.62, 43.82],
  ],
  US: [
    ['硅谷', -122.05, 37.38],
    ['纽约', -74.0, 40.72],
    ['西雅图', -122.33, 47.61],
    ['奥斯汀', -97.74, 30.27],
    ['休斯顿', -95.37, 29.76],
    ['芝加哥', -87.63, 41.88],
    ['波士顿', -71.06, 42.36],
    ['洛杉矶', -118.24, 34.05],
    ['亚特兰大', -84.39, 33.75],
    ['夏洛特', -80.84, 35.23],
    ['丹佛', -104.99, 39.74],
    ['奥马哈', -95.97, 41.26],
  ],
  JP: [
    ['东京', 139.76, 35.68],
    ['大阪', 135.5, 34.73],
    ['名古屋', 137.16, 35.08],
  ],
  DE: [
    ['慕尼黑', 11.58, 48.14],
    ['法兰克福', 8.68, 50.11],
    ['斯图加特', 9.24, 48.78],
  ],
  EU: [
    ['巴黎', 2.31, 48.87],
    ['阿姆斯特丹', 4.9, 52.37],
    ['马德里', -3.7, 40.42],
  ],
  IN: [
    ['孟买', 72.83, 18.96],
    ['班加罗尔', 77.66, 12.91],
    ['新德里', 77.21, 28.53],
  ],
  AU: [
    ['悉尼', 151.21, -33.87],
    ['墨尔本', 144.96, -37.82],
    ['珀斯', 115.86, -31.95],
  ],
  CA: [
    ['多伦多', -79.38, 43.65],
    ['蒙特利尔', -73.57, 45.5],
    ['卡尔加里', -114.07, 51.05],
  ],
}

const CN_SECTOR_HINTS: Record<string, number> = {
  '300308': 0,
  '688256': 0,
  '601138': 0,
  '688981': 1,
  '688012': 1,
  '002371': 1,
  '300750': 2,
  '300274': 2,
  '002475': 3,
  '600031': 3,
  '300059': 4,
  '600036': 4,
  '601318': 4,
  '601398': 4,
  '688235': 5,
  '600276': 5,
  '600519': 6,
  '000333': 6,
  '000858': 6,
  '601899': 7,
  '601088': 7,
}

const DEFAULT_WATCH_KEYS = new Set([
  'CN-300750',
  'CN-600519',
  'CN-688981',
  'US-NVDA',
  'US-AAPL',
  'HK-0700.HK',
])

export function toggleWatchKey(saved: Set<string> | null, key: string) {
  const keys = new Set(saved ?? DEFAULT_WATCH_KEYS)
  if (keys.has(key)) keys.delete(key)
  else keys.add(key)
  return keys
}

interface MarketSpec {
  id: string
  name: string
  x: number
  y: number
  scale: number
  currency: string
  tier: 'major' | 'developed' | 'regional'
  landmarkLimit: number
  clusters: readonly string[]
}

export const MARKET_SPECS: readonly MarketSpec[] = [
  { id: 'CN', name: '中国 A 股', x: 108, y: 34, scale: 1, currency: 'CNY', tier: 'major', landmarkLimit: 18, clusters: CN_LAYOUT.map((c) => c.name) },
  { id: 'US', name: '美国', x: -99, y: 38, scale: 1, currency: 'USD', tier: 'major', landmarkLimit: 18, clusters: US_NAMES },
  { id: 'HK', name: '中国香港', x: 114.17, y: 22.3, scale: 0.095, currency: 'HKD', tier: 'major', landmarkLimit: 8, clusters: DEFAULT_NAMES },
  { id: 'JP', name: '日本', x: 138, y: 36, scale: 0.34, currency: 'JPY', tier: 'developed', landmarkLimit: 6, clusters: DEFAULT_NAMES },
  { id: 'KR', name: '韩国', x: 127.5, y: 36, scale: 0.16, currency: 'KRW', tier: 'developed', landmarkLimit: 5, clusters: DEFAULT_NAMES },
  { id: 'TW', name: '中国台湾', x: 120.9, y: 23.7, scale: 0.12, currency: 'TWD', tier: 'developed', landmarkLimit: 5, clusters: DEFAULT_NAMES },
  { id: 'GB', name: '英国', x: -2, y: 52.6, scale: 0.21, currency: 'GBP', tier: 'developed', landmarkLimit: 5, clusters: DEFAULT_NAMES },
  { id: 'EU', name: '泛欧', x: 2.35, y: 48.85, scale: 0.22, currency: 'EUR', tier: 'developed', landmarkLimit: 6, clusters: DEFAULT_NAMES },
  { id: 'DE', name: '德国', x: 10.3, y: 51.4, scale: 0.22, currency: 'EUR', tier: 'developed', landmarkLimit: 5, clusters: DEFAULT_NAMES },
  { id: 'CH', name: '瑞士', x: 8.3, y: 46.9, scale: 0.11, currency: 'CHF', tier: 'developed', landmarkLimit: 4, clusters: DEFAULT_NAMES },
  { id: 'ME', name: '中东', x: 47, y: 25, scale: 0.36, currency: 'SAR', tier: 'regional', landmarkLimit: 4, clusters: DEFAULT_NAMES },
  { id: 'IN', name: '印度', x: 77, y: 21, scale: 0.55, currency: 'INR', tier: 'developed', landmarkLimit: 6, clusters: DEFAULT_NAMES },
  { id: 'SG', name: '新加坡', x: 103.82, y: 1.35, scale: 0.095, currency: 'SGD', tier: 'developed', landmarkLimit: 4, clusters: DEFAULT_NAMES },
  { id: 'AU', name: '澳大利亚', x: 147, y: -33, scale: 0.42, currency: 'AUD', tier: 'developed', landmarkLimit: 5, clusters: DEFAULT_NAMES },
  { id: 'CA', name: '加拿大', x: -98, y: 53, scale: 0.55, currency: 'CAD', tier: 'developed', landmarkLimit: 5, clusters: DEFAULT_NAMES },
  { id: 'BR', name: '巴西', x: -47, y: -20, scale: 0.48, currency: 'BRL', tier: 'developed', landmarkLimit: 4, clusters: DEFAULT_NAMES },
  { id: 'IT', name: '意大利', x: 12.5, y: 41.9, scale: 0.25, currency: 'EUR', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'SE', name: '瑞典', x: 18.06, y: 59.33, scale: 0.13, currency: 'SEK', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'NO', name: '挪威', x: 10.75, y: 59.91, scale: 0.1, currency: 'NOK', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'DK', name: '丹麦', x: 12.57, y: 55.68, scale: 0.09, currency: 'DKK', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'FI', name: '芬兰', x: 24.94, y: 60.17, scale: 0.1, currency: 'EUR', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'PL', name: '波兰', x: 21.01, y: 52.23, scale: 0.2, currency: 'PLN', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'AT', name: '奥地利', x: 16.37, y: 48.21, scale: 0.08, currency: 'EUR', tier: 'regional', landmarkLimit: 2, clusters: DEFAULT_NAMES },
  { id: 'GR', name: '希腊', x: 23.73, y: 37.98, scale: 0.08, currency: 'EUR', tier: 'regional', landmarkLimit: 2, clusters: DEFAULT_NAMES },
  { id: 'TR', name: '土耳其', x: 28.98, y: 41.01, scale: 0.22, currency: 'TRY', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'EG', name: '埃及', x: 31.24, y: 30.04, scale: 0.14, currency: 'EGP', tier: 'regional', landmarkLimit: 2, clusters: DEFAULT_NAMES },
  { id: 'IL', name: '以色列', x: 34.78, y: 32.08, scale: 0.12, currency: 'ILS', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'MX', name: '墨西哥', x: -99.13, y: 19.43, scale: 0.2, currency: 'MXN', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'AR', name: '阿根廷', x: -58.38, y: -34.6, scale: 0.12, currency: 'ARS', tier: 'regional', landmarkLimit: 2, clusters: DEFAULT_NAMES },
  { id: 'CL', name: '智利', x: -70.67, y: -33.45, scale: 0.1, currency: 'CLP', tier: 'regional', landmarkLimit: 2, clusters: DEFAULT_NAMES },
  { id: 'NZ', name: '新西兰', x: 174.76, y: -41.29, scale: 0.08, currency: 'NZD', tier: 'regional', landmarkLimit: 2, clusters: DEFAULT_NAMES },
  { id: 'MY', name: '马来西亚', x: 101.69, y: 3.14, scale: 0.16, currency: 'MYR', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'ID', name: '印度尼西亚', x: 106.85, y: -6.21, scale: 0.3, currency: 'IDR', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'TH', name: '泰国', x: 100.5, y: 13.75, scale: 0.24, currency: 'THB', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'VN', name: '越南', x: 105.85, y: 21.03, scale: 0.16, currency: 'VND', tier: 'regional', landmarkLimit: 3, clusters: DEFAULT_NAMES },
  { id: 'PK', name: '巴基斯坦', x: 67.02, y: 24.86, scale: 0.12, currency: 'PKR', tier: 'regional', landmarkLimit: 2, clusters: DEFAULT_NAMES },
]

const SPEC_BY_ID = new Map(MARKET_SPECS.map((spec) => [spec.id, spec]))

function codeSeed(text: string) {
  let acc = 2166136261
  for (let i = 0; i < text.length; i++) {
    acc ^= text.charCodeAt(i)
    acc = Math.imul(acc, 16777619)
  }
  return (acc >>> 0) % 100000
}

export function formatSector(raw: string) {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  return SECTOR_ZH[trimmed] ?? trimmed
}

function clusterIndexFor(marketId: string, groupCount: number, code: string, rawSector: string, seed: number) {
  if (marketId === 'CN' && code in CN_SECTOR_HINTS) return CN_SECTOR_HINTS[code] % groupCount
  // Assign known A-share industries to the existing thematic clusters. The
  // exact provider label remains on the stock for same-industry comparisons.
  if (marketId === 'CN' && rawSector) {
    if (/云服务|计算机|服务器|软件|通信|互联网服务/.test(rawSector)) return 0
    if (/半导体|集成电路|电子元件|电子器件|显示器件|光学元件|LED/.test(rawSector)) return 1
    if (/储能|新能源|电池|风能|太阳能|汽车|乘用车|商用车/.test(rawSector)) return 2
    if (/机械|机床|机器人|装备|设备|仪表|制造/.test(rawSector)) return 3
    if (/银行|城商行|证券|金融|保险|信托|支付/.test(rawSector)) return 4
    if (/医疗|医药|中药|化学制剂|原料药|辅料药/.test(rawSector)) return 5
    if (/酒|饮料|食品|乳制品|家电|消费|零售|餐饮|百货|服装|旅游/.test(rawSector)) return 6
    if (/煤炭|石油|矿|钢|黄金|稀土|金属|化工|建材|水泥|铜|锂|铝/.test(rawSector)) return 7
  }
  if (rawSector) {
    if (groupCount === 7) {
      if (rawSector === 'Technology') return 0
      if (rawSector === 'Communication Services') return 1
      if (rawSector === 'Consumer Cyclical' || rawSector === 'Consumer Defensive') return 2
      if (rawSector === 'Industrials' || rawSector === 'Basic Materials') return 3
      if (rawSector === 'Financial Services' || rawSector === 'Real Estate') return 4
      if (rawSector === 'Healthcare') return 5
      if (rawSector === 'Energy' || rawSector === 'Utilities') return 6
    } else if (groupCount === 3) {
      if (rawSector === 'Technology' || rawSector === 'Communication Services' || rawSector === 'Healthcare')
        return 0
      if (
        rawSector === 'Financial Services' ||
        rawSector === 'Consumer Cyclical' ||
        rawSector === 'Consumer Defensive' ||
        rawSector === 'Real Estate'
      )
        return 1
      if (
        rawSector === 'Industrials' ||
        rawSector === 'Energy' ||
        rawSector === 'Basic Materials' ||
        rawSector === 'Utilities'
      )
        return 2
    }
  }
  return seed % groupCount
}

/** Creates the 36 geographic market anchors with zero mock stocks. */
export function createEmptyUniverse(): Universe {
  const markets: Market[] = []
  const cities: City[] = []
  for (const spec of MARKET_SPECS) {
    const f = basis(spec.x, spec.y)
    const hubs = (GEO_HUBS[spec.id] ?? []).map(([name, lon, lat]) => ({
      name,
      pos: ll(lon, lat).multiplyScalar(R + 0.2),
    }))
    const m: Market = {
      pct: 0,
      show: false,
      open: false,
      lastUpdated: null,
      ...f,
      id: spec.id,
      name: spec.name,
      x: spec.x,
      y: spec.y,
      scale: spec.scale,
      count: 0,
      currency: spec.currency,
      tier: spec.tier,
      groups: [],
      geoHubs: hubs,
      stocks: [],
      pos: f.n.clone().multiplyScalar(R),
    }
    spec.clusters.forEach((title, j) => {
      const base = CN_LAYOUT[j] ?? CN_LAYOUT[0]
      let gx: number = base.gx
      let gz: number = base.gz
      let spread: number = base.spread
      if (spec.id === 'US' && j === 4) gx = 24
      if (spec.id === 'US' && j === 3) gx = -22
      if (spec.id === 'US' && j === 6) gz = 11
      if (spec.clusters.length <= 3) {
        gx = [-9, 9, 0][j]
        gz = [-3, -4, 9][j]
        spread = 9
      }
      gx *= spec.scale
      gz *= spec.scale
      spread *= spec.scale
      const c: City = {
        id: `${spec.id}-${j}`,
        name: title,
        gx,
        gz,
        spread,
        m,
        j,
        items: [],
        pos: ground(m, gx, gz),
        caption: ground(m, gx, gz + spread * 0.85, 0.2),
      }
      cities.push(c)
      m.groups.push(c)
    })
    markets.push(m)
  }
  return { markets, cities, stocks: [], landmarks: [] }
}

function sameRoster(data: Universe, snapshot: LiveSnapshot, previous?: LiveSnapshot) {
  for (const market of data.markets) {
    const incoming = snapshot.markets[market.id] ?? []
    if (incoming.length !== market.stocks.length) return false
    if (incoming === previous?.markets[market.id]) continue
    const byCode = new Map(market.stocks.map((s) => [s.code, s]))
    for (const quote of incoming) {
      const prev = byCode.get(quote.code)
      if (!prev || prev.sector !== formatSector(quote.sector || '')) return false
      // Rebuild if newly enriched HQ coordinates appeared for previously unmapped stocks.
      if (quote.hqLon !== prev.hqLon || quote.hqLat !== prev.hqLat) return false
    }
  }
  return true
}

function usdCap(quote: LiveQuote) {
  return quote.marketCapUsd ?? (quote.currency === 'USD' ? quote.marketCap ?? 0 : 0)
}

function applyQuoteFields(
  stock: Stock,
  quote: LiveQuote,
  market: Market,
  watchSet: Set<string>,
) {
  stock.code = quote.code
  stock.key = `${market.id}-${quote.code}`
  stock.name = quote.name
  stock.price = quote.price
  stock.pct = quote.pct
  stock.turnover = quote.turnover
  stock.marketCap = quote.marketCap ?? 0
  stock.marketCapUsd = usdCap(quote)
  stock.currency = quote.currency || market.currency
  stock.sector = formatSector(quote.sector || '')
  stock.hq = quote.hq
  stock.hqLon = quote.hqLon
  stock.hqLat = quote.hqLat
  stock.live = true
  stock.missing = Boolean(quote.missing)
  stock.retainedAt = quote.retainedAt
  stock.isWatch = watchSet.has(stock.key)
}

// Rank once per changed market. All turnover values are in 100M local units.
// Mixed-currency markets publish the same exchange rates used for market cap.
function rankTurnover(stocks: Stock[], rates?: Record<string, number>) {
  const ranked: { stock: Stock; amount: number }[] = []
  for (const stock of stocks) {
    stock.turnoverRank = null
    if (stock.retainedAt || stock.missing) continue
    const amount = stock.turnover * (rates ? rates[stock.currency] : 1)
    if (Number.isFinite(amount) && amount > 0) ranked.push({ stock, amount })
  }
  ranked.sort((a, b) => b.amount - a.amount || a.stock.code.localeCompare(b.stock.code))
  ranked.forEach(({ stock }, i) => {
    stock.turnoverRank = i / ranked.length
  })
}

export function applyLayoutMode(data: Universe, geoLayout: boolean) {
  for (const s of data.stocks) {
    s.pos = geoLayout ? s.geoPos : s.sectorPos
    s.normal = geoLayout ? s.geoNormal : s.sectorNormal
  }
}

/**
 * Synchronizes the Universe with a real backend snapshot.
 * - Precomputes both Headquarters Geography (`geoPos`) and Industry Cluster (`sectorPos`) coordinates.
 * - Within each headquarters city, companies spiral outward in golden-angle order sorted by market cap.
 */
export function syncUniverseFromSnapshot(
  data: Universe,
  snapshot: LiveSnapshot,
  savedWatch: Set<string> | null,
  geoLayout = true,
  previous?: LiveSnapshot,
) {
  const openSet = new Set(snapshot.openMarkets ?? [])
  const activeWatch = savedWatch ?? DEFAULT_WATCH_KEYS

  if (data.stocks.length > 0 && sameRoster(data, snapshot, previous)) {
    let total = 0
    for (const market of data.markets) {
      const incoming = snapshot.markets[market.id] ?? []
      if (incoming !== previous?.markets[market.id]) {
        const byCode = new Map(incoming.map((q) => [q.code, q]))
        for (const stock of market.stocks) {
          const quote = byCode.get(stock.code)
          if (quote) applyQuoteFields(stock, quote, market, activeWatch)
        }
      }
      const rates = snapshot.marketMeta?.[market.id]?.fxToUsd
      if (
        incoming !== previous?.markets[market.id] ||
        rates !== previous?.marketMeta?.[market.id]?.fxToUsd
      ) {
        rankTurnover(market.stocks, rates)
      }
      market.count = snapshot.marketMeta?.[market.id]?.count ?? market.stocks.length
      market.open = openSet.has(market.id)
      market.index = snapshot.indices?.[market.id]
      if (market.index) market.pct = market.index.pct
      market.lastUpdated = market.count ? (snapshot.marketMeta?.[market.id]?.lastUpdated ?? snapshot.asOf) : null
      total += market.stocks.length
    }
    return { applied: true as const, rebuilt: false as const, total }
  }

  const allStocks: Stock[] = []
  const landmarks: Stock[] = []

  for (const market of data.markets) {
    const spec = SPEC_BY_ID.get(market.id)!
    const incoming = snapshot.markets[market.id] ?? []
    market.stocks = []
    for (const city of market.groups) city.items = []

    const landmarkLimit = min(spec.landmarkLimit, incoming.length)
    const landmarkCodes = new Set<string>()
    if (market.id === 'CN') {
      for (const quote of incoming) {
        if (quote.code in CN_SECTOR_HINTS && landmarkCodes.size < landmarkLimit) {
          landmarkCodes.add(quote.code)
        }
      }
    }
    // Sort by USD market cap (falling back to turnover) when picking top landmarks.
    const capRanked = [...incoming].sort(
      (a, b) => usdCap(b) - usdCap(a) || b.turnover - a.turnover,
    )
    for (const quote of capRanked) {
      if (landmarkCodes.size >= landmarkLimit) break
      landmarkCodes.add(quote.code)
    }

    const landmarkCountPerCity = new Array(market.groups.length).fill(0)

    incoming.forEach((quote, rank) => {
      const idx = allStocks.length
      const seed = codeSeed(`${market.id}-${quote.code}`)
      const h = (n: number) => hash(seed * n + 7 + n)
      const groupIdx = clusterIndexFor(
        market.id,
        market.groups.length,
        quote.code,
        quote.sector || '',
        seed,
      )
      const city = market.groups[groupIdx]
      const isLandmark = landmarkCodes.has(quote.code)
      let angle: number
      let radius: number
      if (isLandmark) {
        const k = landmarkCountPerCity[groupIdx]++
        angle = k * 2.15 + groupIdx * 0.7
        radius = (1.6 + k * 2.1) * market.scale
      } else if (h(13) < 0.36) {
        angle = (Math.floor(h(19) * 5) * PI * 2) / 5 + groupIdx * 0.4 + (h(7) - 0.5) * 0.14
        radius = h(3) ** 0.85 * city.spread * 1.45
      } else {
        angle = h(7) * 2 * PI
        radius = min(1.55, sqrt(-2 * Math.log(max(0.001, h(3)))) * 0.36) * city.spread
      }
      const sectorPos = ground(market, city.gx + cos(angle) * radius, city.gz + sin(angle) * radius, 0.055)
      const sectorNormal = sectorPos.clone().normalize()
      const key = `${market.id}-${quote.code}`
      const stock: Stock = {
        active: false,
        idx,
        c: city,
        m: market,
        key,
        code: quote.code,
        name: quote.name,
        price: quote.price,
        pct: quote.pct,
        turnover: quote.turnover,
        marketCap: quote.marketCap ?? 0,
        marketCapUsd: usdCap(quote),
        currency: quote.currency || market.currency,
        sector: formatSector(quote.sector || ''),
        hq: quote.hq,
        hqLon: quote.hqLon,
        hqLat: quote.hqLat,
        pos: sectorPos,
        normal: sectorNormal,
        geoPos: sectorPos,
        geoNormal: sectorNormal,
        sectorPos,
        sectorNormal,
        tier: isLandmark ? 2 : rank < landmarkLimit + 48 ? 3 : 1,
        isLeader: isLandmark,
        turnoverRank: null,
        isWatch: activeWatch.has(key),
        live: true,
        missing: Boolean(quote.missing),
        retainedAt: quote.retainedAt,
      }
      if (isLandmark) landmarks.push(stock)
      city.items.push(stock)
      market.stocks.push(stock)
      allStocks.push(stock)
    })

    rankTurnover(market.stocks, snapshot.marketMeta?.[market.id]?.fxToUsd)
    spaceSectorDots(market)
    placeHeadquarters(market)

    market.count = snapshot.marketMeta?.[market.id]?.count ?? market.stocks.length
    market.open = openSet.has(market.id)
    market.index = snapshot.indices?.[market.id]
    if (market.index) market.pct = market.index.pct
    market.lastUpdated = market.count ? (snapshot.marketMeta?.[market.id]?.lastUpdated ?? snapshot.asOf) : null
  }

  data.stocks = allStocks
  data.landmarks = landmarks
  applyLayoutMode(data, geoLayout)
  return { applied: true as const, rebuilt: true as const, total: allStocks.length }
}

export function buildUniverseFromSnapshot(
  snapshot: LiveSnapshot,
  savedWatch: Set<string> | null = null,
  geoLayout = true,
) {
  const data = createEmptyUniverse()
  syncUniverseFromSnapshot(data, snapshot, savedWatch, geoLayout)
  return data
}
