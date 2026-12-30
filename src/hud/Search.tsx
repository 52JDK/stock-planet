import { useState, useRef, useEffect, useMemo } from 'react'
import type { Universe, Target } from '../market/types'
import { searchTargets } from '../market/filters'

export function Search({ data, onSelect }: { data: Universe; onSelect: (t: Target) => void }) {
  const [value, setValue] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const results = useMemo(() => searchTargets(data, value), [data, value])
  const clear = () => {
    setOpen(false)
    setValue('')
    setActive(0)
    input.current?.blur()
  }
  function pick(t: Target) {
    clear()
    onSelect(t)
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
      className="relative pointer-events-auto"
      ref={box}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <input
        id="stock-search"
        type="text"
        placeholder="搜市场 / 股票"
        className="hud-glass rounded-full pl-3 pr-7 py-1.5 text-[11px] text-white placeholder-slate-400 w-44 sm:w-52 focus:outline-none focus:border-sky-400/70"
        ref={input}
        value={value}
        autoComplete="off"
        aria-label="搜索市场、股票或代码"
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
        aria-label="清空搜索"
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
        {!results.length && '未找到匹配的市场或标的'}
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
              <span>{market ? target.name : target.name + '　' + target.code}</span>
              <small>{market ? target.count + ' 只　↗' : target.m.name}</small>
            </button>
          )
        })}
      </div>
    </div>
  )
}
