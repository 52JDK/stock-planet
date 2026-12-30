import type { Stock, Spotlight, Target, Universe } from './types'
export interface Highlight {
  cnColors: boolean
  spotlight: Spotlight
  selectedIdx: number
}
export function matchesSpotlight(stk: Stock, state: Highlight) {
  if (state.spotlight === 'all') return stk.tier === 2 || stk.isWatch
  if (state.spotlight === 'leader') return stk.isLeader
  if (state.spotlight === 'surge') return stk.pct >= 7.0
  if (state.spotlight === 'inflow') return stk.live ? stk.turnover >= 1 : stk.netFlow >= 8.5
  if (state.spotlight === 'watchlist') return stk.isWatch
  return false
}

// Photorealistic Night-Flight Luminance Curve (dramatic dark-vs-bright contrast!)
export function getNightLuminance(stk: Stock, state: Highlight) {
  if (stk.idx === state.selectedIdx) return 1.0
  if (state.spotlight !== 'all') {
    return matchesSpotlight(stk, state) ? 1.0 : 0.06 // Deep blackout for non-spotlight
  }
  // Exponential curve: 75% of quiet stocks stay dim subtle embers, top movers blaze!
  const pctNorm = Math.min(1, Math.abs(stk.pct) / 8.5)
  const volNorm = Math.min(1, Math.log1p(stk.turnover) / 4.8)
  const energy = pctNorm * 0.58 + volNorm * 0.42
  const curved = 0.12 + Math.pow(energy, 1.95) * 0.88
  return stk.tier === 2 ? Math.max(0.92, curved) : curved
}
const aliases: Record<string, string> = {
  CN: 'A股',
  US: '美股',
  HK: '港股',
  TW: '台股',
  JP: '日股',
  KR: '韩股',
  GB: '英股',
  DE: '德股',
  IT: '意股',
  SE: '瑞典',
  NO: '挪威',
  DK: '丹麦',
  FI: '芬兰',
  PL: '波兰',
  AT: '奥地利',
  GR: '希腊',
  TR: '土耳其',
  EG: '埃及',
  IL: '以色列',
  MX: '墨西哥',
  AR: '阿根廷',
  CL: '智利',
  NZ: '新西兰',
  MY: '马来',
  ID: '印尼',
  TH: '泰国',
  VN: '越南',
  PK: '巴基斯坦',
}
export function marketAlias(id: string) {
  return aliases[id] ?? ''
}
export function searchTargets({ stocks, markets }: Universe, query: string): Target[] {
  const q = query.trim().toLowerCase()
  const fits = (s: string) => s.toLowerCase().includes(q)
  const regions = markets.filter((m) => fits(m.name) || fits(m.id) || fits(marketAlias(m.id)))
  if (!q) return regions
  let hits = stocks.filter(
    (s) => fits(s.name) || fits(s.code) || fits(s.sector || (s.live ? '' : s.c.name)),
  )
  hits.sort(
    (a, b) =>
      Number(b.code.toLowerCase() === q) - Number(a.code.toLowerCase() === q) ||
      Number(b.tier === 2) - Number(a.tier === 2),
  )
  return [...regions, ...hits.slice(0, 14)]
}
export const change = (n: number) => (n >= 0 ? '+' : '') + n.toFixed(2) + '%'
export const tint = (n: number) => (n >= 0 ? 'var(--up)' : 'var(--down)')
