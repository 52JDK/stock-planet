import type { Market, Stock } from '../market/types'
import { turnoverLabel, type FeedState } from '../market/live'
import { change, tint } from '../market/filters'
import { marketDisplayName, messages, stockDisplayName, type Locale } from '../i18n'
import { MarketOverview } from './MarketOverview'

function formatCap(cap: number, currency: string, locale: Locale) {
  if (!cap || cap <= 0) return '--'
  const unit = currency === 'CNY' && locale === 'zh' ? '' : ` ${currency}`
  if (locale === 'en') {
    if (cap >= 1e12) return `${(cap / 1e12).toFixed(2)}T${unit}`
    if (cap >= 1e9) return `${(cap / 1e9).toFixed(1)}B${unit}`
    return `${(cap / 1e6).toFixed(1)}M${unit}`
  }
  if (cap >= 1e12) return `${(cap / 1e12).toFixed(2)} 万亿${unit}`
  if (cap >= 1e8) return `${(cap / 1e8).toFixed(1)} 亿${unit}`
  return `${(cap / 1e6).toFixed(1)} 百万${unit}`
}

export function Inspector({
  locale = 'zh',
  s,
  market,
  feed = null,
  close,
  toggle,
  onSelect,
  onWorld,
  onCollapse,
}: {
  locale?: Locale
  s: Stock | null
  market: Market | null
  feed?: FeedState | null
  close: () => void
  toggle: () => void
  onSelect: (stock: Stock) => void
  onWorld: () => void
  onCollapse: () => void
}) {
  const t = messages[locale]
  return (
    <aside
      id="inspector-drawer"
      hidden={!s && !market}
      className={s ? 'stock-inspector' : 'stock-inspector market-overview'}
      aria-labelledby={s ? 'inspector-title' : market ? 'market-overview-title' : undefined}
    >
      {!s && market && (
        <MarketOverview
          locale={locale}
          market={market}
          feed={feed}
          onSelect={onSelect}
          onWorld={onWorld}
          onCollapse={onCollapse}
        />
      )}
      {s && (
        <>
          <div className="inspector-heading">
            <div>
              <span className="inspector-state">{t.inspectorLocated}</span>
              <h2 id="inspector-title">{stockDisplayName(s.code, s.name, locale)}</h2>
            </div>
            <button id="close-inspector-btn" aria-label={t.inspectorClose} onClick={close} type="button">
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
          </div>
          <p className="inspector-meta">
            {s.code} · {marketDisplayName(s.m.id, s.m.name, locale)}
            {s.hq ? ` · ${s.hq}` : ''}
            {s.sector ? ` · ${s.sector}` : ''}
          </p>
          {s.retainedAt && (
            <p className="text-xs text-amber-300">
              {locale === 'zh' ? '沿用上次行情' : 'Previous quote'} ·{' '}
              {new Date(s.retainedAt).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', {
                hour12: false,
              })}
            </p>
          )}
          {!s.retainedAt && (feed?.error || feed?.marketMeta?.[s.m.id]?.lastError) && (
            <p className="text-xs text-amber-300">
              {t.staleHint}
              {s.m.lastUpdated &&
                ` · ${new Date(s.m.lastUpdated).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', { hour12: false })}`}
            </p>
          )}
          <dl className="inspector-quote" aria-label={t.inspectorSnapshot}>
            <div>
              <dt>
                {t.latestPrice} · {s.currency || s.m.currency}
              </dt>
              <dd>{s.missing ? '--' : s.price.toFixed(2)}</dd>
            </div>
            <div>
              <dt>{t.changePct}</dt>
              <dd style={{ color: s.missing ? undefined : tint(s.pct) }}>
                {s.missing ? '--' : change(s.pct)}
              </dd>
            </div>
          </dl>
          <dl className="inspector-metrics">
            <div>
              <dt>{t.marketCap}</dt>
              <dd>{s.missing ? '--' : formatCap(s.marketCap, s.currency || s.m.currency, locale)}</dd>
            </div>
            <div>
              <dt>{turnoverLabel(feed?.marketMeta?.[s.m.id]?.source, locale)}</dt>
              <dd>
                {s.missing
                  ? '--'
                  : locale === 'en'
                    ? `${(s.turnover * 1e8).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 })} ${s.currency || s.m.currency}`
                    : s.m.id === 'CN'
                      ? `${s.turnover} 亿`
                      : `${s.turnover} 亿 ${s.currency || s.m.currency}`}
              </dd>
            </div>
            <div>
              <dt>{t.dataLabel}</dt>
              <dd>{s.missing ? t.dataMissing : t.dataLocal}</dd>
            </div>
          </dl>
          <button
            id="watch"
            type="button"
            aria-label={s.isWatch ? t.watchRemove : t.watchAdd}
            title={s.isWatch ? t.watchRemove : t.watchAdd}
            aria-pressed={s.isWatch}
            onClick={toggle}
          >
            <span aria-hidden="true">{s.isWatch ? '★' : '☆'}</span>
            {s.isWatch ? t.watchAdded : t.watchAdd}
          </button>
        </>
      )}
    </aside>
  )
}
