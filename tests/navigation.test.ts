import { it, expect } from 'vitest'
import { PerspectiveCamera } from 'three'
import { createNavigation } from '../src/engine/camera'
import { angular, ll, coords } from '../src/engine/geo'
import { createHUDStore } from '../src/store'
import { createTestUniverse } from './fixtures'
const data = createTestUniverse()
function scene(calm = false) {
  const camera = new PerspectiveCamera(42, 1440 / 870, 0.02, 4800)
  const store = createHUDStore(calm)
  const veil = { style: { opacity: '0' } }
  const altitude = { textContent: '' }
  const nav = createNavigation(camera, data.markets, store, veil, altitude)
  nav.resize(1440, 870)
  const tick = (ms = 0) => nav.updateCamera(performance.now() + ms, 0.016)
  tick()
  return { nav, tick, store, altitude, veil, camera }
}
it('经纬度支持西半球并能跨越日期变更线走短弧', () => {
  const [x, y] = coords(ll(-122.5, 37.1))
  expect(x).toBeCloseTo(-122.5)
  expect(y).toBeCloseTo(37.1)
  expect(angular(-179, 179)).toBe(2)
  expect(angular(179, -179)).toBe(-2)
})
it('切换到 A 股镜头，手动拖动中断巡航，松手后没有惯性', () => {
  const { nav, tick, store, altitude } = scene()
  nav.presetTo('horizon')
  tick(3000)
  expect(altitude.textContent).toContain('中国 A 股')
  expect(store.getState().cruising).toBe(false)
  nav.toggleCruise()
  nav.pan(60, 5)
  const after = { ...nav.cam }
  expect(after.x).not.toBe(108)
  tick(200)
  tick(500)
  expect(nav.cam).toEqual(after)
  expect(store.getState().cruising).toBe(false)
})
it('缩放在有限时间内停下，避免继续漂移', () => {
  const { nav, tick } = scene()
  nav.presetTo('horizon')
  tick(3000)
  const initial = nav.cam.z
  nav.zoom(1.1)
  tick(420)
  const end = { ...nav.cam }
  expect(end.z).toBeCloseTo(initial * 1.1)
  tick(1000)
  expect(nav.cam).toEqual(end)
})
it('远距离切换时可中断并清除遮罩', () => {
  const { nav, veil, tick } = scene()
  nav.presetTo('us')
  tick(150)
  expect(Number(veil.style.opacity)).toBeGreaterThan(0)
  nav.escape()
  expect(veil.style.opacity).toBe('0')
  const pos = { ...nav.cam }
  tick(800)
  expect(nav.cam).toEqual(pos)
})
it('减弱动效模式直接切换全景、个股和所属市场', () => {
  const { nav, tick, store, altitude } = scene(true)
  nav.presetTo('world')
  tick()
  expect(altitude.textContent).toContain('太空全景')
  const stock = data.stocks.find((s) => s.key === 'US-NVDA')!
  nav.go(stock)
  tick()
  expect(store.getState().selected?.key).toBe('US-NVDA')
  expect(altitude.textContent).toContain('美国 · 个股视角')
  nav.escape()
  tick()
  expect(store.getState().selected).toBeNull()
  expect(altitude.textContent).toContain('美国 · 卫星俯视')
})

it('个股视角显示股票所属市场，即使地理位置更靠近另一个市场', () => {
  const { nav, tick, altitude } = scene(true)
  const stock = data.markets
    .find((m) => m.id === 'CN')!
    .stocks.find((s) => {
      const [lon, lat] = coords(s.pos)
      return nav.nearby(lon, lat).id !== 'CN'
    })!
  expect(stock).toBeDefined()
  nav.go(stock)
  tick()
  expect(altitude.textContent).toContain('中国 A 股 · 个股视角')
})

it('选中个股后从正上方看地表，并对准这只股票', () => {
  const { nav, tick, camera } = scene(true)
  const stock = data.stocks.find((s) => s.key === 'CN-600519')!
  nav.go(stock)
  tick()
  expect(camera.getWorldDirection(ll(0, 0)).dot(stock.normal)).toBeCloseTo(-1, 6)
  const { x, y } = stock.pos.clone().project(camera)
  expect(Math.hypot(x, y)).toBeLessThan(0.02)
})

it('市场俯视拉近时平滑过渡到正俯视', () => {
  const { nav, tick, camera } = scene(true)
  const angle = () => -camera.getWorldDirection(ll(0, 0)).dot(ll(nav.cam.x, nav.cam.y))
  nav.presetTo('horizon')
  tick()
  const marketAngle = angle()
  nav.zoom(0.8)
  tick(420)
  expect(angle()).toBeGreaterThan(marketAngle)
  expect(angle()).toBeLessThan(1)
  for (let step = 0; step < 4; step++) {
    nav.zoom(0.8)
    tick(420)
  }
  expect(angle()).toBeCloseTo(1, 6)
})

