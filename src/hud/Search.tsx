import { useState, useRef, useEffect, useMemo } from 'react'
import type { Universe, Target } from '../market/types'
import { searchTargets } from '../market/filters'
import { marketDisplayName, messages, stockDisplayName, type Locale } from '../i18n'

export function Search({
  locale = 'zh',
  data,
  onSelect,
}: {
  locale?: Locale
  data: Universe
  onSelect: (t: Target) => void
}) {
  const t = messages[locale]
  const [value, setValue] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const results = useMemo(() => searchTargets(data, value), [data, data.stocks, value])
  const clear = () => {
    setOpen(false)
    setValue('')
    setActive(0)
    input.current?.blur()
  }
  function pick(target: Target) {
    clear()
    onSelect(target)
  }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (!box.current?.contains(e.target as Node)) setOpen(false)
      },
      { signal },
    )
    window.addEventListener(
      'keydown',
      (e) => {
        if (
          e.key === '/' &&
          !e.ctrlKey &&
          !e.metaKey &&
          e.target !== input.current &&
          !document.querySelector('dialog[open]')
        ) {
          e.preventDefault()
          input.current?.focus()
        }
      },
      { signal },
    )
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (open) box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, active, value])
  return (
    <div
      className="stock-search-box relative pointer-events-auto"
      ref={box}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <input
        id="stock-search"
        type="text"
        placeholder={t.searchPlaceholder}
        className="hud-glass rounded-full pl-3 pr-7 py-1.5 text-[11px] text-white placeholder-slate-400 w-44 sm:w-52 focus:outline-none focus:border-sky-400/70"
        ref={input}
        value={value}
        autoComplete="off"
        aria-label={t.searchAria}
        role="combobox"
        aria-expanded={open}
        aria-controls="search-results"
        aria-activedescendant={open && results[active] ? 'hit-' + active : undefined}
        onChange={(e) => {
          setValue(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onClick={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape') {
            e.stopPropagation()
            clear()
            return
          }
          if (e.key === 'Enter' && results[active]) {
            pick(results[active])
            return
          }
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && results.length) {
            e.preventDefault()
            setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
          }
        }}
      />
      <button
        id="clear-search-btn"
        type="button"
        aria-label={t.searchClear}
        hidden={!value}
        onClick={clear}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white text-xs"
      >
        ×
      </button>
      <div
        id="search-results"
        hidden={!open}
        role="listbox"
        className="absolute right-0 top-full mt-1.5 w-64 max-h-64 overflow-y-auto custom-scroll hud-glass rounded-xl p-1.5 z-50 space-y-0.5"
      >
        {!results.length && t.searchEmpty}
        {results.map((target, i) => {
          const market = 'stocks' in target
          return (
            <button
              type="button"
              key={market ? target.id : target.key}
              tabIndex={-1}
              role="option"
              aria-selected={i === active}
              id={'hit-' + i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(target)}
            >
              <span>
                {market
                  ? marketDisplayName(target.id, target.name, locale)
                  : stockDisplayName(target.code, target.name, locale) + '　' + target.code}
              </span>
              <small>
                {market
                  ? `${target.count} ${t.stocksUnit}　↗`
                  : marketDisplayName(target.m.id, target.m.name, locale)}
              </small>
            </button>
          )
        })}
      </div>
    </div>
  )
}
