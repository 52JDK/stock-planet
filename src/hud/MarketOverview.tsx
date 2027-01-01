import { marketAge } from '../market/feed'
import type { Market, Stock } from '../market/types'
import type { FeedState } from '../market/live'
import { change, tint } from '../market/filters'
import { marketBreadth } from '../market/summary'
import { marketDisplayName, messages, stockDisplayName, type Locale } from '../i18n'

export function MarketOverview({
  locale = 'zh',
  market,
  feed = null,
  onSelect,
  onWorld,
  onCollapse,
}: {
  locale?: Locale
  market: Market
  feed?: FeedState | null
  onSelect: (stock: Stock) => void
  onWorld: () => void
  onCollapse: () => void
}) {
  const t = messages[locale]
  const { rising, falling, flat, leader, laggard } = marketBreadth(market.stocks)
  const breadth = [
    { label: t.rising, value: rising, color: 'var(--up)' },
    { label: t.falling, value: falling, color: 'var(--down)' },
    { label: t.flat, value: flat, color: '#8095aa' },
  ]
  const movers = [
    { label: t.leader, stock: leader },
    { label: t.laggard, stock: laggard },
  ]
  const meta = feed?.marketMeta?.[market.id]
  const retained = meta?.retained ?? 0
  const zh = locale === 'zh'
  const nextOpen =
    !market.open && meta?.nextOpen && Date.parse(meta.nextOpen) > Date.now()
      ? new Date(meta.nextOpen).toLocaleString(zh ? 'zh-CN' : 'en-US', {
          month: 'numeric',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        })
      : null
  const age = marketAge(market.lastUpdated, locale)
  const updatedLabel = market.lastUpdated
    ? new Date(market.lastUpdated).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', {
        hour12: false,
      })
    : null

  return (
    <>
      <div className="inspector-heading">
        <div>
          <span className="inspector-state">{t.marketOverview}</span>
          <h2 id="market-overview-title">{marketDisplayName(market.id, market.name, locale)}</h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="market-world"
            onClick={onWorld}
            aria-label={t.backToWorldAria}
          >
            {t.backToWorld}
          </button>
          <button
            type="button"
            className="market-world collapse-overview"
            aria-label={t.collapseOverview}
            title={t.collapseOverview}
            onClick={onCollapse}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path
                d="m3 5.5 5 5 5-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </div>
      {market.count === 0 ? (
        <p className="inspector-meta">
          {feed?.replayAt
            ? zh
              ? '该时点暂无本市场记录'
              : 'No samples yet for this market'
            : feed?.marketMeta?.[market.id]?.lastError
              ? t.marketFailed
              : feed?.status === 'offline'
                ? t.marketOffline
                : t.marketSyncing}
        </p>
      ) : (
        <>
          <div className="market-overview-summary">
            <p className="inspector-meta">
              {market.count.toLocaleString()} {t.stocksUnit} ·{' '}
              {feed?.replayAt
                ? zh
                  ? '历史回放'
                  : 'Replay'
                : feed?.error || meta?.lastError
                  ? t.staleHint
                  : market.open
                    ? t.marketOpen
                    : feed?.marketMeta?.[market.id]?.calendarUnknown
                      ? locale === 'zh'
                        ? '交易状态待确认'
                        : 'Session unconfirmed'
                      : t.marketClosed}
              {market.open && !feed?.error && !meta?.lastError && age && (
                <span title={updatedLabel || ''}>
                  {' '}
                  · {age}
                  {zh ? '同步' : ''}
                </span>
              )}
            </p>
            <dl>
              <dt>
                {market.index
                  ? `${locale === 'en' ? market.index.nameEn : market.index.nameZh} ${market.index.value.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                  : t.avgChange}
              </dt>
              <dd style={{ color: market.pct === 0 ? undefined : tint(market.pct) }}>
                {market.pct === 0 ? '0.00%' : change(market.pct)}
              </dd>
            </dl>
          </div>
          {meta?.sessionDate && (
            <div className="market-session">
              <span>
                {zh ? '最近交易日' : 'Latest session'} <b>{meta.sessionDate}</b>
              </span>
              {nextOpen && (
                <span>
                  {zh ? '下次开市' : 'Next open'} <b>{nextOpen}</b>
                </span>
              )}
            </div>
          )}
          <div className="market-breadth-bar" aria-hidden="true">
            {breadth.map(({ label, value, color }) => (
              <span key={label} style={{ flexGrow: value, backgroundColor: color }} />
            ))}
          </div>
          <dl className="market-breadth">
            {breadth.map(({ label, value, color }) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd style={{ color }}>{value.toLocaleString()}</dd>
              </div>
            ))}
          </dl>
          <ul className="market-movers">
            {movers.map(({ label, stock }) => (
              <li key={label}>
                <span>{label}</span>
                {stock ? (
                  <button type="button" onClick={() => onSelect(stock)}>
                    <span>{stockDisplayName(stock.code, stock.name, locale)}</span>
                    <strong style={{ color: tint(stock.pct) }}>{change(stock.pct)}</strong>
                  </button>
                ) : (
                  <span>{t.none}</span>
                )}
              </li>
            ))}
          </ul>
          {feed?.status === 'live' && (
            <p className="market-source">
              {feed.marketMeta?.[market.id]?.source || feed.source}
              {updatedLabel ? ` · ${t.updatedAt(updatedLabel)}` : ''}
              {retained > 0 && (
                <span className="block text-amber-300">
                  {locale === 'zh'
                    ? `${retained} 只股票沿用上次行情`
                    : `${retained} quotes carried over`}
                </span>
              )}
              {feed.error || feed.marketMeta?.[market.id]?.lastError ? ` · ${t.staleHint}` : ''}
            </p>
          )}
        </>
      )}
    </>
  )
}
