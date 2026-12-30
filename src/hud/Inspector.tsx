import type { Market, Stock } from '../market/types'
import type { FeedState } from '../market/live'
import { change, tint } from '../market/filters'
import { MarketOverview } from './MarketOverview'

function formatCap(cap: number, currency: string) {
  if (!cap || cap <= 0) return '--'
  const unit = currency === 'CNY' ? '' : ` ${currency}`
  if (cap >= 1e12) return `${(cap / 1e12).toFixed(2)} 万亿${unit}`
  if (cap >= 1e8) return `${(cap / 1e8).toFixed(1)} 亿${unit}`
  return `${(cap / 1e6).toFixed(1)} 百万${unit}`
}

export function Inspector({
  s,
  market,
  feed = null,
  close,
  toggle,
  onSelect,
  onWorld,
  onCollapse,
}: {
  s: Stock | null
  market: Market | null
  feed?: FeedState | null
  close: () => void
  toggle: () => void
  onSelect: (stock: Stock) => void
  onWorld: () => void
  onCollapse: () => void
}) {
  return (
    <aside
      id="inspector-drawer"
      hidden={!s && !market}
      className={s ? 'stock-inspector' : 'stock-inspector market-overview'}
      aria-labelledby={s ? 'inspector-title' : market ? 'market-overview-title' : undefined}
    >
      {!s && market && (
        <MarketOverview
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
              <span className="inspector-state">已定位</span>
              <h2 id="inspector-title">{s.name}</h2>
            </div>
            <button id="close-inspector-btn" aria-label="关闭个股" onClick={close} type="button">
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
            </button>
          </div>
          <p className="inspector-meta">
            {s.code} · {s.m.name}
            {s.hq ? ` · ${s.hq}` : ''}
            {s.sector ? ` · ${s.sector}` : ''}
          </p>
          <dl className="inspector-quote" aria-label="行情快照">
            <div>
              <dt>最新价 · {s.currency || s.m.currency}</dt>
              <dd>{s.missing ? '--' : s.price.toFixed(2)}</dd>
            </div>
            <div>
              <dt>涨跌幅</dt>
              <dd style={{ color: s.missing ? undefined : tint(s.pct) }}>
                {s.missing ? '--' : change(s.pct)}
              </dd>
            </div>
          </dl>
          <dl className="inspector-metrics">
            <div>
              <dt>总市值</dt>
              <dd>{s.missing ? '--' : formatCap(s.marketCap, s.currency || s.m.currency)}</dd>
            </div>
            <div>
              <dt>{s.m.id === 'CN' || s.m.id === 'HK' ? '成交额' : '成交额（估）'}</dt>
              <dd>
                {s.missing
                  ? '--'
                  : s.m.id === 'CN'
                    ? `${s.turnover} 亿`
                    : `${s.turnover} 亿 ${s.currency || s.m.currency}`}
              </dd>
            </div>
          </dl>
          <button
            id="watch"
            type="button"
            aria-label={s.isWatch ? '移出自选' : '加入自选'}
            title={s.isWatch ? '移出自选' : '加入自选'}
            aria-pressed={s.isWatch}
            onClick={toggle}
          >
            <span aria-hidden="true">{s.isWatch ? '★' : '☆'}</span>
            {s.isWatch ? '已加入自选' : '加入自选'}
          </button>
        </>
      )}
    </aside>
  )
}
