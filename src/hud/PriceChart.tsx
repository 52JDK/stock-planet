import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { Locale } from '../i18n'
import { change, tint } from '../market/filters'
import { quoteApiBase } from '../market/live'
import {
  chartSeries,
  formatPrice as price,
  isHistory,
  nextHistoryCheck,
  rangePoints,
  ranges,
  type Range,
  type DailyHistory,
} from '../market/history'
import type { Stock } from '../market/types'

const zhRanges = ['5日', '1个月', '3个月', '1年', '5年']
export function PriceChart({
  stock,
  locale,
  sessionClose,
  sessionDate,
}: {
  stock: Stock
  locale: Locale
  sessionClose?: string
  sessionDate?: string
}) {
  const [data, setData] = useState<DailyHistory | null>()
  const [attempt, retry] = useState(0)
  const { code, currency } = stock
  const market = stock.m.id
  const zh = locale === 'zh'
  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    let controller: AbortController
    const load = async () => {
      controller = new AbortController()
      let lastDate: string | undefined
      const timeout = setTimeout(() => controller.abort(), 15000)
      try {
        const response = await fetch(
          quoteApiBase + '/api/history?' + new URLSearchParams({ market, code }),
          { signal: controller.signal },
        )
        if (!response.ok) throw Error()
        const result = await response.json()
        if (!isHistory(result, currency)) throw Error()
        lastDate = result.points[result.points.length - 1][0]
        if (active) setData(result)
      } catch {
        if (active) setData((previous) => (previous ? { ...previous, stale: true } : null))
      } finally {
        clearTimeout(timeout)
        const delay = nextHistoryCheck(sessionClose, sessionDate, lastDate)
        if (active && delay !== null) timer = setTimeout(load, delay)
      }
    }
    timer = setTimeout(load, 180)
    return () => {
      active = false
      clearTimeout(timer)
      controller?.abort()
    }
  }, [market, code, currency, attempt, sessionClose, sessionDate])
  if (!data)
    return (
      <div className="history-message" role="status">
        {data === undefined ? (
          zh ? (
            '正在读取历史收盘价…'
          ) : (
            'Loading daily closes…'
          )
        ) : (
          <>
            {zh ? '暂时无法获取足够的日线数据' : 'Daily closes unavailable'}
            <button
              type="button"
              onClick={() => {
                setData(undefined)
                retry((a) => a + 1)
              }}
            >
              {zh ? '重试' : 'Retry'}
            </button>
          </>
        )}
      </div>
    )
  if (data.points.length === 1) {
    const [day, close] = data.points[0]
    return (
      <section className="history-chart single-close" aria-label={zh ? '历史收盘价' : 'Daily closes'}>
        <p className="history-readout">
          <span>
            {day} · {zh ? '收盘' : 'Close'} <b>{price(close)}</b> {data.currency}
          </span>
        </p>
        <p>
          {zh
            ? '已有 1 个收盘价，满 2 个交易日后显示走势。'
            : 'One daily close available. The chart needs two.'}
        </p>
        <div className="history-axis">
          Yahoo Finance {data.stale && (zh ? ' · 旧缓存' : ' · Cached')}
        </div>
      </section>
    )
  }
  return <HistoryPlot data={data} locale={locale} />
}