it('关闭个股返回同一市场默认的俯视机位', () => {
  const { nav, tick, camera, store, altitude } = scene(true)
  const stock = data.stocks.find((s) => s.key === 'CN-300308')!
  nav.presetTo('horizon')
  tick()
  expect(camera.getWorldDirection(ll(0, 0)).dot(stock.m.n)).toBeLessThan(-0.93)
  nav.go(stock)
  tick()
  nav.escape()
  tick()
  expect(store.getState().selected).toBeNull()
  expect(altitude.textContent).toContain('中国 A 股 · 卫星俯视')
  expect(camera.getWorldDirection(ll(0, 0)).dot(stock.m.n)).toBeLessThan(-0.93)
})

it('进入香港默认俯视并显示香港市场，切换弧面后仍保留同一市场', () => {
  const { nav, tick, store, altitude, camera } = scene(true)
  const hongKong = data.markets.find((m) => m.id === 'HK')!
  nav.go(hongKong)
  tick()
  expect(store.getState().market?.id).toBe('HK')
  expect(altitude.textContent).toContain('中国香港 · 卫星俯视')
  expect(camera.getWorldDirection(ll(0, 0)).dot(hongKong.n)).toBeLessThan(-0.93)
  nav.toggleOverhead()
  tick()
  expect(store.getState().market?.id).toBe('HK')
  expect(camera.getWorldDirection(ll(0, 0)).dot(hongKong.n)).toBeGreaterThan(-0.5)
  nav.presetTo('world')
  tick()
  expect(store.getState().market).toBeNull()
})

it('从太空连续缩放到近处默认以俯视浏览市场', () => {
  const { nav, tick, altitude } = scene(true)
  for (let step = 0; step < 10; step++) {
    nav.zoom(0.78)
    tick(420)
  }
  expect(altitude.textContent).toContain('卫星俯视')
})

it('默认全景持续自转并保持球心和尺寸，按下可锁住', () => {
  const { nav, tick, camera, store, altitude } = scene()
  expect(altitude.textContent).toContain('太空全景')
  expect(store.getState().cruising).toBe(true)
  const before = { ...nav.cam }
  tick()
  expect(nav.cam.x).toBeLessThan(before.x)
  expect(nav.cam.z).toBe(before.z)
  expect(camera.position.clone().set(0, 0, 0).project(camera).lengthSq()).toBeLessThan(1)
  const center = camera.position.clone().set(0, 0, 0).project(camera)
  expect(Math.hypot(center.x, center.y)).toBeLessThan(1e-8)
  nav.beginDrag()
  const locked = { ...nav.cam }
  tick(4000)
  expect(nav.cam).toEqual(locked)
  nav.endDrag()
  tick(1000)
  expect(nav.cam).toEqual(locked)
  tick(4100)
  expect(nav.cam.x).toBeLessThan(locked.x)
})
it('Shift 自由斜拖抓住球面上的点，旋转后仍指向同一点', () => {
  const { nav, tick } = scene()
  nav.beginDrag(performance.now(), true)
  const p = nav.hit(820, 500)!
  nav.pan(-110, 75, 820, 500)
  // The target stays geometrically exact while the visible orientation settles.
  for (let i = 1; i <= 24; i++) tick(i * 16)
  expect(nav.hit(710, 575)!.distanceTo(p)).toBeLessThan(1e-5)
  nav.endDrag(true)
})
it('暂停自转或减弱动效后保持静止，重新开启后可恢复', () => {
  const { nav, tick, store } = scene()
  nav.toggleCruise()
  const paused = { ...nav.cam }
  tick(8000)
  expect(nav.cam).toEqual(paused)
  nav.reduceMotion(true)
  nav.beginDrag()
  nav.pan(60, -20)
  nav.endDrag()
  const rest = { ...nav.cam }
  tick(6000)
  expect(nav.cam).toEqual(rest)
  expect(store.getState().cruising).toBe(false)
  nav.reduceMotion(false)
  tick(6000)
  expect(nav.cam).toEqual(rest)
  nav.toggleCruise()
  tick(6000)
  expect(nav.cam.x).not.toBe(rest.x)
})
it('进入近地视角暂停，拉回全球视角恢复自转', () => {
  const { nav, tick, store } = scene()
  nav.presetTo('us')
  tick(3000)
  expect(store.getState().cruising).toBe(false)
  nav.presetTo('world')
  tick(4000)
  tick(5000)
  expect(store.getState().cruising).toBe(true)
  const x = nav.cam.x
  tick(5100)
  expect(nav.cam.x).toBeLessThan(x)
})

it('滑行途中重新按住时沿用当前显示的朝向', () => {
  const { nav, tick, camera } = scene()
  const now = performance.now()
  nav.beginDrag(now)
  nav.pan(110, 35, 720, 435, null, now + 60)
  tick(60)
  nav.endDrag(false, now + 65)
  tick(82)
  const displayed = camera.quaternion.clone()
  nav.beginDrag(now + 83)
  tick(114)
  expect(displayed.angleTo(camera.quaternion)).toBeLessThan(1e-6)
})

