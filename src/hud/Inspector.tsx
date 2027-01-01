import { PriceChart } from './PriceChart'
import { useState } from 'react'
import { compareStocks } from '../market/compare'
import { CompanyProfile } from './CompanyProfile'
import type { Market, Stock } from '../market/types'
import { turnoverLabel, hasDetailsApi, type FeedState } from '../market/live'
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
  const meta = s ? feed?.marketMeta?.[s.m.id] : undefined
  const quoteTime = meta?.lastUpdated ?? s?.m.lastUpdated
  return (
    <aside
      id="inspector-drawer"
      key={s?.key}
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
              <dd style={{ color: s.missing || s.pct === 0 ? undefined : tint(s.pct) }}>
                {s.missing ? '--' : s.pct === 0 ? '0.00%' : change(s.pct)}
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
              <dd>
                {s.missing
                  ? t.dataMissing
                  : s.retainedAt || feed?.error || meta?.lastError
                    ? t.staleHint
                    : t.dataLocal}
              </dd>
            </div>
          </dl>
          {quoteTime && !s.missing && !s.retainedAt && !feed?.error && !meta?.lastError && (
            <p className="inspector-meta">
              {meta?.sessionDate && (
                <span className="session-date">
                  {locale === 'zh' ? '最近交易日' : 'Latest session'} {meta.sessionDate} ·{' '}
                </span>
              )}
              {locale === 'zh' ? '同步' : 'Synced'}{' '}
              {new Date(quoteTime).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', {
                month: 'numeric',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}
            </p>
          )}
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
          <StockDetails key={s.key} stock={s} locale={locale} onSelect={onSelect} />
        </>
      )}
    </aside>
  )
}

function StockDetails({
  stock,
  locale,
  onSelect,
}: {
  stock: Stock
  locale: Locale
  onSelect: (s: Stock) => void
}) {
  const [tab, setTab] = useState<'history' | 'profile' | 'compare'>(
    hasDetailsApi ? 'history' : 'profile',
  )
  const zh = locale === 'zh'
  const comparison = tab === 'compare' ? compareStocks(stock) : null
  const gap = comparison ? Number((stock.pct - comparison.median).toFixed(2)) : 0
  return (
    <>
      <div className="detail-switch" role="group" aria-label={zh ? '个股详情' : 'Stock details'}>
        {hasDetailsApi && (
          <button type="button" aria-pressed={tab === 'history'} onClick={() => setTab('history')}>
            {zh ? '股价走势' : 'Chart'}
          </button>
        )}
        <button type="button" aria-pressed={tab === 'profile'} onClick={() => setTab('profile')}>
          {zh ? '公司档案' : 'Profile'}
        </button>
        <button type="button" aria-pressed={tab === 'compare'} onClick={() => setTab('compare')}>
          {zh ? '行情对比' : 'Compare'}
        </button>
      </div>
      {hasDetailsApi && (
        <div hidden={tab !== 'history'}>
          <PriceChart stock={stock} locale={locale} />
        </div>
      )}
      {tab === 'history' ? null : tab === 'profile' ? (
        <CompanyProfile key={locale} stock={stock} locale={locale} />
      ) : !comparison ? (
        <p className="inspector-meta">{zh ? '暂无可对比的行情' : 'No comparable quotes'}</p>
      ) : (
        <section className="stock-compare">
          <p>
            {comparison.sector
              ? zh
                ? '同市场 · 同板块'
                : 'Same market & sector'
              : zh
                ? '同市场 · 全部板块'
                : 'Same market · All sectors'}{' '}
            · {comparison.count.toLocaleString(locale)} {zh ? '只其他股票' : 'other stocks'}
          </p>
          <div className="compare-median">
            {zh ? '涨跌幅中位数' : 'Median change'}{' '}
            <strong style={{ color: tint(comparison.median) }}>{change(comparison.median)}</strong>
          </div>
          <p className="compare-gap">
            {gap === 0 ? (
              zh ? (
                '与中位数持平'
              ) : (
                'At the median'
              )
            ) : zh ? (
              <>
                比中位数{gap > 0 ? '高' : '低'} {Math.abs(gap).toFixed(2)} 个百分点
              </>
            ) : (
              <>
                {Math.abs(gap).toFixed(2)} pp {gap > 0 ? 'above' : 'below'} median
              </>
            )}
          </p>
          {comparison.peers.length > 0 && (
            <>
              <p>
                {comparison.close
                  ? zh
                    ? '市值最接近 · 点击定位'
                    : 'Closest by market cap · Select to locate'
                  : zh
                    ? '按市值排序 · 点击定位'
                    : 'Largest by market cap · Select to locate'}
              </p>
              {comparison.peers.map((s) => (
                <button type="button" key={s.key} onClick={() => onSelect(s)}>
                  <span>
                    {stockDisplayName(s.code, s.name, locale)}
                    <small>{s.code}</small>
                  </span>
                  <span>{formatCap(s.marketCap, s.currency, locale)}</span>
                  <b style={{ color: tint(s.pct) }}>{change(s.pct)}</b>
                </button>
              ))}
            </>
          )}
        </section>
      )}
    </>
  )
}