function HistoryPlot({ data, locale }: { data: DailyHistory; locale: Locale }) {
  const zh = locale === 'zh'
  const gradient = useId()
  const [range, setRange] = useState<Range>('1M')
  const line = useRef<HTMLDivElement>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const points = useMemo(() => rangePoints(data.points, range), [data, range])
  const { path, low, high, coordinates, pct } = useMemo(() => chartSeries(points), [points])
  const end = points.length - 1
  const index = Math.min(cursor ?? end, end)
  const [date, close] = points[index]
  const { x, y } = coordinates[index]
  const move = Number(pct.toFixed(2))
  const color = move ? tint(move) : '#bdc5ce'
  const midPrice = (low + high) / 2
  const first = points[0][0]
  const last = points[end][0]
  const dated = (day: string) =>
    first.slice(0, 4) === last.slice(0, 4) ? day.slice(5).replace('-', '/') : day
  const period = zh ? zhRanges[ranges.indexOf(range)] : range
  const label = date + ' · ' + price(close) + ' ' + data.currency
  return (
    <section className="history-chart" aria-label={zh ? '历史收盘价' : 'Daily closes'}>
      <div className="history-readout">
        {end > 0 && (
          <span>
            {zh ? '近' + period : period + ' change'}{' '}
            <b style={{ color }}>{move ? change(move) : '0.00%'}</b>
          </span>
        )}
        <span>
          {date} {zh ? '收盘' : 'Close'} <b>{price(close)}</b>
        </span>
      </div>
      {end > 0 ? (
        <div
          className="history-plot"
          role="slider"
          tabIndex={0}
          aria-label={zh ? '交易日收盘价' : 'Daily close'}
          aria-valuemin={0}
          aria-valuemax={end}
          aria-valuenow={index}
          aria-valuetext={label}
          onKeyDown={(event) => {
            const next: Record<string, number> = {
              ArrowLeft: index - 1,
              ArrowDown: index - 1,
              ArrowRight: index + 1,
              ArrowUp: index + 1,
              Home: 0,
              End: end,
            }
            if (Object.hasOwn(next, event.key)) {
              event.preventDefault()
              setCursor(Math.min(end, Math.max(0, next[event.key])))
            }
          }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            scrub(event)
          }}
          onPointerMove={scrub}
          onPointerCancel={() => setCursor(null)}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') setCursor(null)
          }}
          onBlur={() => setCursor(null)}
        >
          <div className="history-line" key={range} ref={line}>
            <svg viewBox="0 0 320 102" preserveAspectRatio="none" aria-hidden="true" style={{ color }}>
              <defs>
                <linearGradient id={gradient} x2="0" y2="1">
                  <stop stopColor="currentColor" stopOpacity=".24" />
                  <stop offset="1" stopColor="currentColor" stopOpacity=".005" />
                </linearGradient>
              </defs>
              <path
                d="M4 8H316 M4 51H316 M4 94H316"
                stroke="#ffffff20"
                strokeDasharray="2 4"
                vectorEffect="non-scaling-stroke"
              />
              <path d={path + 'L316 102H4Z'} fill={'url(#' + gradient + ')'} />
              <path
                d={path}
                fill="none"
                stroke="currentColor"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                strokeWidth={points.length > 400 ? 1.2 : 2}
                strokeLinejoin="round"
              />
              {cursor !== null && (
                <path d={'M' + x + ' 0V102 M4 ' + y + 'H316'} stroke="#cbe7ff99" strokeDasharray="3 3" />
              )}
            </svg>
            <i
              aria-hidden="true"
              style={{ color, left: (x / 320) * 100 + '%', top: (y / 102) * 100 + '%' }}
            />
          </div>
          <div className="price-scale" aria-hidden="true">
            {high !== low && <span>{price(high)}</span>}
            <span>
              {high === low || (price(midPrice) !== price(high) && price(midPrice) !== price(low))
                ? price(midPrice)
                : ''}
            </span>
            {high !== low && <span>{price(low)}</span>}
          </div>
        </div>
      ) : (
        <p>{zh ? '此区间只有一个收盘价' : 'Only one close in range'}</p>
      )}
      <div className="history-axis">
        <span title={first}>{dated(first)}</span>
        {end > 0 && <span title={last}>{dated(last)}</span>}
        <span>Yahoo Finance</span>
      </div>
      <div className="history-ranges" role="group" aria-label={zh ? '时间范围' : 'Time range'}>
        {ranges.map((r, i) => (
          <button
            key={r}
            type="button"
            aria-pressed={range === r}
            onClick={() => {
              setRange(r)
              setCursor(null)
            }}
          >
            {zh ? zhRanges[i] : r}
          </button>
        ))}
      </div>
      {data.stale && (
        <p className="text-amber-300">
          {zh ? '日线暂未更新，显示上次数据' : 'Daily closes pending · showing previous data'}
        </p>
      )}
    </section>
  )
  function scrub(event: React.PointerEvent<HTMLDivElement>) {
    if (!line.current) return
    const rect = line.current.getBoundingClientRect()
    const t = (((event.clientX - rect.left) * 320) / rect.width - 4) / 312
    setCursor(Math.max(0, Math.min(end, Math.round(t * end))))
  }
}
