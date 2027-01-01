import { expect, it } from 'vitest'
import {
  nextHistoryCheck,
  formatPrice,
  chartSeries,
  isHistory,
  rangePoints,
  type Close,
} from '../src/market/history'

it('waits for the exchange close, retries delayed bars and stops when complete', () => {
  const close = '2027-01-04T07:00:00Z'
  const t = Date.parse(close)
  const check = (diff: number, last = '2026-12-31') =>
    nextHistoryCheck(close, '2027-01-04', last, t + diff)
  expect(check(-1000)).toBe(126000)
  expect(check(125000)).toBe(305000)
  expect(check(130000, '2027-01-04')).toBeNull()
  expect(check(7200000)).toBeNull()
  expect(nextHistoryCheck()).toBe(3600000)
})

const points: Close[] = [
  ['2023-02-28', 40],
  ['2024-02-28', 30],
  ['2024-02-29', 20],
  ['2024-03-01', 22],
  ['2024-03-28', 18],
  ['2024-03-31', 25],
]

it('uses the latest available trading date, clamps the calendar boundary, and counts 5D by observations', () => {
  expect(rangePoints(points, '1M')).toEqual(points.slice(2))
  expect(rangePoints(points, '5D')).toEqual(points.slice(1))
  expect(rangePoints(points.slice(0, 3), '1Y')).toEqual(points.slice(0, 3))
  expect(rangePoints(points, '3M')).toEqual(points.slice(1))
  expect(rangePoints(points, '5Y')).toEqual(points)
})
it('calculates returns and extrema from displayed closes and handles constant series', () => {
  const series = chartSeries(points.slice(2))
  expect(series).toMatchObject({ low: 18, high: 25, pct: 25 })
  expect(series.coordinates[2].y).toBeGreaterThan(series.coordinates[3].y)
  expect(
    chartSeries([
      ['2026-01-01', 4],
      ['2026-01-02', 4],
    ]).path,
  ).not.toMatch(/NaN|Infinity/)
})
it('rejects duplicate dates, invalid prices and mismatched currencies', () => {
  const response = { currency: 'CNY', points, updated: '2026-01-01' }
  expect(isHistory(response, 'CNY')).toBe(true)
  expect(isHistory(response, 'USD')).toBe(false)
  expect(isHistory({ ...response, points: [points[0]] }, 'CNY')).toBe(true)
  expect(isHistory({ ...response, points: [] }, 'CNY')).toBe(false)
  expect(isHistory({ ...response, points: [points[0], points[0]] }, 'CNY')).toBe(false)
  expect(isHistory({ ...response, points: [points[0], ['2024-02-28', 0]] }, 'CNY')).toBe(false)
})

it('uses the same precision for the selected quote, close and price scale', () => {
  expect(formatPrice(1568)).toBe('1,568.00')
  expect(formatPrice(9.876)).toBe('9.876')
  expect(formatPrice(0.0123)).toBe('0.0123')
  expect(formatPrice(1.2)).toBe('1.20')
})
