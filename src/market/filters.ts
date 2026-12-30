import type { Stock, Spotlight, Target, Universe } from './types'
import { marketDisplayName } from '../i18n'
export interface Highlight {
  cnColors: boolean
  spotlight: Spotlight
  selectedIdx: number
}
export function matchesSpotlight(stk: Stock, state: Highlight) {
  if (state.spotlight === 'all') return stk.tier === 2 || stk.isWatch
  if (state.spotlight === 'leader') return stk.isLeader
  if (state.spotlight === 'surge') return stk.pct >= 7.0
  if (state.spotlight === 'inflow') return stk.turnover >= 1
  if (state.spotlight === 'watchlist') return stk.isWatch
  return false
}

// Decoupled visual encoding:
// - Brightness (luminance) encodes magnitude of price change |pct|
// - Point size encodes USD-normalized market cap on a logarithmic curve
export function getNightLuminance(stk: Stock, state: Highlight) {
  if (stk.idx === state.selectedIdx) return 1.0
  if (state.spotlight !== 'all') {
    return matchesSpotlight(stk, state) ? 1.0 : 0.06
  }
  const pctNorm = Math.min(1, Math.abs(stk.pct) / 8.5)
  const curved = 0.18 + Math.pow(pctNorm, 1.4) * 0.82
  return stk.isWatch ? Math.max(0.85, curved) : curved
}

export function getCapSize(stk: Stock, selected = false) {
  // Fallback estimate only when upstream market cap is temporarily unavailable.
  const capUsd =
    stk.marketCapUsd > 0 ? stk.marketCapUsd : Math.max(1e8, stk.turnover * 1e8 * 4)
  const norm = Math.max(0, Math.min(1, (Math.log10(capUsd) - 8) / 4.6))
  return 1.9 + Math.pow(norm, 1.15) * 7.8 + (selected ? 1.0 : 0)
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
  const regions = markets.filter(
    (m) =>
      fits(m.name) ||
      fits(m.id) ||
      fits(marketAlias(m.id)) ||
      fits(marketDisplayName(m.id, m.name, 'en')),
  )
  if (!q) return regions
  let hits = stocks.filter(
    (s) => fits(s.name) || fits(s.code) || fits(s.sector) || fits(s.hq || ''),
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
