import type { Market, Stock } from '../market/types'
import type { FeedState } from '../market/live'
import { change, tint } from '../market/filters'
import { marketBreadth } from '../market/summary'

export function MarketOverview({
  market,
  feed = null,
  onSelect,
  onWorld,
  onCollapse,
}: {
  market: Market
  feed?: FeedState | null
  onSelect: (stock: Stock) => void
  onWorld: () => void
  onCollapse: () => void
}) {
  const { rising, falling, flat, leader, laggard } = marketBreadth(market.stocks)
  const breadth = [
    { label: '上涨', value: rising, color: 'var(--up)' },
    { label: '下跌', value: falling, color: 'var(--down)' },
    { label: '平盘', value: flat, color: '#8095aa' },
  ]
  const movers = [
    { label: '领涨', stock: leader },
    { label: '领跌', stock: laggard },
  ]
  const updatedLabel = market.lastUpdated
    ? new Date(market.lastUpdated).toLocaleTimeString('zh-CN', { hour12: false })
    : null

  return (
    <>
      <div className="inspector-heading">
        <div>
          <span className="inspector-state">市场概览</span>
          <h2 id="market-overview-title">{market.name}</h2>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" className="market-world" onClick={onWorld} aria-label="返回太空全景">
            全景 ↗
          </button>
          <button
            type="button"
            className="market-world collapse-overview"
            aria-label="收起市场概览"
            title="收起市场概览"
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
          {feed?.status === 'offline' ? '行情服务离线，请启动 pnpm api' : '正在后台入库同步，请稍候…'}
        </p>
      ) : (
        <>
          <div className="market-overview-summary">
            <p className="inspector-meta">
              {market.count.toLocaleString()} 只 · {market.open ? '开市中' : '已闭市'}
            </p>
            <dl>
              <dt>平均涨跌</dt>
              <dd style={{ color: market.pct === 0 ? undefined : tint(market.pct) }}>
                {market.pct === 0 ? '0.00%' : change(market.pct)}
              </dd>
            </dl>
          </div>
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
                    <span>{stock.name}</span>
                    <strong style={{ color: tint(stock.pct) }}>{change(stock.pct)}</strong>
                  </button>
                ) : (
                  <span>暂无</span>
                )}
              </li>
            ))}
          </ul>
          {feed?.status === 'live' && (
            <p className="market-source">
              {feed.source}
              {updatedLabel ? ` · 更新于 ${updatedLabel}` : ''}
              {feed.stale?.includes(market.id) ? ' · 沿用库中上一轮快照' : ''}
            </p>
          )}
        </>
      )}
    </>
  )
}
