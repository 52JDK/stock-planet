import type { Market, Stock } from '../market/types'
import type { FeedState } from '../market/live'
import { change, tint } from '../market/filters'
import { MarketOverview } from './MarketOverview'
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
            {s.live ? (s.sector ? ` · ${s.sector}` : '') : ` · ${s.c.name}`}
          </p>
          <dl className="inspector-quote" aria-label={s.live ? '行情快照' : '模拟行情'}>
            <div>
              <dt>
                {s.live ? '最新价' : '模拟价格'} · {s.currency || s.m.currency}
              </dt>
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
              <dt>{s.live && s.m.id !== 'CN' ? '成交额（估）' : '成交额'}</dt>
              <dd>
                {s.missing
                  ? '--'
                  : s.live && s.m.id !== 'CN'
                    ? `${s.turnover} 亿 ${s.currency || s.m.currency}`
                    : `${s.turnover} 亿`}
              </dd>
            </div>
            {s.live ? (
              <div>
                <dt>数据</dt>
                <dd>{s.missing ? '暂缺' : '公开快照'}</dd>
              </div>
            ) : (
              <div>
                <dt>主力净流</dt>
                <dd style={{ color: tint(s.netFlow) }}>{s.netFlow} 亿</dd>
              </div>
            )}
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
