import type { Stock } from '../market/types'
import { change, tint } from '../market/filters'
import { marketDisplayName, messages, stockDisplayName, type Locale } from '../i18n'
import { formatPrice } from '../market/history'
import type { FeedState } from '../market/live'
import { Flyout } from './Flyout'

export type WatchMode = 'sample' | 'local' | 'session'

export function Watchlist({
  locale = 'zh',
  stocks,
  feed,
  mode,
  active,
  toggle,
  onSelect,
}: {
  locale?: Locale
  stocks: Stock[]
  feed: FeedState
  mode: WatchMode
  active: boolean
  toggle: () => void
  onSelect: (s: Stock) => void
}) {
  const t = messages[locale]
  return (
    <Flyout
      id="watch-panel"
      title={t.watchTitle}
      className={'pill-btn' + (active ? ' active' : '')}
      label={
        <>
          <span aria-hidden="true">★</span> {t.watchShort} {stocks.length}
        </>
      }
    >
      {(close) => (
        <>
          <div className="menu-title">
            <strong>{t.watchTitle}</strong>
            <small>
              {mode === 'sample' ? t.watchSample : mode === 'local' ? t.watchLocal : t.watchSession}
            </small>
          </div>
          {stocks.length > 0 ? (
            <>
              <button
                className="watch-filter"
                type="button"
                aria-pressed={active}
                onClick={() => {
                  toggle()
                  close()
                }}
              >
                {active ? t.watchRestore : t.watchOnly}
              </button>
              {stocks.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className="quote-row"
                  onClick={() => {
                    onSelect(s)
                    close()
                  }}
                >
                  <span>
                    {stockDisplayName(s.code, s.name, locale)}
                    <small>
                      {marketDisplayName(s.m.id, s.m.name, locale)} · {s.code}
                    </small>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    {s.missing ? (
                      t.dataMissing
                    ) : (
                      <>
                        <b style={{ color: s.pct ? tint(s.pct) : undefined }}>
                          {s.pct ? change(s.pct) : '0.00%'}
                        </b>
                        <small>
                          {(feed.error || feed.marketMeta?.[s.m.id]?.lastError || s.retainedAt) && (
                            <span className="text-amber-300!" title={t.staleHint}>
                              {locale === 'zh' ? '旧值' : 'Stale'} ·{' '}
                            </span>
                          )}
                          {formatPrice(s.price)} {s.currency}
                        </small>
                      </>
                    )}
                  </span>
                </button>
              ))}
            </>
          ) : (
            <div className="empty-list">
              <p>{t.watchEmptyTitle}</p>
              <p>{t.watchEmptyHint}</p>
              <button
                type="button"
                className="watch-filter"
                onClick={() => {
                  close()
                  document.getElementById('stock-search')?.focus()
                }}
              >
                {t.searchStockBtn}
              </button>
            </div>
          )}
        </>
      )}
    </Flyout>
  )
}
