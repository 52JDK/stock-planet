import { labelModes, type LabelMode, type HUDState, type Preset } from '../store'
import { useRef, type ReactNode } from 'react'
import type { Market } from '../market/types'
import { ReplayIcon } from './ReplayBar'
import { hasDetailsApi, type FeedState } from '../market/live'
import { change, tint, marketAlias } from '../market/filters'
import type { marketBreadth } from '../market/summary'
import { marketDisplayName, messages } from '../i18n'
import { Flyout } from './Flyout'
import { repository } from './ProjectLinks'

const layerKeys = [
  ['geoLayout', 'layout-btn'],
  ['beams', 'beams-btn'],
  ['rotation', 'routes-btn'],
  ['cross', 'cross'],
  ['daylight', 'day'],
  ['calm', 'calm'],
  ['cnColors', 'palette-btn'],
] as const
const shortcutKeys = ['world', 'horizon', 'us'] as const
const regions = [
  ['china', ['CN', 'HK', 'TW']],
  ['apac', ['JP', 'KR', 'SG', 'IN', 'AU', 'NZ', 'MY', 'ID', 'TH', 'VN', 'PK']],
  ['americas', ['US', 'CA', 'BR', 'MX', 'AR', 'CL']],
  [
    'emea',
    ['GB', 'EU', 'DE', 'CH', 'IT', 'SE', 'NO', 'DK', 'FI', 'PL', 'AT', 'GR', 'TR', 'ME', 'IL', 'EG'],
  ],
] as const

export type Action = (typeof layerKeys)[number][0] | 'overhead' | 'cruising'
interface Props {
  state: HUDState
  total: number
  feed: FeedState
  inspector: ReactNode
  timeline: ReactNode
  toggleReplay: () => void
  markets: Market[]
  breadth: ReturnType<typeof marketBreadth>
  overviewOpen: boolean
  toggleOverview: () => void
  onFly: (p: Preset) => void
  onMarket: (m: Market) => void
  onLabelMode: (mode: LabelMode) => void
  onAction: (key: Action) => void
  onToggleLocale: () => void
}

