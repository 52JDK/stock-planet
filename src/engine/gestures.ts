import { type Vector3 } from 'three'
import { globeDistance } from './arcball'
import { R, coords, clamp } from './geo'
import type { Stock, Target } from '../market/types'
import { presets, type HUDStore } from '../store'
import type { Lights } from './lights'
import type { Navigation, Grab } from './camera'
import type { Tag } from './labels'
const { exp, abs, max } = Math
type Pointer = { x: number; y: number; item?: Target | null; grab: Grab | null }
export function bindGestures(
  surfaces: HTMLElement[],
  store: HUDStore,
  nav: Navigation,
  { markers }: Lights,
  ALL_STOCKS: Stock[],
  project: (p: Vector3) => number[] | undefined,
  signal: AbortSignal,
) {
  const { hit, nearby, enter, fly, zoom, pan, go, presetTo } = nav
  const pointers = new Map<number, Pointer>()
  const getItem = (e: Event) => (e.target as Element).closest<Tag>('button')?.item
  function clickAt(x: number, y: number) {
    const state = store.getState()
    let p = hit(x, y)
    if (!p) {
      if (state.spaceView || nav.viewDepth >= 160) nav.toggleSpaceView()
      return
    }
    if (state.spaceView) {
      nav.toggleSpaceView(false)
      return
    }
    let [lon, lat] = coords(p)
    if (nav.viewDepth > 77 && !state.market) {
      const n = nearby(lon, lat)
      if (p.dot(n.n) / R > 0.96) enter(n)
      else fly(lon, lat, 48)
      return
    }
    let found = null,
      lim = 144
    const pool = state.market ? state.market.stocks : ALL_STOCKS
    for (let s of pool) {
      if (state.spotlight !== 'all' && !s.active) continue
      const xy = project(s.pos)
      if (!xy) continue
      let d = (xy[0] - x) ** 2 + (xy[1] - y) ** 2
      if (d < lim) {
        lim = d
        found = s
      }
    }
    if (found) go(found)
  }
  function wheel(e: WheelEvent) {
    const { calm } = store.getState()
    e.preventDefault()
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1)
    zoom(exp(clamp(dy * (calm ? 0.0008 : 0.00135), -0.32, 0.32)), e.clientX, e.clientY, getItem(e))
  }
  let moved = false,
    travel = 0
  const pinch = () => {
    const [a, b] = pointers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  function down(e: PointerEvent) {
    if (e.button !== 0) return
    nav.beginDrag(e.timeStamp, !pointers.size && e.pointerType === 'mouse' && e.shiftKey)
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const item = getItem(e)
    const marker = item && 'normal' in item ? markers.get(item) : undefined
    const anchor = item?.pos.clone()
    if (anchor && item && 'normal' in item && marker?.holder.visible)
      anchor.addScaledVector(item.normal, (marker.h + 0.3) * marker.holder.scale.y)
    const screen = anchor && project(anchor)
    const grab =
      screen && anchor
        ? { offsetX: screen[0] - e.clientX, offsetY: screen[1] - e.clientY, radius: anchor.length() }
        : null
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, item, grab })
    travel = 0
    moved = pointers.size > 1
  }
  function move(e: PointerEvent) {
    let old = pointers.get(e.pointerId)
    if (!old) return
    let dx = e.clientX - old.x,
      dy = e.clientY - old.y
    travel = abs(dx) + abs(dy)
    const length = pointers.size === 2 ? pinch() : 0
    if (travel > 4) moved = true
    if (moved && pointers.size === 1) pan(dx, dy, old.x, old.y, old.grab, e.timeStamp)
    if (!moved && pointers.size === 1) return
    old.x = e.clientX
    old.y = e.clientY
    if (length) {
      const [a, b] = pointers.values()
      zoom(length / max(1, pinch()), (a.x + b.x) / 2, (a.y + b.y) / 2, null, true)
    }
  }
  function up(e: PointerEvent) {
    const point = pointers.get(e.pointerId)
    if (!point) return
    if (pointers.size === 1) {
      if (e.clientX !== point.x || e.clientY !== point.y) move(e)
      if (!moved) {
        if (point.item) go(point.item)
        else clickAt(e.clientX, e.clientY)
      }
    }
    pointers.delete(e.pointerId)
    if (!pointers.size) nav.endDrag(!moved, e.timeStamp)
  }
  function cancel(e: PointerEvent) {
    if (pointers.delete(e.pointerId) && !pointers.size) nav.cancelMotion()
  }
  window.addEventListener(
    'blur',
    () => {
      pointers.clear()
      nav.cancelMotion()
    },
    { signal },
  )
  for (const surface of surfaces) {
    surface.addEventListener('wheel', wheel, { passive: false, signal })
    surface.addEventListener('pointerdown', down, { signal })
    surface.addEventListener(
      'pointermove',
      (e) => {
        if (!pointers.has(e.pointerId)) return
        const samples =
          pointers.size === 1 && nav.cam.z >= globeDistance ? e.getCoalescedEvents?.() : undefined
        if (samples?.length) {
          for (const point of samples) move(point)
        } else move(e)
      },
      { signal },
    )
    surface.addEventListener('pointerup', up, { signal })
    surface.addEventListener('lostpointercapture', cancel, { signal })
    surface.addEventListener('pointercancel', cancel, { signal })
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.isComposing ||
        document.querySelector('dialog[open]') ||
        e.target instanceof HTMLInputElement
      )
        return
      const { calm } = store.getState()
      if (e.key === 'Escape') {
        nav.escape()
        return
      }
      if (/^[1234]$/.test(e.key)) presetTo(presets[Number(e.key) - 1])
      if (e.key === '+' || e.key === '=') zoom(calm ? 0.89 : 0.83)
      if (e.key === '-') zoom(calm ? 1.12 : 1.2)
      if (e.key.startsWith('Arrow'))
        pan(
          e.key === 'ArrowLeft' ? 50 : e.key === 'ArrowRight' ? -50 : 0,
          e.key === 'ArrowUp' ? 50 : e.key === 'ArrowDown' ? -50 : 0,
        )
    },
    { signal },
  )
}
