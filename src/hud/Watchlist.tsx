import type { Stock } from '../market/types'
import { change, tint } from '../market/filters'
import { Flyout } from './Flyout'

export type WatchMode = 'sample' | 'local' | 'session'

export function Watchlist({
  stocks,
  mode,
  active,
  toggle,
  onSelect,
}: {
  stocks: Stock[]
  mode: WatchMode
  active: boolean
  toggle: () => void
  onSelect: (s: Stock) => void
}) {
  return (
    <Flyout
      id="watch-panel"
      title="我的自选"
      className={'pill-btn' + (active ? ' active' : '')}
      label={
        <>
          <span aria-hidden="true">★</span> 自选 {stocks.length}
        </>
      }
    >
      {(close) => (
        <>
          <div className="menu-title">
            <strong>我的自选</strong>
            <small>
              {mode === 'sample'
                ? '示例名单 · 修改后本机保存'
                : mode === 'local'
                  ? '仅保存在此浏览器'
                  : '仅本次打开有效'}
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
                {active ? '恢复全景夜灯' : '在地球上只看自选'}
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
                    {s.name}
                    <small>
                      {s.m.name} · {s.code}
                    </small>
                  </span>
                  <b style={{ color: tint(s.pct) }}>{change(s.pct)}</b>
                </button>
              ))}
            </>
          ) : (
            <div className="empty-list">
              <p>还没有自选股</p>
              <p>搜索或点选股票，在详情里点「加入自选」。</p>
              <button
                type="button"
                className="watch-filter"
                onClick={() => {
                  close()
                  document.getElementById('stock-search')?.focus()
                }}
              >
                搜索股票
              </button>
            </div>
          )}
        </>
      )}
    </Flyout>
  )
}
