import { Vector3 as V, type PerspectiveCamera } from 'three'
import type { Target, Universe, Stock } from '../market/types'
import { tint, change, getCapSize } from '../market/filters'
import type { HUDState } from '../store'
import type { Lights } from './lights'
import type { Navigation } from './camera'
import { R, clamp, smooth } from './geo'
import { pickStock, coreRadius } from './pickStock'
import { marketDisplayName, stockDisplayName } from '../i18n'
const { abs, max } = Math
export type Tag = HTMLButtonElement & {
  item?: Target | null
  content?: string
  _tx?: string
  _op?: string
  _pe?: string
}
export interface Bounds {
  header: HTMLElement
  footer: HTMLElement
  drawer: HTMLElement
}
export function createLabels(
  camera: PerspectiveCamera,
  labelsLayer: HTMLElement,
  { markets, cities, stocks }: Universe,
  { marks }: Lights,
  navigation: Navigation,
  bounds: Bounds,
) {
  const { cam, go } = navigation
  let hoveredStock: Stock | null = null
  const tooltip = document.createElement('div')
  tooltip.className = 'stock-hover'
  tooltip.hidden = true
  labelsLayer.appendChild(tooltip)
  const pointer = { x: -1000, y: -1000, moved: false, tag: null as Tag | null }
  const clear = () => {
    hoveredStock = null
    tooltip.hidden = true
    pointer.x = pointer.y = -1000
    pointer.moved = false
    pointer.tag = null
  }
  const track = (e: PointerEvent) => {
    const target = e.target
    if (e.pointerType !== 'mouse' || e.buttons || !(target instanceof Element)) return clear()
    if (!labelsLayer.contains(target) && target.parentElement?.id !== 'canvas-container') return clear()
    pointer.moved = true
    pointer.x = e.clientX
    pointer.y = e.clientY
    pointer.tag = target.closest<Tag>('button')
  }
  const events = new AbortController()
  const { signal } = events
  window.addEventListener('pointermove', track, { signal })
  window.addEventListener('pointerdown', clear, { signal })
  window.addEventListener('pointercancel', clear, { signal })
  window.addEventListener('blur', clear, { signal })
  document.documentElement.addEventListener('pointerleave', clear, { signal })
  let drewLines = false
  let labelOpacity = 1
  // Project labels in priority order. Use tangent-plane horizon to cull far side tags.
  const lines = document.createElement('canvas')
  lines.id = 'lines'
  labelsLayer.appendChild(lines)
  const ink = lines.getContext('2d')!,
    pool: Tag[] = [],
    q = new V(),
    tmpVec = new V()
  let W = 1,
    H = 1,
    topLimit = 56,
    bottomLimit = 800,
    drawerRect: DOMRect | null = null,
    drawerWasHidden = true,
    boundsDirty = true

  function refreshBounds() {
    topLimit = bounds.header.getBoundingClientRect().bottom + 6
    bottomLimit = bounds.footer.getBoundingClientRect().top - 6
    drawerWasHidden = bounds.drawer.hidden
    drawerRect = !drawerWasHidden ? bounds.drawer.getBoundingClientRect() : null
    boundsDirty = false
  }

  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          boundsDirty = true
        })
      : null
  if (ro) {
    ro.observe(bounds.header)
    ro.observe(bounds.footer)
    ro.observe(bounds.drawer)
  }

  function dispose() {
    tooltip.remove()
    events.abort()
    ro?.disconnect()
  }

  function resize(width: number, height: number) {
    W = lines.width = width
    H = lines.height = height
    boundsDirty = true
  }
  function project(p: V) {
    if (camera.position.dot(p) < R * R - 1) return
    q.copy(p).project(camera)
    if (abs(q.x) > 1 || abs(q.y) > 1 || abs(q.z) > 1) return
    const e = camera.matrixWorldInverse.elements
    const depth = -(e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14])
    return [
      ((q.x + 1) * W) / 2,
      ((1 - q.y) * H) / 2,
      (H * 0.5 * camera.projectionMatrix.elements[5]) / Math.max(1, depth),
    ]
  }
  function addTag() {
    let el: Tag = document.createElement('button')
    labelsLayer.appendChild(el)
    pool.push(el)
    el.onclick = (event) => {
      if (event.detail === 0 && el.item) go(el.item)
    }
    return el
  }
  let used: number, placed: number[][], observed: Stock | null
  function label(
    item: Target | null,
    xy: number[] | undefined,
    title: string,
    cls: string,
    opacity = 1,
    macro = false,
    sector?: number[],
  ) {
    if (!xy || opacity <= 0) return
    const [x, y] = xy,
      width = Array.from(title).reduce((a, t) => a + (t.charCodeAt(0) > 127 ? 12 : 7), macro ? 36 : 22),
      height = macro ? 30 : 26
    const focused = item !== null && item === observed
    const outside = macro && item && 'idx' in item && item.m.groups.length <= 3
    const side = x < W / 2 ? -1 : 1
    const shifts = outside
      ? [
          [side * 130, -50],
          [side * 150, 25],
          [side * 120, 70],
          [0, -100],
          [0, 100],
        ]
      : sector
        ? [
            [0, -6],
            [0, -24],
            [width * 0.52, -12],
            [-width * 0.52, -12],
            [0, 16],
            [0, sector[1] - y - 30],
          ]
        : macro
          ? [
              [0, -24],
              [0, 28],
              [-width * 0.66, -40],
              [width * 0.66, 38],
              [0, -65],
              [0, 65],
              [width, -16],
              [-width, 18],
              [width, -70],
              [-width, 65],
              [width * 1.5, 45],
              [-width * 1.5, -45],
            ]
          : focused
            ? [
                [0, -32],
                [0, 32],
                [width / 2 + 20, 0],
                [-width / 2 - 20, 0],
              ]
            : [[0, -6]]
    for (let [dx, dy] of shifts) {
      const cx = x + dx,
        cy = y + dy,
        l = cx - width / 2,
        r = l + width,
        t = cy - height / 2,
        b = t + height
      if (
        l < 8 ||
        r > W - 8 ||
        t < topLimit ||
        b > bottomLimit ||
        placed.some((a) => a[0] < r && a[2] > l && a[1] < b && a[3] > t)
      )
        continue
      if (sector) {
        // Dotted stems identify industry centres, distinct from solid flow paths.
        drewLines = true
        ink.save()
        ink.globalAlpha = opacity
        ink.lineWidth = 1
        ink.strokeStyle = '#b6e1ffb8'
        ink.beginPath()
        ink.arc(sector[0], sector[1], 4, 0, Math.PI * 2)
        ink.stroke()
        if (Math.abs(cy - sector[1]) > 20) {
          const sign = Math.sign(cy - sector[1])
          ink.setLineDash([2, 4])
          ink.beginPath()
          ink.moveTo(sector[0], sector[1] + sign * 7)
          ink.lineTo(cx, cy - sign * 11)
          ink.stroke()
        }
        ink.restore()
        placed.push([sector[0] - 6, sector[1] - 6, sector[0] + 6, sector[1] + 6])
      }
      if (macro || focused) {
        drewLines = true
        ink.beginPath()
        const gap =
          item && 'idx' in item ? Math.min(0.46, (getCapSize(item) * 0.48 + 2) / Math.hypot(dx, dy)) : 0
        ink.moveTo(x + dx * gap, y + dy * gap)
        ink.lineTo(cx, cy)
        ink.lineWidth = focused ? 1 : 0.8
        ink.strokeStyle = 'rgba(138,209,255,' + opacity * (focused ? 0.9 : 0.65) + ')'
        ink.stroke()
        if (macro && !gap) {
          ink.beginPath()
          ink.arc(x, y, 2, 0, 7)
          ink.fillStyle = '#93dffc'
          ink.fill()
        }
      }
      placed.push([l, t, r, b])
      const el = pool[used] || addTag()
      used++
      if (el.content !== title) {
        if (item && title.endsWith('%')) {
          const split = title.lastIndexOf(' ')
          const span = document.createElement('span')
          span.style.color = tint(item.pct)
          span.textContent = title.slice(split + 1)
          el.replaceChildren(title.slice(0, split + 1), span)
        } else el.textContent = title
        el.content = title
      }
      if (el.className !== cls) el.className = cls
      el.item = item
      if (el.hidden) el.hidden = false
      const tx = `translate3d(${Math.round(cx)}px,${Math.round(cy)}px,0) translate(-50%,-50%)`
      if (el._tx !== tx) {
        el.style.transform = tx
        el._tx = tx
      }
      const op = opacity.toFixed(2)
      if (el._op !== op) {
        el.style.opacity = op
        el._op = op
      }
      const pe = item && opacity > 0.45 ? 'auto' : 'none'
      if (el._pe !== pe) {
        el.style.pointerEvents = pe
        el._pe = pe
      }
      el.tabIndex = item ? 0 : -1
      return
    }
  }
  function labels(
    t: number,
    dt: number,
    state: HUDState,
    { hasWatch, extra, neighbors, leaders }: ReturnType<Lights['sync']>,
  ) {
    observed = state.selected
    const { beams, calm, market, labelMode } = state
    const showText = beams && labelMode !== 'dots'
    used = 0
    placed = []
    if (drewLines) {
      ink.clearRect(0, 0, W, H)
      drewLines = false
    }
    if (boundsDirty || bounds.drawer.hidden !== drawerWasHidden) refreshBounds()
    const drawer = drawerRect
    if (drawer) placed.push([drawer.left - 6, drawer.top - 6, drawer.right + 6, drawer.bottom + 6])
    const view = camera.view
    const targetY = observed ? H * 0.43 : H / 2
    const centerCovered = drawer && drawer.left < W / 2 + 24 && drawer.right > W / 2 - 24
    const clearY =
      drawer &&
      centerCovered &&
      (drawer.top < targetY + 36 || (market && !observed && cam.overhead > 0.55 && W < 850))
        ? Math.min(targetY, (topLimit + drawer.top) / 2)
        : targetY
    if (clearY < H / 2) {
      // Keep the map's center above the card when they share the same column.
      const offset = Math.round(H / 2 - clearY)
      if (!view?.enabled || view.fullWidth !== W || view.fullHeight !== H || view.offsetY !== offset)
        camera.setViewOffset(W, H, 0, offset, W, H)
    } else if (view?.enabled) camera.clearViewOffset()
    let wide = smooth(76, 136, navigation.viewDepth),
      low = 1 - smooth(18, 34, cam.z)
    const overhead = cam.overhead > 0.55 && navigation.viewDepth < 105
    for (let mk of marks) {
      const { stk: s, holder, mat, ring, scale, h } = mk
      const active =
        !observed &&
        (!market || s.m === market) &&
        showText &&
        s.active &&
        wide < 1 &&
        s.normal.dot(camera.position) > R - 0.01
      holder.visible = active && !overhead
      mk.xy = undefined
      if (!active) continue
      if (overhead) {
        mk.xy = project(s.pos)
        continue
      }
      let pulse = calm ? 0.26 : (t * 0.65 + s.idx * 0.15) % 1
      mat.uniforms.uOpacity.value = (1 - wide) * 0.82
      ring.material.opacity = (1 - wide) * (1 - pulse) * 0.95
      ring.scale.setScalar(scale * (1 + pulse * 2.4))
      const distance = s.pos.distanceTo(camera.position)
      holder.scale.setScalar(clamp(distance / 27, 0.11, 1))
      mk.xy = project(tmpVec.copy(s.pos).addScaledVector(s.normal, (h + 0.3) * holder.scale.y))
    }
    const symbol = (s: Stock) => {
      const name = stockDisplayName(s.code, s.name, state.locale)
      if (labelMode === 'code' || (labelMode === 'auto' && (s.m.id === 'US' || name.length > 10)))
        return s.code
      return name.length > 15 ? name.slice(0, 14) + '…' : name || s.code
    }
    const caption = (s: Stock) => symbol(s) + ' ' + change(s.pct)
    if (observed && wide < 1) {
      const xy = project(observed.pos)
      if (xy) {
        label(observed, xy, caption(observed), 'beacon-tag stock-focus-tag', 1 - wide)
        drewLines = true
        ink.beginPath()
        ink.arc(xy[0], xy[1], max(9, coreRadius(observed, xy) + 3), 0, 2 * Math.PI)
        ink.lineWidth = 1.5
        ink.strokeStyle = '#8ad1ff'
        ink.stroke()
      }
      if (showText) {
        for (const s of neighbors) {
          label(s, project(s.pos), caption(s), 'lod-tag stock-context-tag', 1 - wide)
          if (used >= (W < 560 ? 4 : 7)) break
        }
      }
    }
    const globe = smooth(200, 390, cam.z)
    labelOpacity += ((navigation.rotating ? 0 : 1) - labelOpacity) * (1 - Math.exp(-dt * 13))
    if (!state.spaceView && !observed && !market && wide > 0.1 && beams) {
      const projected = markets.flatMap((m) => {
        const xy = project(m.pos)
        return m.show && xy ? [{ m, xy }] : []
      })
      const distance = ({ xy }: { xy: number[] }) => Math.hypot(xy[0] - pointer.x, xy[1] - pointer.y)
      const tag = pointer.tag
      const tagged = tag && !tag.hidden && tag.matches(':hover') ? tag.item : null
      const nearest =
        projected.find((item) => item.m === tagged) ??
        projected.filter((item) => distance(item) < 48).sort((a, b) => distance(a) - distance(b))[0]
      const active = navigation.hoverMarket(nearest?.m ?? null, dt, pointer.moved)
      const hovered = projected.find((item) => item.m === active)
      if (hovered) projected.unshift(...projected.splice(projected.indexOf(hovered), 1))
      for (const item of projected) {
        const { m, xy } = item
        // Let the lights carry the overview. Hover reveals any region and
        // pausing rotation restores all badges for comparison.
        const compact = state.cruising && state.spotlight === 'all' && item !== hovered
        const alpha = wide * labelOpacity * (compact ? 1 - globe : 1)
        if (alpha > 0.03)
          label(
            m,
            xy,
            marketDisplayName(m.id, m.name, state.locale) + ' ' + change(m.pct),
            'beacon-tag market',
            alpha,
            true,
          )
      }
    } else navigation.hoverMarket(null, dt)
    if (showText && !state.spaceView && !market && !observed && wide > 0.5 && cam.z < 590) {
      const fade = smooth(0.5, 1, wide) * (1 - smooth(410, 590, cam.z))
      const limit = used + clamp(Math.floor((W * H) / 105000), 3, 12)
      for (const s of leaders) {
        if (used >= limit || fade < 0.05) break
        const xy = project(s.pos)
        if (!xy || s.normal.dot(tmpVec.copy(camera.position).sub(s.pos).normalize()) < 0.32) continue
        label(s, [xy[0], xy[1] - 10], symbol(s), 'lod-tag stock-symbol', fade)
      }
    }
    if (state.spaceView || pointer.tag || (!market && navigation.viewDepth > 77)) {
      hoveredStock = null
    } else if (pointer.moved) {
      hoveredStock = pickStock(stocks, project, pointer.x, pointer.y, state.spotlight !== 'all', 6)
    }
    tooltip.hidden = !hoveredStock
    if (hoveredStock) {
      const xy = project(hoveredStock.pos)
      if (
        !xy ||
        Math.hypot(xy[0] - pointer.x, xy[1] - pointer.y) > max(6, coreRadius(hoveredStock, xy)) ||
        (state.spotlight !== 'all' && !hoveredStock.active)
      ) {
        hoveredStock = null
        tooltip.hidden = true
      } else {
        const s = hoveredStock
        const text = `${s.code}  ${change(s.pct)} · ${stockDisplayName(s.code, s.name, state.locale)}`
        if (tooltip.textContent !== text) tooltip.textContent = text
        tooltip.style.borderColor = tint(s.pct)
        tooltip.style.left = `${clamp(xy[0], 114, W - 114)}px`
        tooltip.style.top = `${xy[1] < topLimit + 44 ? xy[1] + 16 : xy[1] - 44}px`
        drewLines = true
        ink.beginPath()
        ink.arc(xy[0], xy[1], max(6, coreRadius(s, xy) + 2), 0, Math.PI * 2)
        ink.lineWidth = 1.4
        ink.strokeStyle = '#ffffff'
        ink.stroke()
      }
    }
    pointer.moved = false
    if (!observed && showText && wide < 1) {
      const geoMode = Boolean(state.geoLayout && market && market.geoHubs.length > 0)
      const compactMarket = overhead && market && market.groups.length <= 3
      const districts = overhead && market && state.spotlight === 'all' && !geoMode
      if (geoMode && market) {
        for (const hub of market.geoHubs) {
          const xy = project(hub.pos)
          if (!xy) continue
          label(null, [xy[0], xy[1] - 19], hub.name, 'metro-label market-sector-label', 1 - wide)
        }
      } else if (districts && !compactMarket) {
        for (const city of market.groups) {
          const center = project(city.pos)
          if (!center) continue
          const caption = project(city.caption)
          if (!caption) continue
          const y = center[1] + clamp(caption[1] - center[1], 38, 76)
          label(
            null,
            [center[0], y],
            city.name,
            'metro-label market-sector-label',
            1 - wide,
            false,
            center,
          )
        }
      }
      const sectorCount = used
      let visible = marks.filter((a) => a.xy)
      visible.sort(
        (a, b) =>
          Number(b.stk.isWatch) - Number(a.stk.isWatch) || b.stk.marketCapUsd - a.stk.marketCapUsd,
      )
      for (let { stk: s, xy } of visible) {
        label(s, xy, caption(s), 'lod-tag stock-symbol', 1 - wide, overhead)
        if (overhead && used - sectorCount >= (compactMarket ? (W < 560 ? 2 : 4) : W < 560 ? 5 : 14))
          break
      }
      const detail =
        !compactMarket && low > 0 && (!market || cam.z < navigation.locationZoom(market) * 0.72)
      if (detail || state.spotlight !== 'all' || hasWatch) {
        const cap = used + clamp(Math.floor((W * H) / 66000), 5, 24)
        for (let s of extra) {
          if (market && s.m !== market) continue
          if (!s.isWatch && (state.spotlight === 'all' ? !detail : !s.active)) continue
          let xy = project(s.pos)
          if (!xy || s.pos.distanceTo(camera.position) > max(48, cam.z * 1.65)) continue
          label(
            s,
            xy,
            caption(s),
            'lod-tag stock-symbol',
            s.isWatch || state.spotlight !== 'all' ? 1 - wide : low,
          )
          if (used >= cap) break
        }
      }
      if (!districts && !geoMode)
        for (let c of cities) {
          if (market && c.m !== market) continue
          if (
            (c.caption.dot(camera.position) - R * R) / (R * c.caption.distanceTo(camera.position)) <
            0.085
          )
            continue
          label(
            null,
            project(c.caption),
            c.name,
            market ? 'metro-label market-sector-label' : 'metro-label',
            1 - wide,
          )
        }
    }
    for (let i = used; i < pool.length; i++) if (!pool[i].hidden) pool[i].hidden = true
  }
  return { labels, resize, project, dispose }
}