export function Dock({
  state,
  total,
  feed,
  inspector,
  timeline,
  toggleReplay,
  markets,
  breadth,
  overviewOpen,
  toggleOverview,
  onFly,
  onMarket,
  onLabelMode,
  onAction,
  onToggleLocale,
}: Props) {
  const help = useRef<HTMLDialogElement>(null)
  const t = messages[state.locale]
  const live = feed.status === 'live'
  const { rising, falling, flat } = breadth
  const { market, selected, calm, cruising } = state
  const marketOverhead = !!market && state.overhead && !selected
  const inMarket = !!market && !selected
  const marketLabel =
    market && !['CN', 'US'].includes(market.id)
      ? state.locale === 'en'
        ? marketDisplayName(market.id, market.name, 'en')
        : marketAlias(market.id) || market.name
      : state.preset === 'eu'
        ? t.eurasia
        : t.marketLocator
  return (
    <>
      <footer className="hud-chrome fixed bottom-3 left-1/2 -translate-x-1/2 z-20 max-w-[96vw] pointer-events-auto">
        {timeline}
        <div className="hud-glass dock-bar">
          <div className="global-breadth" title={t.globalFlatTitle(flat)}>
            <span>{t.global}</span>
            <span className="up-text">
              {t.up} <strong id="stat-up">{rising.toLocaleString()}</strong>
            </span>
            <span className="breadth-track" aria-hidden="true">
              <i id="bar-up" style={{ flex: rising, background: 'var(--up)' }} />
              <i style={{ flex: flat }} />
              <i id="bar-down" style={{ flex: falling, background: 'var(--down)' }} />
            </span>
            <span className="down-text">
              {t.down} <strong id="stat-down">{falling.toLocaleString()}</strong>
            </span>
          </div>
          <div className="dock-group">
            {shortcutKeys.map((p) => (
              <button
                type="button"
                key={p}
                data-flight={p}
                aria-pressed={state.preset === p}
                onClick={() => onFly(p)}
                className="flight-btn dock-btn rounded-full"
              >
                {t.shortcuts[p]}
              </button>
            ))}
            <Flyout
              id="market-panel"
              title={t.marketLocator}
              className={'dock-btn' + (marketLabel !== t.marketLocator ? ' active' : '')}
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
                    <strong>{t.marketLocator}</strong>
                    <small>{t.marketLocatorMeta(markets.length, live, total)}</small>
                  </div>
                  {regions.map(([regionKey, ids]) => (
                    <div key={regionKey} className="market-group">
                      <h3>{t.regions[regionKey]}</h3>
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
                              <span>{marketDisplayName(m.id, m.name, state.locale)}</span>
                              {m.count > 0 ? (
                                <b style={{ color: tint(m.pct) }}>{change(m.pct)}</b>
                              ) : (
                                <small>{feed.replayAt ? '—' : t.pendingSync}</small>
                              )}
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
                    {t.eurasiaOverview} <span>↗</span>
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
                title={overviewOpen ? t.collapseOverview : t.expandOverview}
                onClick={toggleOverview}
              >
                {t.overview}
              </button>
            )}
            <button
              type="button"
              id="overhead-btn"
              onClick={() => onAction('overhead')}
              className="dock-btn rounded-full"
            >
              {marketOverhead ? t.toArc : t.toOverhead}
            </button>
            <button
              id="cruise-btn"
              type="button"
              title={calm ? t.spinDisabledHint : t.spinHint}
              disabled={calm}
              aria-pressed={cruising}
              onClick={() => onAction('cruising')}
              className="dock-btn rounded-full"
            >
              {state.preset === 'world' ? t.spin : t.cruise}
            </button>
            <Flyout
              id="layer-panel"
              title={t.layersTitle}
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
                  {t.layers}
                </>
              }
            >
              {() => (
                <>
                  <div className="menu-title">
                    <strong>{t.layersTitle}</strong>
                    <small>{live ? t.layersLive : t.layersOffline}</small>
                  </div>
                  <div className="stock-mode" role="group" aria-label={t.stockLabels}>
                    {labelModes.map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={state.labelMode === mode}
                        onClick={() => onLabelMode(mode)}
                      >
                        {t.labelModes[mode]}
                      </button>
                    ))}
                  </div>
                  <div className="stock-key">
                    {t.sizeKey} · {t.lightKey}
                  </div>
                  {layerKeys.map(([key, id]) => (
                    <button
                      key={id}
                      id={id}
                      type="button"
                      className="layer-switch"
                      aria-pressed={state[key]}
                      onClick={() => onAction(key)}
                    >
                      {t.layerNames[key]}
                      {key === 'geoLayout' && !state.geoLayout && <small>{t.layerGeoHint}</small>}
                      {key === 'cross' && <small>{t.layerCrossHint}</small>}
                      {key === 'cnColors' && !state.cnColors && <small>{t.layerGreenUpHint}</small>}
                      <i aria-hidden="true" />
                    </button>
                  ))}
                  <button
                    type="button"
                    className="layer-switch"
                    aria-pressed={state.locale === 'en'}
                    onClick={onToggleLocale}
                  >
                    {t.languageLabel}
                    <small>{state.locale === 'zh' ? '简体中文' : 'English'}</small>
                    <i aria-hidden="true" />
                  </button>
                </>
              )}
            </Flyout>
            {hasDetailsApi && !timeline && (
              <button
                type="button"
                className="dock-btn replay-trigger"
                disabled={!live}
                onClick={toggleReplay}
                aria-label={state.locale === 'zh' ? '时光回溯' : 'Replay'}
                title={state.locale === 'zh' ? '时光回溯' : 'Replay'}
              >
                <ReplayIcon />
                <span>{state.locale === 'zh' ? '时光回溯' : 'Replay'}</span>
              </button>
            )}
            <button
              id="help"
              aria-label={t.helpAria}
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
        <button
          style={{ float: 'right' }}
          aria-label={t.helpClose}
          onClick={() => help.current?.close()}
        >
          ✕
        </button>
        <b>{t.helpTitle}</b>
        <p>{t.helpP1}</p>
        <p>{t.helpP2}</p>
        <p>{t.helpGlobe}</p>
        <p className="text-slate-400 text-xs leading-5">
          {t.dataSources}
          <br />
          Three.js · Natural Earth 50m / world-atlas 110m
          <br />
          <a href={repository} target="_blank" rel="noopener noreferrer">
            github.com/52JDK/stock-planet
          </a>
          {' · '}
          <a href={repository + t.creditsPath} target="_blank" rel="noopener noreferrer">
            {t.credits}
          </a>
        </p>
      </dialog>
    </>
  )
}
