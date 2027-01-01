import { useCallback, useEffect, useMemo, useState, useRef, type CSSProperties } from 'react'
import { useStore } from 'zustand'
import { introDuration } from './engine/dawn'
import { createPlanet, type Planet } from './engine/planet'
import { createEmptyUniverse, toggleWatchKey } from './market/universe'
import { feedHealth, readFeed } from './market/feed'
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
import { ReplayBar } from './hud/ReplayBar'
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
  const [liveFeed, setFeed] = useState<FeedState>({ status: 'loading' })
  const [archiveFeed, setArchiveFeed] = useState<FeedState>()
  const feed = archiveFeed ?? liveFeed
  const latest = useRef<LiveSnapshot | null>(null)
  const replayActive = useRef(false)
  const previousFrame = useRef<LiveSnapshot | null>(null)
  const [archiveBase, setArchiveBase] = useState<LiveSnapshot | null>(null)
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
  const [duration] = useState(() => introDuration(store.getState().calm))
  const [launched, setLaunched] = useState(duration === 0)

  const showSnapshot = useCallback(
    (snapshot: LiveSnapshot, previous?: LiveSnapshot) => {
      const result = applyLiveSnapshot(
        data,
        snapshot,
        watchKeys.current,
        store.getState().geoLayout,
        previous,
      )
      if (result.rebuilt) engine.current?.rebuild()
      store.setState((s) => ({ revision: s.revision + 1 }))
    },
    [data, store],
  )

  const showFrame = useCallback(
    (snapshot: LiveSnapshot) => {
      if (!replayActive.current) return
      showSnapshot(snapshot, previousFrame.current ?? undefined)
      previousFrame.current = snapshot
      const total = Object.values(snapshot.marketMeta ?? {}).reduce((sum, m) => sum + m.count, 0)
      setArchiveFeed({
        status: 'live',
        replayAt: snapshot.asOf,
        asOf: snapshot.asOf,
        source: snapshot.source,
        marketMeta: snapshot.marketMeta,
        populatedMarkets: snapshot.populatedMarkets,
        totalMarkets: snapshot.totalMarkets,
        total,
      })
    },
    [showSnapshot],
  )

  function toggleReplay() {
    if (!latest.current) return
    if (replayActive.current) {
      replayActive.current = false
      previousFrame.current = null
      showSnapshot(latest.current)
      setArchiveFeed(undefined)
      setArchiveBase(null)
    } else {
      replayActive.current = true
      setArchiveBase(latest.current)
    }
  }

  useEffect(() => {
    if (launched || failure) return
    const skip = (event: KeyboardEvent) => {
      if (
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.isComposing ||
        (event.key.length > 1 && !['Enter', 'Escape', 'Tab'].includes(event.key))
      )
        return
      event.preventDefault()
      event.stopPropagation()
      engine.current?.skipIntro()
    }
    window.addEventListener('keydown', skip, true)
    return () => window.removeEventListener('keydown', skip, true)
  }, [launched, failure])

  useEffect(() => {
    document.title = messages[state.locale].brand
    document.documentElement.lang = state.locale === 'zh' ? 'zh-CN' : 'en'
  }, [state.locale])

  useEffect(() => {
    const el = (selector: string) => root.current!.querySelector<HTMLElement>(selector)!
    try {
      engine.current = createPlanet(
        {
          intro: {
            duration,
            screen: el('#launch-screen'),
            finish: () => setLaunched(true),
          },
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
  }, [store, data, preference, duration])

  useEffect(() => {
    let stopped = false
    let pollTimer = 0
    let controller: AbortController | null = null
    const base = import.meta.env.VITE_MARKET_FEED?.replace(/\/$/, '')
    let current: Awaited<ReturnType<typeof readFeed>> | undefined
    async function loadStatic(signal: AbortSignal) {
      let response = await fetch(snapshotUrl, {
        signal,
        cache: useStaticSnapshot ? 'no-cache' : 'no-store',
      })
      if (
        !response.ok &&
        useStaticSnapshot &&
        !import.meta.env.VITE_SNAPSHOT_URL &&
        (location.hostname === '127.0.0.1' || location.hostname === 'localhost')
      ) {
        response = await fetch(`${quoteApiBase}/api/snapshot`, {
          signal,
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
      return (await response.json()) as LiveSnapshot
    }
    let pending = false
    async function loadSnapshot() {
      if (pending || stopped) return
      pending = true
      window.clearTimeout(pollTimer)
      controller = new AbortController()
      try {
        let snapshot: LiveSnapshot
        let fallback = false
        if (base) {
          try {
            snapshot = await readFeed(base, controller.signal, current)
          } catch (error) {
            if (current || stopped) throw error
            snapshot = await loadStatic(controller.signal)
            fallback = true
          }
        } else {
          snapshot = await loadStatic(controller.signal)
        }
        if (stopped) return
        if (current && snapshot.markets === current.markets) {
          current = snapshot as typeof current
          const health = feedHealth(current)
          setFeed((prev) => ({ ...prev, ...health }))
          pollTimer = window.setTimeout(() => void loadSnapshot(), 30_000)
          return
        }
        const firstCheck = base && !fallback && !current
        // Poll normally during playback, but only the timeline may change the scene.
        if (!previousFrame.current) showSnapshot(snapshot, current)
        latest.current = snapshot
        if (base && !fallback) current = snapshot as Awaited<ReturnType<typeof readFeed>>
        const populated = snapshot.populatedMarkets ?? Object.keys(snapshot.markets).length
        const totalMarkets = snapshot.totalMarkets ?? data.markets.length
        setFeed({
          status: 'live',
          source: snapshot.source,
          error: fallback ? 'Offline snapshot' : undefined,
          marketMeta: snapshot.marketMeta,
          asOf: snapshot.asOf,
          stale: snapshot.staleMarkets,
          ...(base && !fallback && !firstCheck ? feedHealth(snapshot) : {}),
          open: snapshot.openMarkets || [],
          populatedMarkets: populated,
          totalMarkets,
          total: Object.values(snapshot.markets).reduce((n, rows) => n + rows.length, 0),
        })
        pollTimer = window.setTimeout(
          () => void loadSnapshot(),
          firstCheck
            ? 0
            : base
              ? 30_000
              : useStaticSnapshot
                ? 60_000
                : populated < totalMarkets
                  ? 10_000
                  : 30_000,
        )
      } catch (error) {
        if (stopped) return
        const message = String((error as Error).message || error)
        setFeed((prev) =>
          prev.status === 'live' ? { ...prev, error: message } : { status: 'offline', error: message },
        )
        pollTimer = window.setTimeout(() => void loadSnapshot(), base ? 30_000 : 3_000)
      } finally {
        pending = false
      }
    }
    function resume() {
      if (document.visibilityState === 'visible' && base) void loadSnapshot()
    }
    document.addEventListener('visibilitychange', resume)
    void loadSnapshot()
    return () => {
      document.removeEventListener('visibilitychange', resume)
      stopped = true
      controller?.abort()
      window.clearTimeout(pollTimer)
    }
  }, [data, store, showSnapshot])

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
  const issue = feed.error === 'heartbeat' ? t.noHeartbeat : feed.error ? t.retrying : ''
  const warning = live && (issue || (feed.stale?.length ? t.delayed(feed.stale.length) : ''))
  const badge = feed.replayAt
    ? state.locale === 'zh'
      ? '历史回放'
      : 'Replay'
    : warning ||
      (syncing
        ? t.badgeSyncing(feed.populatedMarkets!, feed.totalMarkets!)
        : live
          ? t.badgeLive
          : feed.status === 'loading'
            ? t.badgeLoading
            : t.badgeOffline)
  const badgeTitle = live
    ? `${feed.source} · ${(feed.total ?? data.stocks.length).toLocaleString()} ${t.stocksUnit} · ${new Date(feed.asOf || Date.now()).toLocaleString(state.locale === 'zh' ? 'zh-CN' : 'en-US', { hour12: false })}${feed.stale?.length ? ` · ${t.staleHint} · ${feed.stale.join(', ')}` : ''}${feed.heartbeatAt ? ` · ${t.heartbeat} ${new Date(feed.heartbeatAt).toLocaleString(state.locale === 'zh' ? 'zh-CN' : 'en-US', { hour12: false })}` : ''}${issue ? ` · ${issue}` : ''}`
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
      <button
        id="launch-screen"
        type="button"
        hidden={launched}
        onClick={() => engine.current?.skipIntro()}
      >
        <span className="launch-content">
          <span className="launch-title">{t.brand}</span>
          {state.locale === 'zh' && <span className="launch-wordmark">STOCK PLANET</span>}
          <span className="launch-meta">
            {live && data.stocks.length > 0
              ? t.launchSynced(feed.populatedMarkets ?? 0, data.stocks.length)
              : feed.status === 'loading'
                ? t.marketSyncing
                : t.badgeOffline}
          </span>
        </span>
        <span className="launch-skip">
          {t.skipIntro} <span aria-hidden="true">›</span>
        </span>
      </button>
      <header className="hud-chrome fixed top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="hud-glass rounded-full px-3.5 py-1.5 flex items-center gap-2.5 pointer-events-auto">
          <span
            className={`w-2 h-2 rounded-full live-dot ${feed.replayAt ? 'bg-sky-400' : warning || !live ? 'bg-amber-400' : 'bg-rose-400'}`}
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
              title={key === 'inflow' ? t.activeHint : undefined}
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
            feed={feed}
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
        total={feed.total ?? data.stocks.length}
        toggleReplay={toggleReplay}
        timeline={
          archiveBase ? (
            <ReplayBar
              base={archiveBase}
              locale={state.locale}
              feed={feed}
              apply={showFrame}
              close={toggleReplay}
            />
          ) : null
        }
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
        onLabelMode={(labelMode) => store.setState({ labelMode })}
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
