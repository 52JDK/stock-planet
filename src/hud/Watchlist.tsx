import type { Stock } from '../market/types'
import { change, tint } from '../market/filters'
import { marketDisplayName, messages, stockDisplayName, type Locale } from '../i18n'
import { Flyout } from './Flyout'

export type WatchMode = 'sample' | 'local' | 'session'

export function Watchlist({
  locale = 'zh',
  stocks,
  mode,
  active,
  toggle,
  onSelect,
}: {
  locale?: Locale
  stocks: Stock[]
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
                  <b style={{ color: tint(s.pct) }}>{change(s.pct)}</b>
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
