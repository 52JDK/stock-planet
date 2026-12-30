import { type HUDState, type Preset } from '../store'
import { useRef, type ReactNode } from 'react'
import type { Market } from '../market/types'
import { change, tint, marketAlias } from '../market/filters'
import type { marketBreadth } from '../market/summary'
import { Flyout } from './Flyout'

const layers = [
  ['beams', 'beams-btn', '光束标牌'],
  ['rotation', 'routes-btn', '板块轮动'],
  ['cross', 'cross', '跨市场联动'],
  ['daylight', 'day', '晨昏线'],
  ['calm', 'calm', '减弱动效'],
  ['cnColors', 'palette-btn', '红涨绿跌'],
] as const
const shortcuts = [
  ['world', '太空全景'],
  ['horizon', 'A 股'],
  ['us', '美股'],
] as const
const regions = [
  ['中国市场', ['CN', 'HK', 'TW']],
  ['亚太市场', ['JP', 'KR', 'SG', 'IN', 'AU', 'NZ', 'MY', 'ID', 'TH', 'VN', 'PK']],
  ['美洲市场', ['US', 'CA', 'BR', 'MX', 'AR', 'CL']],
  ['欧洲与中东', ['GB', 'EU', 'DE', 'CH', 'IT', 'SE', 'NO', 'DK', 'FI', 'PL', 'AT', 'GR', 'TR', 'ME', 'IL', 'EG']],
] as const

export type Action = (typeof layers)[number][0] | 'overhead' | 'pulse' | 'cruising'
interface Props {
  state: HUDState
  total: number
  live: boolean
  inspector: ReactNode
  markets: Market[]
  breadth: ReturnType<typeof marketBreadth>
  overviewOpen: boolean
  toggleOverview: () => void
  onFly: (p: Preset) => void
  onMarket: (m: Market) => void
  onAction: (key: Action) => void
}

