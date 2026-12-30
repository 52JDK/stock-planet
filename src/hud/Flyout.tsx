import { useEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  id: string
  title: string
  label: ReactNode
  className: string
  children: (close: () => void) => ReactNode
}

export function Flyout({ id, title, label, className, children }: Props) {
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)

  function close() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    const { signal } = controller
    const outside = (e: Event) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside, { signal })
    document.addEventListener('focusin', outside, { signal })
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          close()
        } else if (/^[1-4]$/.test(e.key)) {
          setOpen(false)
        } else if (e.key.startsWith('Arrow') && panel.current) {
          const items = Array.from(panel.current.querySelectorAll<HTMLButtonElement>('button:enabled'))
          if (!items.length) return
          e.preventDefault()
          const i = items.indexOf(document.activeElement as HTMLButtonElement)
          const step = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1
          items[i < 0 ? 0 : (i + step + items.length) % items.length].focus()
        }
      },
      { signal },
    )
    return () => controller.abort()
  }, [open])

  return (
    <div ref={wrapper} className="flyout">
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className={className + ' flyout-trigger rounded-full'}
        onClick={() => setOpen(!open)}
      >
        {label}
        <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 4.5 6 8l4-3.5" stroke="currentColor" strokeWidth="1.4" fill="none" />
        </svg>
      </button>
      {open && (
        <section ref={panel} id={id} aria-label={title} className="hud-menu custom-scroll">
          {children(close)}
        </section>
      )}
    </div>
  )
}
