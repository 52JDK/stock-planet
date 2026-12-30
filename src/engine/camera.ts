import { createArcball, globeDistance, defaultTilt } from './arcball'
import * as THREE from 'three'
import { Vector3 as V } from 'three'
import { angular, clamp, coords, basis, R, rad, ll, smooth } from './geo'
import type { Market, Stock, Target } from '../market/types'
import type { HUDStore, Preset } from '../store'
import { messages, marketDisplayName } from '../i18n'
export type Navigation = ReturnType<typeof createNavigation>
export type Grab = { offsetX: number; offsetY: number; radius: number }
const { abs, cos, sin, PI, max, min, exp, sqrt } = Math
export function createNavigation(
  camera: THREE.PerspectiveCamera,
  markets: Market[],
  store: HUDStore,
  veil: { style: { opacity: string } },
  altitudePill: { textContent: string | null },
) {
  const ballControl = createArcball()
  const km = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 })
  let autoSpin = true
  const defaultLatitude = 28
  const cam = { x: 104, y: defaultLatitude, z: farZ(), yaw: 0, roll: defaultTilt, overhead: 0 },
    goal = { ...cam }
  let flight: { start: number; duration: number; from: typeof cam; cut: boolean } | null = null
  let marketTarget: Market | null = null
  let W = 1,
    H = 1
  function farZ() {
    const fill = 0.83 - 0.135 * smooth(0.55, 1, camera.aspect)
    return R * sqrt(1 + 1 / (fill * Math.tan((camera.fov / 2) * rad) * min(1, camera.aspect)) ** 2) - R
  }
  function deepSpaceZ() {
    return farZ() * 1.62
  }
  function nearby(x: number, y: number) {
    let n = ll(x, y)
    return markets.reduce((a, b) => (n.dot(a.n) > n.dot(b.n) ? a : b))
  }
  function cruise(on: boolean) {
    if (store.getState().cruising !== on) store.setState({ cruising: on })
  }
  let candidate: Market | null = null,
    hovered: Market | null = null,
    dwell = 0
  function clearHover() {
    candidate = hovered = null
    dwell = 0
  }
  function hoverMarket(hit: Market | null, dt: number, moved = true) {
    if (
      flight ||
      cam.z !== goal.z ||
      cam.z < globeDistance ||
      ballControl.held ||
      !store.getState().cruising
    ) {
      clearHover()
      return hit
    }
    // A market passing under an idle cursor should not interrupt a full orbit.
    if (!moved && hit !== candidate && hit !== hovered) hit = null
    if (ballControl.moving) {
      candidate = hit
      dwell = 0
      return hit
    }
    if (candidate !== hit) {
      candidate = hit
      dwell = 0
    } else dwell += dt
    // Bridge the small gap between a city's lights and its floating label.
    if (hit !== hovered && dwell >= (hit ? 0.12 : 0.18)) {
      hovered = hit
      if (hovered) {
        syncDisplayedPose()
        ballControl.pause(performance.now(), 0)
      }
    }
    return hovered ?? hit
  }
  function syncDisplayedPose() {
    if (filtering) ballControl.readView(cam, displayed)
    filtering = false
    Object.assign(goal, cam)
  }
  function stopCamera() {
    clearHover()
    ballControl.pause(performance.now())
    if (cam.z < globeDistance) cruise(false)
    syncDisplayedPose()
    if (flight) {
      flight = null
      veil.style.opacity = '0'
    }
    wheelAnchor = null
  }
  function indicate(preset: Preset | '') {
    if (store.getState().preset !== preset) store.setState({ preset })
  }
  function reduceMotion(calm: boolean) {
    if (flight) {
      Object.assign(cam, goal)
      flight = null
      veil.style.opacity = '0'
    }
    stopCamera()
    store.setState({ calm, cruising: !calm && autoSpin && cam.z >= globeDistance })
  }
  function fly(
    x: number,
    y: number,
    z: number,
    id: Preset | '' = '',
    yaw = 0.06,
    market: Market | null = null,
  ) {
    stopCamera()
    // Read longitude after taking over the displayed pose, not the pending drag target.
    if (id === 'world') x = cam.x
    marketTarget = market
    indicate(id)
    const { calm, overhead, selected } = store.getState()
    cruise(z >= globeDistance && autoSpin && !calm)
    let distance = Math.acos(clamp(ll(x, y).dot(ll(cam.x, cam.y)), -1, 1)) / rad
    Object.assign(goal, {
      x: cam.x + angular(x, cam.x),
      y,
      z,
      overhead: Number(z < globeDistance && (overhead || !!selected)),
      roll: id === 'world' || (z >= globeDistance && cam.z < globeDistance) ? defaultTilt : cam.roll,
      yaw: cam.yaw + angular(yaw / rad, cam.yaw / rad) * rad,
    })
    if (calm) {
      Object.assign(cam, goal)
      return
    }
    // Long lateral flyovers magnify peripheral motion. Fade between distant locations.
    const cut =
      (z < 90 && cam.z > 200 && abs(cam.roll) > 1.2) ||
      abs(goal.roll - cam.roll) > 1.2 ||
      distance > clamp(min(cam.z, z) * 0.55, 11, 44)
    const duration = cut ? 480 : clamp(580 + abs(Math.log(z / cam.z)) * 610 + distance * 32, 650, 2300)
    flight = { start: performance.now(), duration, from: { ...cam }, cut }
  }
  // Keep the original grazing shot. At nadir, leave room for the outer
  // districts and fit their east-west spread to the narrower screen axis.
  function arcZoom(m: Market) {
    return m.scale === 1 ? 48 : clamp(m.scale * 57, 8, 39)
  }
  function locationZoom(m: Market, aspect = camera.aspect) {
    const wide = m.groups.length > 3
    const spread = wide ? 76 : max(10.5, 74 * m.scale)
    return min(212, spread * max(1, (wide ? 1.28 : 0.84) / aspect))
  }
  // A portrait viewport can be much farther away at the same market framing.
  // Keep market picking and label fade tied to that framing, not raw altitude.
  function viewDepth(z: number) {
    if (!marketTarget || z <= 76 || z >= globeDistance) return z
    const fit = locationZoom(marketTarget)
    if (fit <= 76) return z
    return z <= fit ? 76 : 76 + ((z - fit) * (globeDistance - 76)) / (globeDistance - fit)
  }
  function enter(m: Market) {
    store.setState({ selected: null, overhead: true, spaceView: false })
    const preset = m.id === 'CN' ? 'horizon' : m.id === 'US' ? 'us' : ''
    fly(m.x, m.y, locationZoom(m), preset, 0.06, m)
  }
  function presetTo(name: Preset) {
    store.setState({ selected: null, overhead: true, spaceView: false })
    if (name === 'world') fly(cam.x, defaultLatitude, farZ(), name, 0)
    else if (name === 'eu') fly(68, 37, min(195, farZ() * 0.73), name, 0)
    else {
      const target = markets.find((m) => m.id === (name === 'us' ? 'US' : 'CN'))
      if (target) enter(target)
    }
  }
  function toggleOverhead() {
    const { overhead, selected, market, preset } = store.getState()
    if (selected || !market || viewDepth(goal.z) > 89) {
      enter(selected?.m ?? marketTarget ?? nearby(goal.x, goal.y))
    } else {
      store.setState({ overhead: !overhead })
      const source = overhead ? locationZoom(market) : arcZoom(market)
      const target = overhead ? arcZoom(market) : locationZoom(market)
      const z = Math.abs(goal.z - source) < 0.01 ? target : min(goal.z, target)
      fly(goal.x, goal.y, z, preset, 0.06, market)
    }
  }
  const axes = new THREE.Matrix3()
  const rendered = { x: cam.x, y: cam.y }
  let wheelAnchor: { x: number; y: number; lon: number; lat: number } | null = null,
    lastWheel = -Infinity
  // Integrate input immediately for picking, then interpolate the rendered pose
  // on the display clock so lower-rate pointer events do not staircase.
  const displayed = new THREE.Quaternion()
  let filtering = false
  function updateCamera(t: number, dt: number) {
    const { cruising, calm, selected, market: previousMarket } = store.getState()
    if (flight) {
      const { from, duration, start, cut } = flight,
        u = clamp((t - start) / duration),
        s = smooth(0, 1, u)
      if (cut) {
        veil.style.opacity = smooth(0, 0.45, min(u, 1 - u)).toFixed(3)
        if (u >= 0.5) Object.assign(cam, goal)
      } else {
        cam.roll = from.roll + (goal.roll - from.roll) * s
        cam.yaw = from.yaw + (goal.yaw - from.yaw) * s
        cam.x = from.x + (goal.x - from.x) * s
        cam.y = from.y + (goal.y - from.y) * s
        cam.z = from.z * (goal.z / from.z) ** s
        cam.overhead = from.overhead + (goal.overhead - from.overhead) * s
      }
      if (u >= 1) {
        Object.assign(cam, goal)
        flight = null
      }
    } else {
      if (cam.z >= globeDistance && cam.z === goal.z) {
        if (!hovered) ballControl.tick(cam, t, dt, cruising, calm)
        Object.assign(goal, cam)
      } else if (cruising && cam.z === goal.z && !calm) {
        goal.x = cam.x += min(dt, 0.04) * clamp(cam.z / 325, 0.014, 1) * 0.55
      }
      // Silky exponential zoom damping with clean convergence within 380ms.
      if (goal.z !== cam.z) {
        const mix = t - lastWheel >= 380 ? 1 : 1 - exp(-dt * 11)
        cam.z *= Math.pow(goal.z / cam.z, mix)
        cam.x += (goal.x - cam.x) * mix
        cam.y += (goal.y - cam.y) * mix
        cam.overhead += (goal.overhead - cam.overhead) * mix
        if (mix === 1) Object.assign(cam, goal)
      }
    }
    // Original 48 / .34 / (0,-1.8,-8) camera expressed in a local east-up-south frame.
    const f = basis(cam.x, cam.y),
      z = cam.z,
      k = smooth(0, 1, Math.log(z / 48) / Math.log(275 / 48)),
      near = smooth(7, 48, z) * (1 - k) * (1 - cam.overhead)
    const overheadPitch = PI / 2 - 14 * rad * smooth(25, 76, z)
    const localPitch = 0.34 + (overheadPitch - 0.34) * cam.overhead
    const pitch = localPitch + (PI / 2 - localPitch) * k
    const heading = cam.yaw * (1 - k) * (1 - cam.overhead)
    rendered.x = cam.x
    rendered.y = cam.y
    axes.set(f.east.x, f.east.y, f.east.z, f.n.x, f.n.y, f.n.z, f.south.x, f.south.y, f.south.z)
    const back = f.south.clone().multiplyScalar(cos(heading)).addScaledVector(f.east, sin(heading))
    const target = f.n
      .clone()
      .multiplyScalar(R - 1.8 * near)
      .addScaledVector(f.south, -8 * near)
    camera.position
      .copy(target)
      .addScaledVector(back, z * cos(pitch))
      .addScaledVector(f.n, z * sin(pitch))
    camera.up.copy(f.n).multiplyScalar(cos(pitch)).addScaledVector(back, -sin(pitch))
    camera.lookAt(target)
    // North up when inspecting a market, arbitrary roll in space.
    const roll = cam.roll * smooth(76, globeDistance, viewDepth(z))
    if (roll) camera.rotateZ(roll)
    if (filtering && !calm && !flight && cam.z >= globeDistance && goal.z === cam.z) {
      const alpha = 1 - exp(-dt / 0.024)
      const gap = displayed.angleTo(camera.quaternion)
      if (gap < 0.00008 && !ballControl.held) filtering = false
      else {
        displayed.slerp(camera.quaternion, alpha)
        camera.quaternion.copy(displayed)
        camera.position.set(0, 0, R + cam.z).applyQuaternion(displayed)
      }
    } else filtering = false
    camera.updateMatrixWorld()
    const altitude = ((camera.position.length() - R) * 6371) / R
    let market = selected?.m ?? null
    if (!market && viewDepth(z) < 89) {
      if (marketTarget && f.n.dot(marketTarget.n) > cos(clamp(marketTarget.scale * 14, 2, 14) * rad)) {
        market = marketTarget
      } else {
        if (!flight) marketTarget = null
        const region = nearby(cam.x, cam.y)
        if (f.n.dot(region.n) > 0.978) market = region
      }
    }
    if (market !== previousMarket) store.setState({ market })
    const locale = store.getState().locale
    const vm = messages[locale].viewModes
    const prefix = market ? marketDisplayName(market.id, market.name, locale) + ' · ' : ''
    const view = selected
      ? vm.stock
      : z > farZ() * 1.15
        ? vm.deepSpace
        : z > 221
          ? vm.world
          : viewDepth(z) >= 89
            ? vm.region
            : cam.overhead > 0.55
              ? vm.overhead
              : z < 22
                ? vm.low
                : vm.horizon
    const status = prefix + view + ' · ' + km.format(altitude) + ' km'
    if (altitudePill.textContent !== status) altitudePill.textContent = status
  }
  function deselect(keepOverhead = false) {
    if (!store.getState().selected) return
    store.setState(keepOverhead ? { selected: null, overhead: true } : { selected: null })
  }
  function choose(s: Stock) {
    store.setState({ selected: s, spaceView: false })
    const [x, y] = coords(s.pos)
    // Keep comfortable aerial context around the focused stock.
    fly(x, y, clamp(s.m.scale * 26, 14, 32), '', 0, s.m)
  }
  function go(item: Target) {
    if ('stocks' in item) enter(item)
    else choose(item)
  }
  function toggleSpaceView(force?: boolean) {
    const next = force ?? !store.getState().spaceView
    store.setState({ spaceView: next, selected: null })
    if (next) {
      fly(cam.x, defaultLatitude, deepSpaceZ(), '', 0)
    } else {
      fly(cam.x, defaultLatitude, farZ(), 'world', 0)
    }
  }
  function escape() {
    const { cruising, selected, spaceView } = store.getState()
    if (spaceView) {
      toggleSpaceView(false)
      return
    }
    if (flight || cruising || ballControl.moving) {
      if (cam.z >= globeDistance && cruising) autoSpin = false
      stopCamera()
      cruise(false)
    } else if (selected) enter(selected.m)
    else presetTo('world')
  }
  function resize(width: number, height: number) {
    const target = marketTarget
    const previousFit =
      target && goal.overhead && !store.getState().selected ? locationZoom(target, W / H) : 0
    W = width
    H = height
    if (target && Math.abs(goal.z - previousFit) < 0.01) {
      goal.z = locationZoom(target)
      if (!flight) cam.z = goal.z
    }
    const { preset } = store.getState()
    if (preset === 'world' && (!flight || goal.z >= globeDistance)) {
      goal.z = farZ()
      if (!flight) cam.z = goal.z
    }
  }
  const ray = new THREE.Raycaster(),
    ball = new THREE.Sphere(new V(), R)
  function hit(x: number, y: number, radius = R) {
    ray.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, 1 - (y / H) * 2), camera)
    ball.radius = radius
    return ray.ray.intersectSphere(ball, new V())
  }
  // Manual zoom keeps its anchor for the duration of the gesture. There is no market snapping.
  function zoom(f: number, x = W / 2, y = H / 2, tag: Target | null = null, pinching = false) {
    const { calm, selected: observed, cruising } = store.getState()
    const now = performance.now()
    if (filtering || flight || (cruising && cam.z < globeDistance)) stopCamera()
    clearHover()
    if (cam.z < globeDistance) ballControl.pause(now)
    if (observed && f > 1 && goal.z * f > 36) deselect(true)
    const prev = goal.z
    const limit = pinching ? 1.2 : calm ? 0.35 : 0.95
    const maxZ = f > 1 || prev > farZ() ? deepSpaceZ() : farZ()
    goal.z = clamp(prev * f, max(4.2, cam.z * exp(-limit)), min(maxZ, cam.z * exp(limit)))
    if (goal.z === prev) return
    if (goal.z >= globeDistance) {
      if (!store.getState().overhead) store.setState({ overhead: true })
      marketTarget = null
    }
    const { overhead, selected } = store.getState()
    goal.overhead = Number(goal.z < globeDistance && (overhead || !!selected))
    cruise(goal.z >= globeDistance && autoSpin && !calm)
    if (goal.z < globeDistance) goal.y = clamp(goal.y, -84, 84)
    if (f < 1 && !observed) {
      if (
        !wheelAnchor ||
        now - lastWheel > 300 ||
        Math.hypot(x - wheelAnchor.x, y - wheelAnchor.y) > 64
      ) {
        const pt = tag && 'stocks' in tag ? tag.pos : hit(x, y)
        const centre = hit(W / 2, H / 2)
        if (
          pt &&
          centre &&
          pt.clone().normalize().dot(camera.position.clone().sub(pt).normalize()) > 0.12
        ) {
          const [lng, lat] = coords(pt),
            [cx, cy] = coords(centre)
          wheelAnchor = { x, y, lon: cam.x + angular(lng, cx), lat: cam.y + lat - cy }
        } else wheelAnchor = null
      }
      if (wheelAnchor) {
        const ratio = 1 - Math.pow(goal.z / prev, 1.28)
        const cap = min(36, prev * 0.16)
        goal.x += clamp(angular(wheelAnchor.lon, goal.x), -cap, cap) * ratio
        goal.y = clamp(goal.y + clamp(wheelAnchor.lat - goal.y, -cap, cap) * ratio, -84, 84)
      }
    } else wheelAnchor = null
    lastWheel = now
    if (pinching && store.getState().calm) Object.assign(cam, goal)
    indicate(abs(goal.z - farZ()) < 0.5 ? 'world' : '')
  }
  // Invert the camera's north-up surface frame at both cursor positions.
  // At the limb (or in empty sky) switch smoothly to centre-of-view motion.
  function pan(
    dx: number,
    dy: number,
    x = W / 2,
    y = H / 2,
    grab: Grab | null = null,
    now = performance.now(),
  ) {
    const { calm, selected: observed } = store.getState()
    if (!dx && !dy) return
    if (!ballControl.held || cam.z < globeDistance) stopCamera()
    if (observed) deselect(true)
    if (cam.z >= globeDistance) {
      if (grab) {
        x += grab.offsetX
        y += grab.offsetY
      }
      if (ballControl.held && !calm && !filtering) {
        displayed.copy(camera.quaternion)
        filtering = true
      }
      const keyboard = !ballControl.held
      if (keyboard) ballControl.begin(now, dy !== 0)
      ballControl.drag(cam, { x, y }, { x: x + dx, y: y + dy }, W, H, camera.fov, now)
      if (keyboard) ballControl.end(now, true)
      Object.assign(goal, cam)
      indicate(cam.z === farZ() ? 'world' : '')
      return
    }
    indicate('')
    const near = 1 - smooth(49, 145, cam.z)
    const gain = grab ? 1 : (calm ? 0.7 : 1) * (1 - 0.37 * near)
    dx *= gain
    dy *= gain
    if (grab) {
      x += grab.offsetX
      y += grab.offsetY
    }
    const centre = hit(W / 2, H / 2)
    const dist = centre ? centre.distanceTo(camera.position) : cam.z
    const factor = (2 * dist * Math.tan((camera.fov * rad) / 2)) / (H * R * rad)
    const latitude = cam.y * rad
    const roll = cam.roll * smooth(76, globeDistance, viewDepth(cam.z))
    const localX = dx * cos(roll) + dy * sin(roll)
    const localY = dy * cos(roll) - dx * sin(roll)
    const kx = factor / max(0.45, cos(latitude))
    const incidence = centre
      ? centre.clone().normalize().dot(camera.position.clone().sub(centre).normalize())
      : 1
    const ky = factor / max(0.4, incidence)
    let lon = -localX * kx,
      lat = localY * ky
    const a = hit(x, y, grab?.radius),
      b = hit(x + dx, y + dy, grab?.radius)
    if (a && b) {
      const local = b.clone().applyMatrix3(axes)
      const projected = Math.hypot(local.y, local.z)
      if (projected > abs(a.y) + 0.00001) {
        const alpha = Math.atan2(local.z, local.y) + Math.asin(a.y / projected)
        const beta =
          Math.atan2(a.x, a.z) - Math.atan2(local.x, local.y * cos(alpha) + local.z * sin(alpha))
        const grazing = b.clone().normalize().dot(camera.position.clone().sub(b).normalize())
        const w =
          (grab ? smooth(0.04, 0.18, grazing) : smooth(0.12, 0.37, grazing)) *
          smooth(0.35, 0.58, cos(latitude))
        const maxLon = (abs(localX) + 0.32 * abs(localY)) * kx * (grab ? 1.8 : 1.35)
        const maxLat = (abs(localY) + 0.32 * abs(localX)) * ky * (grab ? 1.65 : 1.25)
        lon += (clamp(angular(beta / rad, rendered.x), -maxLon, maxLon) - lon) * w
        lat += (clamp(alpha / rad - rendered.y, -maxLat, maxLat) - lat) * w
      }
    }
    cam.x += lon
    cam.y = clamp(cam.y + lat, -84, 84)
    Object.assign(goal, cam)
  }
  return {
    cam,
    go,
    escape,
    enter,
    fly,
    presetTo,
    toggleOverhead,
    toggleSpaceView,
    reduceMotion,
    stopCamera,
    updateCamera,
    hit,
    pan,
    zoom,
    nearby,
    locationZoom,
    get viewDepth() {
      return viewDepth(cam.z)
    },
    resize,
    hoverMarket,
    beginDrag(now = performance.now(), free = false) {
      stopCamera()
      ballControl.begin(now, free)
    },
    cancelMotion() {
      if (filtering) syncDisplayedPose()
      clearHover()
      ballControl.end(performance.now(), true)
    },
    endDrag(cancel = false, now = performance.now()) {
      ballControl.end(now, cancel || store.getState().calm)
    },
    get rotating() {
      return cam.z >= globeDistance && ballControl.moving
    },
    toggleCruise() {
      if (store.getState().calm) return
      const start = !store.getState().cruising
      stopCamera()
      if (cam.z >= globeDistance) autoSpin = start
      cruise(start)
      if (start) ballControl.pause(performance.now(), 0)
    },
  }
}