export function Dock({
  state,
  total,
  live,
  inspector,
  markets,
  breadth,
  overviewOpen,
  toggleOverview,
  onFly,
  onMarket,
  onAction,
}: Props) {
  const help = useRef<HTMLDialogElement>(null)
  const { rising, falling, flat } = breadth
  const { market, selected, calm, cruising } = state
  const marketOverhead = !!market && state.overhead && !selected
  const inMarket = !!market && !selected
  const marketLabel =
    market && !['CN', 'US'].includes(market.id)
      ? marketAlias(market.id) || market.name
      : state.preset === 'eu'
        ? '欧亚'
        : '市场定位'
  return (
    <>
      <footer className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[96vw] pointer-events-auto">
        <div className="hud-glass dock-bar">
          <div className="global-breadth" title={'全球平盘 ' + flat + ' 只'}>
            <span>全球</span>
            <span className="up-text">
              涨 <strong id="stat-up">{rising.toLocaleString()}</strong>
            </span>
            <span className="breadth-track" aria-hidden="true">
              <i id="bar-up" style={{ flex: rising, background: 'var(--up)' }} />
              <i style={{ flex: flat }} />
              <i id="bar-down" style={{ flex: falling, background: 'var(--down)' }} />
            </span>
            <span className="down-text">
              跌 <strong id="stat-down">{falling.toLocaleString()}</strong>
            </span>
          </div>
          <div className="dock-group">
            {shortcuts.map(([p, label]) => (
              <button
                type="button"
                key={p}
                data-flight={p}
                aria-pressed={state.preset === p}
                onClick={() => onFly(p)}
                className="flight-btn dock-btn rounded-full"
              >
                {label}
              </button>
            ))}
            <Flyout
              id="market-panel"
              title="市场定位"
              className={'dock-btn' + (marketLabel !== '市场定位' ? ' active' : '')}
              label={
                <>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    stroke="currentColor"
                    fill="none"
                    aria-hidden="true"
                  >
                    <circle cx="8" cy="8" r="5" />
                    <circle cx="8" cy="8" r="1.4" />
                    <path d="M8 0v4m0 8v4M0 8h4m8 0h4" />
                  </svg>
                  {marketLabel}
                </>
              }
            >
              {(close) => (
                <>
                  <div className="menu-title">
                    <strong>市场定位</strong>
                    <small>{markets.length} 个市场 · {live ? '平均涨跌' : '模拟平均涨跌'}</small>
                  </div>
                  {regions.map(([region, ids]) => (
                    <div key={region} className="market-group">
                      <h3>{region}</h3>
                      <div className="market-options">
                        {ids.map((id) => {
                          const m = markets.find((item) => item.id === id)
                          if (!m) return null
                          return (
                            <button
                              key={id}
                              type="button"
                              data-market={id}
                              aria-current={market === m}
                              className="quote-row"
                              onClick={() => {
                                onMarket(m)
                                close()
                              }}
                            >
                              <span>{m.name}</span>
                              <b style={{ color: tint(m.pct) }}>{change(m.pct)}</b>
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                  <button
                    className="wide-action"
                    data-flight="eu"
                    aria-pressed={state.preset === 'eu'}
                    type="button"
                    onClick={() => {
                      onFly('eu')
                      close()
                    }}
                  >
                    欧亚区域俯瞰 <span>↗</span>
                  </button>
                </>
              )}
            </Flyout>
          </div>
          <div className="dock-group">
            {inMarket && (
              <button
                type="button"
                id="overview-btn"
                className="dock-btn rounded-full"
                aria-controls="inspector-drawer"
                aria-expanded={overviewOpen}
                title={overviewOpen ? '收起市场概览' : '展开市场概览'}
                onClick={toggleOverview}
              >
                概览
              </button>
            )}
            <button
              type="button"
              id="overhead-btn"
              onClick={() => onAction('overhead')}
              className="dock-btn rounded-full"
            >
              {marketOverhead ? '切到弧面' : '卫星俯视'}
            </button>
            <button
              id="cruise-btn"
              type="button"
              title={calm ? '请先关闭减弱动效' : '暂停或开启旋转'}
              disabled={calm}
              aria-pressed={cruising}
              onClick={() => onAction('cruising')}
              className="dock-btn rounded-full"
            >
              {state.preset === 'world' ? '自转' : '巡航'}
            </button>
            <Flyout
              id="layer-panel"
              title="图层与设置"
              className="dock-btn"
              label={
                <>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 16 16"
                    stroke="currentColor"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path d="m1 5 7-3.5L15 5l-7 3.5ZM1 8l7 3.5L15 8M1 11l7 3.5 7-3.5" />
                  </svg>
                  图层
                </>
              }
            >
              {(close) => (
                <>
                  <div className="menu-title">
                    <strong>图层与设置</strong>
                    <small>{live ? '全球公开行情快照' : '模拟行情'}</small>
                  </div>
                  {layers.map(([key, id, name]) => (
                    <button
                      key={id}
                      id={id}
                      type="button"
                      className="layer-switch"
                      aria-pressed={state[key]}
                      onClick={() => onAction(key)}
                    >
                      {name}
                      {key === 'cross' && <small>产业链联动</small>}
                      {key === 'cnColors' && !state.cnColors && <small>当前绿涨红跌</small>}
                      <i aria-hidden="true" />
                    </button>
                  ))}
                  {!live && (
                    <button
                      type="button"
                      id="pulse-btn"
                      className="wide-action"
                      onClick={() => {
                        onAction('pulse')
                        close()
                      }}
                    >
                      模拟盘中异动 <span>↗</span>
                    </button>
                  )}
                </>
              )}
            </Flyout>
            <button
              id="help"
              aria-label="操作说明"
              className="dock-btn rounded-full"
              onClick={() => help.current?.showModal()}
            >
              ?
            </button>
          </div>
        </div>
        {inspector}
      </footer>
      <dialog ref={help}>
        <button style={{ float: 'right' }} aria-label="关闭说明" onClick={() => help.current?.close()}>
          ✕
        </button>
        <b>股票星球 · {live ? '全球行情快照' : '模拟行情'}</b>
        <p>
          滚轮或双指缩放。指向一个市场滚动放大，或点击市场名飞入。按 1–4
          切换机位，点「市场定位」可直达各股市。方向键移动，＋ / − 缩放，Esc 暂停飞行或返回。按 / 搜索。
          点「概览」可展开或收起市场卡片。自选仅在当前浏览器保存，点顶部「自选」可查看名单并定位。近地默认卫星俯视。点「切到弧面」可切换镜头。选中个股时，附近标的仍可点选。
        </p>
        <p>
          全景左右拖动，快拨后松手有惯性，按稳再松手可刹车。按住 Shift 开始拖动可自由旋转，按 4
          回正。悬停市场光点或标牌时暂时停转，移开后恢复。点击「自转」可暂停并显示各市场标牌。近地拖动松手即停。「减弱动效」关闭自转与惯性，冻结脉冲和流光，直接切换机位。
        </p>
        <p>
          {markets.length} 个市场 · {total.toLocaleString()}{' '}
          只股票。{live ? '行情来自免费公开市场快照，可能延迟，成交额按成交量乘最新价估算。' : '当前为模拟占位行情。'}
          点位仅用于展示，不代表企业地址或精确行业分布。底图仅示意海陆，未绘制国界或行政区划。远近视角的每盏股票灯均按个股涨跌着色，市场徽章取已接入股票的平均涨跌幅。
        </p>
        <p>
          虚线标注行业聚落中心，蓝线为本市场行业轮动示意，紫线为跨市场产业联动。晨昏线按设备时间近似计算，非开市状态。{live ? '免费快照不含主力资金流。' : '行情及资金均为演示数据。'}
        </p>
        <p style={{ color: '#8195ab' }}>Three.js · Natural Earth / world-atlas 110m</p>
      </dialog>
    </>
  )
}
