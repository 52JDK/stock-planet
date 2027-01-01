import type { Vector3 } from 'three'
export type Spotlight = 'all' | 'leader' | 'inflow' | 'surge' | 'watchlist'
export interface MarketIndex {
  symbol: string
  nameZh: string
  nameEn: string
  value: number
  pct: number
  updatedAt?: string
}
export interface Market {
  id: string
  name: string
  x: number
  y: number
  scale: number
  count: number
  currency: string
  tier: 'major' | 'developed' | 'regional'
  n: Vector3
  east: Vector3
  south: Vector3
  pos: Vector3
  groups: City[]
  geoHubs: { name: string; pos: Vector3 }[]
  stocks: Stock[]
  pct: number
  index?: MarketIndex
  show: boolean
  open?: boolean
  lastUpdated?: string | null
}
export interface City {
  name: string
  id: string
  gx: number
  gz: number
  spread: number
  m: Market
  j: number
  items: Stock[]
  pos: Vector3
  caption: Vector3
}
export interface Quote {
  price: number
  pct: number
  turnover: number
  marketCap: number
  marketCapUsd: number
}
export interface Stock extends Quote {
  key: string
  code: string
  name: string
  idx: number
  pos: Vector3
  normal: Vector3
  geoPos: Vector3
  geoNormal: Vector3
  sectorPos: Vector3
  sectorNormal: Vector3
  m: Market
  c: City
  tier: number
  isLeader: boolean
  turnoverRank: number | null
  isWatch: boolean
  active: boolean
  live: boolean
  missing?: boolean
  retainedAt?: string
  currency: string
  sector: string
  hq?: string
  hqLon?: number
  hqLat?: number
}
export interface Universe {
  markets: Market[]
  cities: City[]
  stocks: Stock[]
  landmarks: Stock[]
}
export type Target = Stock | Market
