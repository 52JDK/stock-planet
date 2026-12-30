import { useEffect, useMemo, useState, useRef, type CSSProperties } from 'react'
import { useStore } from 'zustand'
import { createPlanet, type Planet } from './engine/planet'
import { createEmptyUniverse, toggleWatchKey } from './market/universe'
import { ProjectLinks } from './hud/ProjectLinks'
import {
  applyLiveSnapshot,
  quoteApiBase,
  snapshotUrl,
  useStaticSnapshot,
  type FeedState,
  type LiveSnapshot,
} from './market/live'
import { createHUDStore, loadWatch, motionKey, savedMotion, watchKey } from './store'
import { messages, saveLocale, type Locale } from './i18n'
import { Watchlist, type WatchMode } from './hud/Watchlist'
import { marketBreadth } from './market/summary'
import { Search } from './hud/Search'
import { Inspector } from './hud/Inspector'
import { Dock, type Action } from './hud/Dock'

const spotKeys = ['all', 'leader', 'surge', 'inflow'] as const

function setup() {
  const preference = matchMedia('(prefers-reduced-motion: reduce)')
  const saved = savedMotion()
  const savedWatch = loadWatch()
  return {
    preference,
    store: createHUDStore(saved === null ? preference.matches : saved === '1'),
    initialMode: savedWatch ? ('local' as const) : ('sample' as const),
    savedWatch,
    data: createEmptyUniverse(),
  }
}