it('从个股逐一定位全部市场，清除个股并对准目标', () => {
  const { nav, tick, store, altitude } = scene()
  nav.go(data.stocks[0])
  tick(3000)
  for (const market of data.markets) {
    nav.go(market)
    tick(3000)
    expect(store.getState().selected).toBeNull()
    expect(store.getState().market).toBe(market)
    expect(altitude.textContent).toContain(market.name)
    expect(nav.cam.z).toBeCloseTo(nav.locationZoom(market))
  }
})

it('市场全览覆盖所有行业中心，弧面仍用原来高度，手动拉近后调整窗口不重置', () => {
  const { nav, camera, tick, store } = scene(true)
  for (const [w, h] of [
    [1440, 870],
    [390, 844],
  ]) {
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    nav.resize(w, h)
    for (const market of data.markets) {
      nav.enter(market)
      tick()
      expect(store.getState().market).toBe(market)
      expect(nav.cam.z).toBeGreaterThan(market.scale === 1 ? 48 : Math.max(8, market.scale * 57))
      for (const c of market.groups) {
        const p = c.pos.clone().project(camera)
        expect(Math.abs(p.x)).toBeLessThan(0.89)
        expect(Math.abs(p.y)).toBeLessThan(0.82)
      }
      const overview = nav.cam.z
      nav.toggleOverhead()
      tick()
      if (market.scale === 1) expect(nav.cam.z).toBe(48)
      nav.toggleOverhead()
      tick()
      expect(nav.cam.z).toBeCloseTo(overview)
    }
  }
  nav.presetTo('horizon')
  tick()
  nav.zoom(0.85)
  tick(420)
  const z = nav.cam.z
  camera.aspect = 1.6
  nav.resize(1440, 900)
  tick()
  expect(nav.cam.z).toBe(z)
})

it('自由拖动后的普通手势锁住当前地轴，返回全景时保留经度并回正', () => {
  const { nav, tick } = scene(true)
  const initial = { ...nav.cam }
  nav.beginDrag(0, true)
  nav.pan(95, 75, 840, 420, null, 40)
  nav.endDrag(false, 44)
  const tilted = { ...nav.cam }
  expect(tilted.y).not.toBeCloseTo(initial.y)
  expect(tilted.roll).not.toBeCloseTo(initial.roll)
  nav.beginDrag(70)
  nav.pan(55, -65, 790, 430, null, 95)
  nav.endDrag(false, 98)
  expect(nav.cam.y).toBe(tilted.y)
  expect(nav.cam.roll).toBe(tilted.roll)
  const lon = nav.cam.x
  nav.presetTo('world')
  tick()
  expect(nav.cam.x).toBeCloseTo(lon)
  expect(nav.cam.roll).toBe(initial.roll)
  expect(nav.cam.y).toBe(initial.y)
})

it('稳定悬停才冻结，经过标牌间隙仍保持，离开后按原偏好恢复', () => {
  const { nav, store, tick } = scene()
  const m = data.markets[0]
  const initial = nav.cam.x
  for (let i = 0; i < 15; i++) {
    nav.hoverMarket(m, 0.016, false)
    tick(i * 16)
  }
  expect(nav.cam.x).toBeLessThan(initial)
  const before = nav.cam.x
  nav.hoverMarket(m, 0.016)
  nav.hoverMarket(m, 0.06, false)
  tick(320)
  expect(nav.cam.x).toBeLessThan(before)
  nav.hoverMarket(m, 0.07, false)
  const locked = nav.cam.x
  expect(store.getState().cruising).toBe(true)
  expect(nav.hoverMarket(null, 0.016)).toBe(m)
  expect(nav.hoverMarket(null, 0.1)).toBe(m)
  tick(430)
  expect(nav.cam.x).toBe(locked)
  nav.hoverMarket(m, 0.016)
  tick(500)
  expect(nav.cam.x).toBe(locked)
  nav.hoverMarket(null, 0.016)
  nav.hoverMarket(null, 0.1)
  expect(nav.hoverMarket(null, 0.1)).toBeNull()
  tick(800)
  expect(nav.cam.x).toBeLessThan(locked)
  nav.toggleCruise()
  nav.hoverMarket(m, 0.016)
  nav.hoverMarket(m, 0.2)
  nav.hoverMarket(null, 0.25)
  nav.presetTo('us')
  tick(3000)
  nav.presetTo('world')
  tick(3000)
  expect(store.getState().cruising).toBe(false)
  const paused = { ...nav.cam }
  tick(8000)
  expect(nav.cam).toEqual(paused)
})

it('惯性期间悬停不会锁住，失焦后清除惯性并保持画面连续', () => {
  const { nav, tick, camera } = scene()
  const t = performance.now()
  nav.beginDrag(t)
  nav.pan(180, 40, 720, 435, null, t + 36)
  nav.endDrag(false, t + 44)
  const before = nav.cam.x
  for (let i = 1; i <= 18; i++) {
    nav.hoverMarket(data.markets[0], 0.016)
    tick(44 + i * 16)
  }
  expect(nav.cam.x).toBeLessThan(before - 20)
  const v = camera.quaternion.clone()
  nav.cancelMotion()
  tick(380)
  expect(nav.rotating).toBe(false)
  expect(v.angleTo(camera.quaternion)).toBeLessThan(1e-6)
})
