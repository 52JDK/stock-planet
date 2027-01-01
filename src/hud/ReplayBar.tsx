import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { Locale } from '../i18n'
import { quoteApiBase, type LiveSnapshot, type FeedState } from '../market/live'
import { openReplay, playbackStep, timeIndex, type WindowDays } from '../market/replay'
import './replay.css'

type Archive = Awaited<ReturnType<typeof openReplay>>
const windows = [1, -1, 5, 30] as const
const speeds = [1, 2, 5, 10, 0.5]
const pad = (n: number) => String(n).padStart(2, '0')
function clock(t: string, full = false) {
  const d = new Date(t)
  const date = pad(d.getMonth() + 1) + '/' + pad(d.getDate())
  const time = pad(d.getHours()) + ':' + pad(d.getMinutes())
  return full ? d.getFullYear() + '/' + date + ' ' + time + ':' + pad(d.getSeconds()) : date + ' ' + time
}

export function ReplayIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 5v5h5M3.5 10a9 9 0 1 1 1 6.8M12 7v5l3 2" />
    </svg>
  )
}

export function ReplayBar({
  base,
  locale,
  feed,
  apply,
  close,
}: {
  base: LiveSnapshot
  locale: Locale
  feed: FeedState
  apply: (frame: LiveSnapshot) => void
  close: () => void
}) {
  const zh = locale === 'zh'
  const [archive, setArchive] = useState<Archive>()
  const [days, setDays] = useState<WindowDays>(1)
  const [at, seek] = useState('')
  const [playing, play] = useState(false)
  const [speed, rate] = useState(1)
  const [error, fail] = useState(false)
  const [retry, reload] = useState(0)
  const [today, setToday] = useState(() => new Date())
  const options = useMemo(
    () => windows.map((d) => timeIndex(archive?.timeline ?? [], d, today)),
    [archive, today],
  )
  const times = options[windows.indexOf(days)]
  const index = times.indexOf(at)
  const last = times.length - 1
  const ready = !!at && feed.replayAt === at
  const rangeLabels = zh ? ['今天', '昨天', '近5日', '近1月'] : ['Today', 'Yesterday', '5D', '1M']

  useEffect(() => {
    const c = new AbortController()
    openReplay(base, quoteApiBase + '/api/replay', c.signal)
      .then((value) => {
        if (c.signal.aborted) return
        const now = new Date()
        const initial = windows.find((w) => timeIndex(value.timeline, w, now).length > 1) ?? 30
        const slots = timeIndex(value.timeline, initial, now)
        setToday(now)
        setArchive(value)
        setDays(initial)
        seek(slots[slots.length - 1] ?? '')
      })
      .catch(() => {
        if (!c.signal.aborted) fail(true)
      })
    return () => c.abort()
  }, [base, retry])

  useEffect(() => {
    if (!archive || !at || ready || error) return
    const c = new AbortController()
    const timer = setTimeout(
      () => {
        archive
          .frame(at, c.signal)
          .then((frame) => {
            if (!c.signal.aborted) apply(frame)
          })
          .catch(() => {
            if (!c.signal.aborted) {
              fail(true)
              play(false)
            }
          })
      },
      playing ? 0 : 135,
    )
    return () => {
      clearTimeout(timer)
      c.abort()
    }
  }, [at, archive, apply, playing, ready, error])

  useEffect(() => {
    if (!playing || !ready) return
    if (index >= last) {
      play(false)
      return
    }
    const { target, delay } = playbackStep(index, last, speed)
    const timer = setTimeout(() => seek(times[target]), delay)
    return () => clearTimeout(timer)
  }, [playing, ready, speed, index, last, times])

  useEffect(() => {
    const pause = () => {
      if (document.hidden) play(false)
    }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [])

  function jumpToEnd(i: number) {
    play(false)
    setDays(windows[i])
    seek(options[i][options[i].length - 1])
  }
  function jump(n: number) {
    play(false)
    seek(times[n])
  }
  function start() {
    if (!playing && index === last) seek(times[0])
    play(!playing)
  }
  const title = zh ? '时光回溯' : 'Replay'
  const reset = zh ? '返回最新' : 'Back to live'
  const toggle = playing ? (zh ? '暂停' : 'Pause') : zh ? '播放' : 'Play'
  const label = zh ? '采集时间（本地时间）' : 'Capture time (local)'
  return (
    <section
      className="replay-bar hud-glass"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          close()
        }
      }}
    >
      <div className="replay-head">
        <strong>
          <ReplayIcon />
          {title}
        </strong>
        {archive && at && !error && (
          <div className="replay-windows">
            {windows.map((w, i) => (
              <button
                type="button"
                key={w}
                disabled={!options[i].length}
                aria-pressed={days === w}
                onClick={() => jumpToEnd(i)}
              >
                {rangeLabels[i]}
              </button>
            ))}
          </div>
        )}
        <button type="button" className="replay-live" onClick={close}>
          {reset}
          <span aria-hidden="true">↗</span>
        </button>
      </div>
      {error || !archive || !at ? (
        <div role="status" className="replay-message">
          {error
            ? zh
              ? '回放加载失败'
              : 'Could not load replay'
            : !archive
              ? zh
                ? '正在读取时间轴…'
                : 'Loading timeline…'
              : zh
                ? '近 30 天暂无归档'
                : 'No samples in 30 days'}
          {(error || archive) && (
            <button
              type="button"
              onClick={() => {
                fail(false)
                setArchive(undefined)
                seek('')
                reload((n) => n + 1)
              }}
            >
              {zh ? '重新读取' : 'Reload'}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="replay-info">
            <time dateTime={at} title={label}>
              {clock(at, true)}
            </time>
            <span>
              {!ready
                ? zh
                  ? '载入中…'
                  : 'Loading…'
                : zh
                  ? `${feed.populatedMarkets}/${feed.totalMarkets} 市场`
                  : `${feed.populatedMarkets}/${feed.totalMarkets} markets`}
            </span>
            <small>
              {zh ? '本地时间' : 'Local time'} · {index + 1}/{times.length}
            </small>
          </div>
          <div className="replay-transport">
            <button
              type="button"
              className="replay-step"
              aria-label={zh ? '上一帧' : 'Previous sample'}
              disabled={index <= 0}
              onClick={() => jump(index - 1)}
            >
              <svg viewBox="0 0 16 16">
                <path d="M2 2h2v12H2zm12 0L5 8l9 6z" />
              </svg>
            </button>
            <button
              type="button"
              className="replay-play"
              aria-label={toggle}
              title={toggle}
              disabled={!last}
              onClick={start}
            >
              <svg viewBox="0 0 16 16">
                <path d={playing ? 'M3 2h4v12H3zm6 0h4v12H9z' : 'M4 1l11 7-11 7z'} />
              </svg>
            </button>
            <button
              type="button"
              className="replay-step"
              aria-label={zh ? '下一帧' : 'Next sample'}
              disabled={index >= last}
              onClick={() => jump(index + 1)}
            >
              <svg viewBox="0 0 16 16">
                <path d="M12 2h2v12h-2zM2 2l9 6-9 6z" />
              </svg>
            </button>
            <div className="replay-rail">
              <input
                type="range"
                min={0}
                max={last}
                step={1}
                value={index}
                disabled={!last}
                aria-label={label}
                aria-valuetext={clock(at, true)}
                style={{ '--played': (last ? (100 * index) / last : 100) + '%' } as CSSProperties}
                onChange={(e) => jump(Number(e.target.value))}
                onPointerDown={() => play(false)}
              />
              <div>
                <span>{clock(times[0])}</span>
                <span>{last ? clock(times[last]) : zh ? '仅一帧' : 'Single sample'}</span>
              </div>
            </div>
            <button
              type="button"
              className="replay-speed"
              aria-label={zh ? '播放速度 ' + speed + ' 倍' : 'Playback speed ' + speed + '×'}
              onClick={() => rate(speeds[(speeds.indexOf(speed) + 1) % speeds.length])}
            >
              {speed}×
            </button>
          </div>
        </>
      )}
    </section>
  )
}
