import { useEffect, useId, useMemo, useState } from 'react'
import type { Locale } from '../i18n'
import { change, tint } from '../market/filters'
import { quoteApiBase } from '../market/live'
import {
  chartSeries,
  isHistory,
  rangePoints,
  ranges,
  type Range,
  type DailyHistory,
} from '../market/history'
import type { Stock } from '../market/types'

const zhRanges = ['5日', '1个月', '3个月', '1年', '5年']
const price = (v: number) => v.toFixed(v < 1 ? 4 : v < 10 ? 3 : 2)

export function PriceChart({ stock, locale }: { stock: Stock; locale: Locale }) {
  const [data, setData] = useState<DailyHistory | null>()
  const [attempt, retry] = useState(0)
  const { code, currency } = stock
  const market = stock.m.id
  const zh = locale === 'zh'
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(async () => {
      const timeout = setTimeout(() => controller.abort(), 15000)
      try {
        const response = await fetch(
          quoteApiBase + '/api/history?' + new URLSearchParams({ market, code }),
          { signal: controller.signal },
        )
        if (!response.ok) throw Error()
        const result = await response.json()
        if (active) setData(isHistory(result, currency) ? result : null)
      } catch {
        if (active) setData(null)
      } finally {
        clearTimeout(timeout)
      }
    }, 180)
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [market, code, currency, attempt])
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
            ? '目前只有一个收盘价，积累两个交易日后显示走势。'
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
  const [cursor, setCursor] = useState<number | null>(null)
  const points = useMemo(() => rangePoints(data.points, range), [data, range])
  const { path, low, high, coordinates, pct } = useMemo(() => chartSeries(points), [points])
  const end = points.length - 1
  const index = cursor ?? end
  const [date, close] = points[index]
  const { x, y } = coordinates[index]
  const color = pct === 0 ? '#9dd6fa' : tint(pct)
  const label = date + ' · ' + price(close) + ' ' + data.currency
  return (
    <section className="history-chart" aria-label={zh ? '历史收盘价' : 'Daily closes'}>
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
      <div className="history-readout">
        <span>
          {date} · {zh ? '收盘' : 'Close'} <b>{price(close)}</b> {data.currency}
        </span>
        {end > 0 && (
          <span>
            {zh ? '区间' : 'Period'} <b style={{ color }}>{change(pct)}</b>
          </span>
        )}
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
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') setCursor(null)
          }}
          onBlur={() => setCursor(null)}
        >
          <svg viewBox="0 0 320 102" preserveAspectRatio="none" aria-hidden="true" style={{ color }}>
            <defs>
              <linearGradient id={gradient} x2="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".42" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
              </linearGradient>
            </defs>
            <path d="M4 8H316 M4 51H316 M4 94H316" stroke="#87b5d532" strokeDasharray="3 4" />
            <path d={path + 'L316 102H4Z'} fill={'url(#' + gradient + ')'} />
            <path
              d={path}
              fill="none"
              stroke="currentColor"
              className="price-trace"
              strokeWidth={points.length > 400 ? 1.15 : 1.8}
              strokeLinejoin="round"
            />
            {cursor !== null && (
              <path d={'M' + x + ' 0V102 M4 ' + y + 'H316'} stroke="#cbe7ff99" strokeDasharray="3 3" />
            )}
            <circle cx={x} cy={y} r="7" fill="currentColor" opacity=".24" />
            <circle cx={x} cy={y} r="3" fill="currentColor" stroke="#fff" strokeWidth="1.25" />
          </svg>
        </div>
      ) : (
        <p>{zh ? '此区间只有一个收盘价' : 'Only one close in range'}</p>
      )}
      <div className="history-axis">
        <span>{points[0][0]}</span>
        <span>{points[end][0]}</span>
      </div>
      <div className="history-axis">
        <span>
          {zh ? '收盘低 / 高' : 'Low / high'} {price(low)} / {price(high)}
        </span>
        <span>Yahoo Finance</span>
      </div>
      {data.stale && (
        <p className="text-amber-300">
          {zh ? '刷新失败，显示历史缓存' : 'Refresh failed · cached history'}
        </p>
      )}
    </section>
  )
  function scrub(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const t = (((event.clientX - rect.left) * 320) / rect.width - 4) / 312
    setCursor(Math.max(0, Math.min(end, Math.round(t * end))))
  }
}
