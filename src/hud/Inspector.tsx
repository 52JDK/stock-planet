import './company-card.css'
import { PriceChart } from './PriceChart'
import { formatPrice } from '../market/history'
import { SECTOR_ZH } from '../market/universe'
import { useLayoutEffect, useRef, useState } from 'react'
import { compareStocks } from '../market/compare'
import { CompanyProfile } from './CompanyProfile'
import type { Market, Stock } from '../market/types'
import { turnoverLabel, hasDetailsApi, type FeedState } from '../market/live'
import { change, tint } from '../market/filters'
import { marketDisplayName, messages, stockDisplayName, type Locale } from '../i18n'
import { MarketOverview } from './MarketOverview'

const englishSectors = new Map(Object.entries(SECTOR_ZH).map(([en, zh]) => [zh, en]))
const marks: Record<string, string> = {
  'CN-600519': 'moutai.ico',
  'CN-300750': 'catl.png',
  'HK-0700.HK': 'tencent.png',
  'CN-688981': 'smic.png',
  'HK-0981.HK': 'smic.png',
  'CN-002594': 'byd.ico',
  'HK-1211.HK': 'byd.ico',
  'US-AAPL': 'apple.png',
  'US-MSFT': 'microsoft.ico',
  'US-NVDA': 'nvidia.ico',
}

function CompanyMark({ stock, name }: { stock: Stock; name: string }) {
  const icon = marks[stock.key]
  const [failed, setFailed] = useState(false)
  const initial = name.match(/^[NC]?(\p{Script=Han})/u)?.[1] ?? Array.from(name.trim() || stock.code)[0]
  return icon && !failed ? (
    <img
      className="company-mark"
      src={import.meta.env.BASE_URL + 'marks/' + icon}
      alt=""
      width="44"
      height="44"
      onError={() => setFailed(true)}
      data-full={['tencent.png', 'apple.png', 'moutai.ico'].includes(icon)}
    />
  ) : (
    <span className="company-initial" aria-hidden="true">
      {initial}
    </span>
  )
}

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
  const drawer = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (drawer.current) drawer.current.scrollTop = 0
  }, [s?.key])
  const name = s ? stockDisplayName(s.code, s.name, locale) : ''
  const zh = locale === 'zh'
  const quoteTime = meta?.lastUpdated ?? s?.m.lastUpdated
  return (
    <aside
      id="inspector-drawer"
      ref={drawer}
      hidden={!s && !market}
      className={s ? 'stock-inspector company-card' : 'stock-inspector market-overview'}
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
          <header className="company-hero">
            <CompanyMark key={s.key} stock={s} name={name} />
            <div className="company-identity">
              <h2 id="inspector-title">{name}</h2>
              <p>
                {[
                  s.code,
                  marketDisplayName(s.m.id, s.m.name, locale),
                  zh ? s.sector : (englishSectors.get(s.sector) ?? s.sector),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <div className="company-actions">
              <button
                id="watch"
                type="button"
                aria-label={s.isWatch ? t.watchRemove : t.watchAdd}
                title={s.isWatch ? t.watchRemove : t.watchAdd}
                aria-pressed={s.isWatch}
                onClick={toggle}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M12 2.5 15 9l7 .9-5.1 4.9 1.3 7-6.2-3.5-6.2 3.5 1.3-7L2 9.9 9 9Z"
                    fill={s.isWatch ? 'currentColor' : 'none'}
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <button
                id="close-inspector-btn"
                aria-label={t.inspectorClose}
                onClick={close}
                type="button"
              >
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </button>
            </div>
          </header>
          <dl className="inspector-quote" aria-label={t.inspectorSnapshot}>
            <div>
              <dt className="sr-only">{t.latestPrice}</dt>
              <dd className="quote-price">
                {s.missing ? '—' : formatPrice(s.price)} <small>{s.currency || s.m.currency}</small>
              </dd>
            </div>
            <div className="quote-change">
              <dt>{zh ? '当日涨跌' : 'Day change'}</dt>
              <dd style={{ color: s.missing || !s.pct ? undefined : tint(s.pct) }}>
                {s.missing ? '—' : s.pct ? change(s.pct) : '0.00%'}
              </dd>
            </div>
          </dl>
          <div className="company-body">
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
            {s.missing && (
              <p className="text-xs text-amber-300">
                {t.dataLabel} · {t.dataMissing}
              </p>
            )}
            <StockDetails
              key={s.key}
              stock={s}
              locale={locale}
              onSelect={onSelect}
              showSession={!!meta && !meta.calendarUnknown && !meta.lastError && !feed?.error}
            />
            <dl className="inspector-metrics" data-wide={!zh || s.m.id !== 'CN'}>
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
            </dl>
            {quoteTime && !s.missing && !s.retainedAt && !feed?.error && !meta?.lastError && (
              <p className="quote-stamp" title={t.dataLocal}>
                {meta?.sessionDate && (
                  <span>
                    {locale === 'zh' ? '最近交易日' : 'Latest session'} {meta.sessionDate}
                  </span>
                )}
                <span>
                  {locale === 'zh' ? '同步' : 'Synced'}{' '}
                  {new Date(quoteTime).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', {
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                  })}
                </span>
              </p>
            )}
          </div>
        </>
      )}
    </aside>
  )
}

function StockDetails({
  stock,
  locale,
  onSelect,
  showSession,
}: {
  stock: Stock
  showSession: boolean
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
        {showSession && stock.m.open != null && (
          <span className="quote-session" data-open={stock.m.open}>
            {stock.m.open ? messages[locale].marketOpen : messages[locale].marketClosed}
          </span>
        )}
      </div>
      <div className="detail-panel">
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
              <strong style={{ color: comparison.median ? tint(comparison.median) : undefined }}>
                {comparison.median ? change(comparison.median) : '0.00%'}
              </strong>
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
                <p className="peer-heading">
                  <span>
                    {comparison.close
                      ? zh
                        ? '市值相近'
                        : 'Closest by market cap'
                      : zh
                        ? '市值排名'
                        : 'Largest by market cap'}
                  </span>
                  <span>{messages[locale].marketCap}</span>
                  <span>{messages[locale].changePct}</span>
                </p>
                {comparison.peers.map((s) => (
                  <button type="button" key={s.key} onClick={() => onSelect(s)}>
                    <span>
                      {stockDisplayName(s.code, s.name, locale)}
                      <small>{s.code}</small>
                    </span>
                    <span>{formatCap(s.marketCap, s.currency, locale)}</span>
                    <b style={{ color: s.pct ? tint(s.pct) : undefined }}>
                      {s.pct ? change(s.pct) : '0.00%'}
                    </b>
                  </button>
                ))}
              </>
            )}
          </section>
        )}
      </div>
    </>
  )
}
