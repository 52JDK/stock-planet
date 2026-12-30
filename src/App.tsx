import { useEffect, useMemo, useState, useRef, type CSSProperties } from 'react'
import { useStore } from 'zustand'
import { createPlanet, type Planet } from './engine/planet'
import { createMockUniverse, simulatePulse } from './market/mock'
import { applyLiveSnapshot, quoteApiBase, type FeedState, type LiveSnapshot } from './market/live'
import { createHUDStore, loadWatch, motionKey, savedMotion, watchKey } from './store'
import { Watchlist, type WatchMode } from './hud/Watchlist'
import { marketBreadth } from './market/summary'
import { Search } from './hud/Search'
import { Inspector } from './hud/Inspector'
import { Dock, type Action } from './hud/Dock'

const designSpots = [
  ['all', '全景夜灯'],
  ['leader', '核心龙头'],
  ['surge', '大涨异动'],
] as const
function setup() {
  const preference = matchMedia('(prefers-reduced-motion: reduce)')
  const saved = savedMotion()
  const savedWatch = loadWatch()
  return {
    preference,
    store: createHUDStore(saved === null ? preference.matches : saved === '1'),
    initialMode: savedWatch ? ('local' as const) : ('sample' as const),
    savedWatch,
    data: createMockUniverse(savedWatch),
  }
}

export default function App() {
  const [{ preference, store, data, initialMode, savedWatch }] = useState(setup)
  const state = useStore(store)
  const [feed, setFeed] = useState<FeedState>({ status: 'loading' })
  const [watchMode, setWatchMode] = useState<WatchMode>(initialMode)
  const [overviewOpen, setOverviewOpen] = useState(true)
  const spots = feed.status === 'live' ? [...designSpots, ['inflow', '成交活跃'] as const] : [...designSpots, ['inflow', '主力净流'] as const]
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
      console.error('无法初始化股票星球', error)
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
    let timer = 0
    let controller: AbortController | null = null
    async function loadSnapshot() {
      controller = new AbortController()
      try {
        const response = await fetch(`${quoteApiBase}/api/snapshot`, {
          signal: controller.signal,
          cache: 'no-store',
        })
        if (!response.ok) throw new Error(response.status === 503 ? '正在获取首轮全球行情' : `HTTP ${response.status}`)
        const snapshot = (await response.json()) as LiveSnapshot
        if (stopped) return
        const result = applyLiveSnapshot(data, snapshot, watchKeys.current)
        if (!result.applied) throw new Error(result.reason)
        store.setState((s) => ({ revision: s.revision + 1 }))
        setFeed({
          status: 'live',
          source: snapshot.source,
          asOf: snapshot.asOf,
          stale: snapshot.staleMarkets,
          open: snapshot.openMarkets || [],
          total: result.total,
        })
        timer = window.setTimeout(() => void loadSnapshot(), 30_000)
      } catch (error) {
        if (stopped || (error instanceof DOMException && error.name === 'AbortError')) return
        setFeed((prev) =>
          prev.status === 'live'
            ? { ...prev, error: String((error as Error).message || error) }
            : { status: 'offline', error: String((error as Error).message || error) },
        )
        timer = window.setTimeout(() => void loadSnapshot(), 3_000)
      }
    }
    void loadSnapshot()
    return () => {
      stopped = true
      controller?.abort()
      window.clearTimeout(timer)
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
  function toggleWatch() {
    const stock = state.selected
    if (!stock) return
    stock.isWatch = !stock.isWatch
    if (!stock.isWatch && watched.length === 1 && state.spotlight === 'watchlist') {
      store.setState({ spotlight: 'all' })
    }
    const keys = data.stocks.filter((s) => s.isWatch).map((s) => s.key)
    watchKeys.current = new Set(keys)
    try {
      localStorage.setItem(watchKey, JSON.stringify(keys))
      setWatchMode('local')
      notify(stock.isWatch ? '已加入自选 · 仅保存在此浏览器' : '已从自选移除')
    } catch {
      setWatchMode('session')
      notify('自选只在本次打开期间保留')
    }
    refresh()
  }
  function action(key: Action) {
    const nav = engine.current?.nav
    if (key === 'pulse') {
      if (feed.status === 'live') {
        notify('当前为全球行情快照，不能用模拟异动覆盖')
        return
      }
      simulatePulse(data.stocks)
      refresh()
      notify('已模拟一轮盘中异动')
      return
    }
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
      notify(next ? '已减弱动效 · 光效静止，机位直接切换' : '标准动效 · 全景自动旋转')
      return
    }
    store.setState({ [key]: next })
    if (key === 'rotation' && next) notify('蓝色低空航线 · 板块轮动示意')
    if (key === 'cross' && next) notify('紫色航线 · 产业链 / 跨市场联动，非资金转移')
  }
  if (failure)
    return (
      <p role="alert" className="p-6">
        无法启动地球。请检查浏览器是否支持 WebGL 和硬件加速，然后刷新页面。
      </p>
    )
  const colors = {
    '--up': state.cnColors ? '#ff5268' : '#14e8b4',
    '--down': state.cnColors ? '#14e8b4' : '#ff5268',
  } as CSSProperties
  const live = feed.status === 'live'
  const badge = live ? '全球行情' : feed.status === 'loading' ? '行情连接中' : '模拟行情'
  const badgeTitle = live
    ? `${feed.source} · ${new Date(feed.asOf || Date.now()).toLocaleTimeString('zh-CN', { hour12: false })} · 可能延迟${feed.error ? ' · 正在重试' : ''}`
    : feed.error || '正在连接行情服务'
  return (
    <div ref={root} className={state.calm ? 'calm' : ''} style={colors}>
      <div id="canvas-container" />
      <div id="labels-layer" />
      <div id="veil" />
      <header className="fixed top-3 left-3 right-3 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="hud-glass rounded-full px-3.5 py-1.5 flex items-center gap-2.5 pointer-events-auto">
          <span className="w-2 h-2 rounded-full bg-rose-400 live-dot"></span>
          <span className="text-xs font-semibold tracking-wider text-white">股票星球</span>
          <span
            title={badgeTitle}
            className="text-[9px] px-1.5 py-0.5 rounded-full bg-slate-800/80 text-slate-300 border border-slate-700/60"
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
          aria-label="聚光灯"
        >
          {spots.map(([key, name]) => (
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
              {name}
            </button>
          ))}
          <Watchlist
            stocks={watched}
            mode={watchMode}
            active={state.spotlight === 'watchlist'}
            toggle={() =>
              store.setState({ spotlight: state.spotlight === 'watchlist' ? 'all' : 'watchlist' })
            }
            onSelect={(s) => engine.current?.nav.go(s)}
          />
        </nav>
        <Search data={data} onSelect={(target) => engine.current?.nav.go(target)} />
      </header>
      <Dock
        state={state}
        total={data.stocks.length}
        live={live}
        markets={data.markets}
        breadth={breadth}
        overviewOpen={overviewOpen}
        toggleOverview={() => setOverviewOpen((open) => !open)}
        onMarket={(m) => engine.current?.nav.go(m)}
        inspector={
          <Inspector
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
      <div role="status" id="toast" className="hud-glass" hidden={!state.message}>
        {state.message}
      </div>
    </div>
  )
}