export default function App() {
  const [{ preference, store, data, initialMode, savedWatch }] = useState(setup)
  const state = useStore(store)
  const t = messages[state.locale]
  const [feed, setFeed] = useState<FeedState>({ status: 'loading' })
  const [watchMode, setWatchMode] = useState<WatchMode>(initialMode)
  const [overviewOpen, setOverviewOpen] = useState(true)
  const { watched, breadth } = useMemo(
    () => ({
      watched: data.stocks.filter((s) => s.isWatch),
      breadth: marketBreadth(data.stocks),
    }),
    [data, state.revision],
  )
  const engine = useRef<Planet | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const timer = useRef<number>(0)
  const watchKeys = useRef<Set<string> | null>(savedWatch)
  const [failure, setFailure] = useState(false)
  const [launched, setLaunched] = useState(false)
  const [launchProgress, setLaunchProgress] = useState(0)
  const [minIntroDone, setMinIntroDone] = useState(() => store.getState().calm)

  useEffect(() => {
    if (state.calm) {
      setLaunchProgress(100)
      setMinIntroDone(true)
      const id = window.setTimeout(() => setLaunched(true), 180)
      return () => window.clearTimeout(id)
    }
    const duration = 2500
    const start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const elapsed = now - start
      const tNorm = Math.min(1, elapsed / duration)
      // Smooth ease-out curve that holds around 96% until live quotes or max timeout arrives
      const eased = 1 - Math.pow(1 - tNorm, 2.6)
      setLaunchProgress(Math.round(eased * 100))
      if (tNorm < 1) {
        raf = requestAnimationFrame(tick)
      } else {
        setMinIntroDone(true)
      }
    }
    raf = requestAnimationFrame(tick)
    const fallback = window.setTimeout(() => setLaunched(true), 3400)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(fallback)
    }
  }, [state.calm])

  useEffect(() => {
    if (!minIntroDone) return
    if (feed.status === 'live' || feed.status === 'offline') {
      setLaunchProgress(100)
      const id = window.setTimeout(() => setLaunched(true), 180)
      return () => window.clearTimeout(id)
    }
  }, [minIntroDone, feed.status])

  useEffect(() => {
    document.title = messages[state.locale].brand
    document.documentElement.lang = state.locale === 'zh' ? 'zh-CN' : 'en'
  }, [state.locale])

  useEffect(() => {
    const el = (selector: string) => root.current!.querySelector<HTMLElement>(selector)!
    try {
      engine.current = createPlanet(
        {
          container: el('#canvas-container'),
          labelsLayer: el('#labels-layer'),
          altitude: el('#altitude-pill'),
          veil: el('#veil'),
          header: el('header'),
          footer: el('footer'),
          drawer: el('#inspector-drawer'),
        },
        data,
        store,
      )
    } catch (error) {
      console.error('Failed to initialize Stock Planet', error)
      setFailure(true)
      return
    }
    const update = (e: MediaQueryListEvent) => {
      if (savedMotion() === null) engine.current?.nav.reduceMotion(e.matches)
    }
    preference.addEventListener('change', update)
    return () => {
      preference.removeEventListener('change', update)
      window.clearTimeout(timer.current)
      engine.current?.dispose()
      engine.current = null
    }
  }, [store, data, preference])

  useEffect(() => {
    let stopped = false
    let pollTimer = 0
    let controller: AbortController | null = null
    async function loadSnapshot() {
      controller = new AbortController()
      try {
        let response = await fetch(snapshotUrl, {
          signal: controller.signal,
          cache: useStaticSnapshot ? 'no-cache' : 'no-store',
        })
        if (
          !response.ok &&
          useStaticSnapshot &&
          !import.meta.env.VITE_SNAPSHOT_URL &&
          (location.hostname === '127.0.0.1' || location.hostname === 'localhost')
        ) {
          response = await fetch(`${quoteApiBase}/api/snapshot`, {
            signal: controller.signal,
            cache: 'no-store',
          })
        }
        if (!response.ok) {
          let detail =
            response.status === 503
              ? messages[store.getState().locale].marketSyncing
              : `HTTP ${response.status}`
          try {
            const payload = (await response.json()) as { error?: string }
            if (payload.error) detail = payload.error
          } catch {
            /* Ignore non-JSON error payload */
          }
          throw new Error(detail)
        }
        const snapshot = (await response.json()) as LiveSnapshot
        if (stopped) return
        const result = applyLiveSnapshot(data, snapshot, watchKeys.current, store.getState().geoLayout)
        if (result.rebuilt) engine.current?.rebuild()
        store.setState((s) => ({ revision: s.revision + 1 }))
        const populated = snapshot.populatedMarkets ?? Object.keys(snapshot.markets).length
        const totalMarkets = snapshot.totalMarkets ?? data.markets.length
        setFeed({
          status: 'live',
          source: snapshot.source,
          marketMeta: snapshot.marketMeta,
          asOf: snapshot.asOf,
          stale: snapshot.staleMarkets,
          open: snapshot.openMarkets || [],
          populatedMarkets: populated,
          totalMarkets,
          total: result.total,
        })
        pollTimer = window.setTimeout(
          () => void loadSnapshot(),
          useStaticSnapshot ? 60_000 : populated < totalMarkets ? 10_000 : 30_000,
        )
      } catch (error) {
        if (stopped || (error instanceof DOMException && error.name === 'AbortError')) return
        const message = String((error as Error).message || error)
        setFeed((prev) =>
          prev.status === 'live' ? { ...prev, error: message } : { status: 'offline', error: message },
        )
        pollTimer = window.setTimeout(() => void loadSnapshot(), 3_000)
      }
    }
    void loadSnapshot()
    return () => {
      stopped = true
      controller?.abort()
      window.clearTimeout(pollTimer)
    }
  }, [data, store])

  function notify(message: string) {
    store.setState({ message })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => store.setState({ message: '' }), 2300)
  }
  function refresh() {
    store.setState((s) => ({ revision: s.revision + 1 }))
  }
  function toggleLocale() {
    const next: Locale = state.locale === 'zh' ? 'en' : 'zh'
    saveLocale(next)
    store.setState({ locale: next })
  }
  function toggleWatch() {
    const stock = state.selected
    if (!stock) return
    const keys = toggleWatchKey(watchKeys.current, stock.key)
    watchKeys.current = keys
    stock.isWatch = keys.has(stock.key)
    if (!stock.isWatch && watched.length === 1 && state.spotlight === 'watchlist') {
      store.setState({ spotlight: 'all' })
    }
    try {
      localStorage.setItem(watchKey, JSON.stringify([...keys]))
      setWatchMode('local')
      notify(stock.isWatch ? t.toastAddedWatch : t.toastRemovedWatch)
    } catch {
      setWatchMode('session')
      notify(t.toastWatchSession)
    }
    refresh()
  }
  function action(key: Action) {
    const nav = engine.current?.nav
    if (key === 'cruising') {
      nav?.toggleCruise()
      return
    }
    if (key === 'overhead') {
      nav?.toggleOverhead()
      return
    }
    const next = !state[key]
    if (key === 'calm') {
      nav?.reduceMotion(next)
      try {
        localStorage.setItem(motionKey, next ? '1' : '0')
      } catch {
        /* In-memory preference still applies */
      }
      notify(next ? t.toastCalmOn : t.toastCalmOff)
      return
    }
    store.setState({ [key]: next })
    if (key === 'geoLayout') notify(next ? t.toastGeoOn : t.toastGeoOff)
    if (key === 'rotation' && next) notify(t.toastRotation)
    if (key === 'cross' && next) notify(t.toastCross)
  }

  if (failure)
    return (
      <p role="alert" className="p-6">
        {t.webglError}
      </p>
    )

  const colors = {
    '--up': state.cnColors ? '#ff5268' : '#14e8b4',
    '--down': state.cnColors ? '#14e8b4' : '#ff5268',
  } as CSSProperties

  const live = feed.status === 'live'
  const syncing =
    live &&
    feed.populatedMarkets !== undefined &&
    feed.totalMarkets !== undefined &&
    feed.populatedMarkets < feed.totalMarkets
  const warning = live && (feed.error ? t.retrying : feed.stale?.length ? t.delayed(feed.stale.length) : '')
  const badge = warning || (syncing
    ? t.badgeSyncing(feed.populatedMarkets!, feed.totalMarkets!)
    : live
      ? t.badgeLive
      : feed.status === 'loading'
        ? t.badgeLoading
        : t.badgeOffline)
  const badgeTitle = live
    ? `${feed.source} · ${data.stocks.length.toLocaleString()} ${t.stocksUnit} · ${new Date(feed.asOf || Date.now()).toLocaleString(state.locale === 'zh' ? 'zh-CN' : 'en-US', { hour12: false })}${feed.stale?.length ? ` · ${t.staleHint} · ${feed.stale.join(', ')}` : ''}${feed.error ? ` · ${t.retrying}` : ''}`
    : feed.error || t.badgeOfflineHint

  return (
    <div
      ref={root}
      className={state.calm ? 'calm' : ''}
      data-launching={!launched ? 'true' : undefined}
      data-space-view={state.spaceView ? 'true' : undefined}
      style={colors}
    >
      <div id="canvas-container" />
      <div id="labels-layer" />
      <div id="veil" />
      <div id="launch-screen" className={launched ? 'is-ready' : ''} aria-hidden={launched}>
        <div className="launch-content">
          <div className="launch-eclipse" aria-hidden="true">
            <svg viewBox="0 0 200 200" className="launch-eclipse-svg">
              <defs>
                <linearGradient
                  id="launchArcGrad"
                  gradientUnits="userSpaceOnUse"
                  x1="56"
                  y1="32"
                  x2="156"
                  y2="162"
                >
                  <stop offset="0%" stopColor="#1e6dff" stopOpacity="0.18" />
                  <stop offset="22%" stopColor="#4cc2ff" stopOpacity="0.92" />
                  <stop offset="46%" stopColor="#fff9ec" stopOpacity="1" />
                  <stop offset="68%" stopColor="#ffb347" stopOpacity="0.96" />
                  <stop offset="88%" stopColor="#38bdf8" stopOpacity="0.72" />
                  <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.12" />
                </linearGradient>
                <radialGradient id="launchSunFlare" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
                  <stop offset="16%" stopColor="#ffe7ba" stopOpacity="0.62" />
                  <stop offset="42%" stopColor="#ffa93a" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="#ff9a2e" stopOpacity="0" />
                </radialGradient>
                <filter id="launchArcGlow" x="-40%" y="-40%" width="180%" height="180%">
                  <feGaussianBlur stdDeviation="3.8" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {/* Subtle 360-degree dark-side orbital ring */}
              <circle
                cx="100"
                cy="100"
                r="68"
                fill="#000103"
                stroke="rgba(56, 189, 248, 0.22)"
                strokeWidth="0.9"
              />
              {/* Soft outer backlit aura tracing the sunrise limb */}
              <circle
                cx="100"
                cy="100"
                r="68"
                fill="none"
                stroke="url(#launchArcGrad)"
                strokeWidth="3.0"
                strokeLinecap="round"
                pathLength="100"
                transform="rotate(-118 100 100)"
                filter="url(#launchArcGlow)"
                className="launch-arc-glow"
              />
              {/* Razor-sharp incandescent sunrise rim */}
              <circle
                cx="100"
                cy="100"
                r="68"
                fill="none"
                stroke="url(#launchArcGrad)"
                strokeWidth="1.4"
                strokeLinecap="round"
                pathLength="100"
                transform="rotate(-118 100 100)"
                className="launch-arc-core"
              />
              {/* Crisp 1:30 sunrise peak glint */}
              <circle cx="148.1" cy="51.9" r="16" fill="url(#launchSunFlare)" className="launch-flare" />
            </svg>
          </div>
          <div className="launch-eyebrow">
            {state.locale === 'zh' ? 'STOCK PLANET' : 'GLOBAL MARKETS'}
          </div>
          <div className="launch-title">{t.brand}</div>
          <div className="launch-progress-wrap">
            <div className="launch-horizon" aria-hidden="true">
              <span
                className="launch-fill"
                style={{ width: `${Math.min(100, Math.max(4, launchProgress))}%` }}
              />
            </div>
            <div className="launch-meta">
              <span className="launch-sub">
                {launchProgress < 36
                  ? t.launchAligning
                  : live && launchProgress >= 78 && data.stocks.length > 0
                    ? t.launchSynced(feed.populatedMarkets ?? data.markets.length, data.stocks.length)
                    : t.launchSubtitle}
              </span>
              <span className="launch-pct">{String(launchProgress).padStart(2, '0')}%</span>
            </div>
          </div>
        </div>
      </div>
      <header className="hud-chrome fixed top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="hud-glass rounded-full px-3.5 py-1.5 flex items-center gap-2.5 pointer-events-auto">
          <span
            className={`w-2 h-2 rounded-full live-dot ${warning || !live ? 'bg-amber-400' : 'bg-rose-400'}`}
          />
          <span className="text-xs font-semibold tracking-wider text-white">{t.brand}</span>
          <span
            title={badgeTitle}
            className={`text-[9px] px-1.5 py-0.5 rounded-full bg-slate-800/80 border border-slate-700/60 ${warning ? 'text-amber-300' : 'text-slate-300'}`}
          >
            {badge}
          </span>
          <span className="hidden sm:inline text-[10px] text-slate-400">|</span>
          <span
            id="altitude-pill"
            className="hidden sm:inline text-[10px] text-sky-300 tabular-nums"
          ></span>
        </div>

        <nav
          className="hud-glass rounded-full p-1 flex items-center gap-0.5 pointer-events-auto"
          aria-label={t.spotLabel}
        >
          {spotKeys.map((key) => (
            <button
              key={key}
              data-spot={key}
              type="button"
              aria-pressed={state.spotlight === key}
              className={
                'pill-btn rounded-full font-medium ' + (state.spotlight === key ? 'active' : '')
              }
              onClick={() => store.setState({ spotlight: key })}
            >
              {t.spots[key]}
            </button>
          ))}
          <Watchlist
            locale={state.locale}
            stocks={watched}
            mode={watchMode}
            active={state.spotlight === 'watchlist'}
            toggle={() =>
              store.setState({ spotlight: state.spotlight === 'watchlist' ? 'all' : 'watchlist' })
            }
            onSelect={(s) => engine.current?.nav.go(s)}
          />
        </nav>
        <div className="header-tools flex items-center gap-1.5 pointer-events-auto">
          <ProjectLinks locale={state.locale} />
          <button
            type="button"
            id="locale-btn"
            onClick={toggleLocale}
            title={t.languageLabel}
            className="hud-glass rounded-full px-2.5 py-1.5 text-[10px] font-medium text-slate-200 hover:text-white hover:border-sky-400/60 transition-colors"
          >
            {state.locale === 'zh' ? 'EN' : '中文'}
          </button>
          <Search
            locale={state.locale}
            data={data}
            onSelect={(target) => engine.current?.nav.go(target)}
          />
        </div>
      </header>
      <Dock
        state={state}
        total={data.stocks.length}
        feed={feed}
        markets={data.markets}
        breadth={breadth}
        overviewOpen={overviewOpen}
        toggleOverview={() => setOverviewOpen((open) => !open)}
        onMarket={(m) => engine.current?.nav.go(m)}
        onToggleLocale={toggleLocale}
        inspector={
          <Inspector
            locale={state.locale}
            s={state.selected}
            market={overviewOpen ? state.market : null}
            feed={feed}
            onCollapse={() => setOverviewOpen(false)}
            toggle={toggleWatch}
            onSelect={(stock) => engine.current?.nav.go(stock)}
            onWorld={() => engine.current?.nav.presetTo('world')}
            close={() => {
              if (state.selected) engine.current?.nav.enter(state.selected.m)
            }}
          />
        }
        onFly={(id) => engine.current?.nav.presetTo(id)}
        onAction={action}
      />
      {state.spaceView && (
        <div className="space-view-pill hud-glass fixed bottom-5 left-1/2 -translate-x-1/2 z-30 rounded-full px-4 py-1.5 flex items-center gap-3 pointer-events-auto">
          <span className="text-[11px] text-sky-200/90">{t.spaceBanner}</span>
          <button
            type="button"
            onClick={() => engine.current?.nav.toggleSpaceView(false)}
            className="dock-btn rounded-full px-2.5 py-0.5 text-[11px]"
          >
            {t.spaceBackBtn}
          </button>
        </div>
      )}
      <div role="status" id="toast" className="hud-glass" hidden={!state.message}>
        {state.message}
      </div>
    </div>
  )
}
