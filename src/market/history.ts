export type Close = [date: string, price: number]
export type DailyHistory = { currency: string; points: Close[]; updated: string; stale?: boolean }
export const ranges = ['5D', '1M', '3M', '1Y', '5Y'] as const
export type Range = (typeof ranges)[number]

// Recheck a pre-close chart after the exchange closes, not at the lunch break.
// When the calendar is unavailable, use the relay's normal cache interval.
export function nextHistoryCheck(
  sessionClose?: string,
  sessionDate?: string,
  lastDate?: string,
  now = Date.now(),
) {
  const close = Date.parse(sessionClose ?? '')
  if (!Number.isFinite(close) || !sessionDate) return 3600_000
  if (lastDate && lastDate >= sessionDate) return null
  const due = close + 125_000
  if (now < due) return due - now
  return now < close + 7200_000 ? 305_000 : null
}

export function isHistory(value: DailyHistory, currency: string) {
  return (
    value?.currency === currency &&
    Array.isArray(value.points) &&
    value.points.length >= 1 &&
    value.points.every(
      (point, i, rows) =>
        Array.isArray(point) &&
        /^\d{4}-\d{2}-\d{2}$/.test(point[0]) &&
        (!i || point[0] > rows[i - 1][0]) &&
        Number.isFinite(point[1]) &&
        point[1] > 0,
    )
  )
}

// Dates are exchange-local calendar labels. Never shift them into the browser's timezone.
export function rangePoints(points: Close[], range: Range) {
  if (range === '5D') return points.slice(-5)
  if (range === '5Y' || !points.length) return points
  const [y, m, d] = points[points.length - 1][0].split('-').map(Number)
  const month = m - 1 - { '1M': 1, '3M': 3, '1Y': 12 }[range]
  const last = new Date(Date.UTC(y, month + 1, 0)).getUTCDate()
  const start = new Date(Date.UTC(y, month, Math.min(last, d))).toISOString().slice(0, 10)
  return points.filter(([day]) => day >= start)
}

export function chartSeries(points: Close[]) {
  const prices = points.map((p) => p[1])
  const low = Math.min(...prices),
    high = Math.max(...prices)
  const pct = (prices[prices.length - 1] / prices[0] - 1) * 100
  const coordinates = prices.map((v, i) => ({
    x: 4 + (312 * i) / Math.max(1, prices.length - 1),
    y: high === low ? 51 : 8 + (86 * (high - v)) / (high - low),
  }))
  const path = coordinates
    .map(({ x, y }, i) => (i ? 'L' : 'M') + x.toFixed(2) + ' ' + y.toFixed(2))
    .join('')
  return { low, high, pct, coordinates, path }
}

const formatters = [2, 3, 4].map(
  (digits) =>
    new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: digits,
    }),
)
export const formatPrice = (v: number) => formatters[v < 1 ? 2 : v < 10 ? 1 : 0].format(v)
