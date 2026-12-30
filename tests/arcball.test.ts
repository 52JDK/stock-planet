import { it, expect } from 'vitest'
import { createArcball } from '../src/engine/arcball'
import { ll } from '../src/engine/geo'

it('自由旋转连续越过北极，球面方向不跳变', () => {
  const ball = createArcball(),
    pose = { x: 0, y: 80, z: 440, roll: 0 }
  ball.begin(0, true)
  let highest = 0
  for (let i = 0; i < 35; i++) {
    const before = ll(pose.x, pose.y)
    ball.drag(pose, { x: 720, y: 435 + i * 4 }, { x: 720, y: 439 + i * 4 }, 1440, 870, 42, i * 16)
    expect(ll(pose.x, pose.y).angleTo(before)).toBeLessThan(0.025)
    highest = Math.max(highest, pose.y)
  }
  expect(highest).toBeGreaterThan(89)
  expect(pose.y).toBeLessThan(80)
  expect(Math.abs(pose.roll)).toBeCloseTo(Math.PI)
})
it('轻拨后惯性按时间衰减，与刷新率无关，停住再放手无惯性', () => {
  function release(hz: number, delay: number) {
    const ball = createArcball(),
      pose = { x: 0, y: 20, z: 440, roll: 0 }
    ball.begin(0)
    ball.drag(pose, { x: 720, y: 435 }, { x: 750, y: 435 }, 1440, 870, 42, 32)
    const start = pose.x
    ball.end(32 + delay)
    for (let i = 0; i < 4 * hz; i++)
      ball.tick(pose, 32 + delay + (1000 * (i + 1)) / hz, 1 / hz, false, false)
    expect(ball.moving).toBe(false)
    return start - pose.x
  }
  expect(release(60, 0)).toBeGreaterThan(10)
  expect(release(60, 0)).toBeCloseTo(release(120, 0), 1)
  expect(release(60, 180)).toBe(0)
})

it('快拨后持续减速，短暂停顿可刹车，反向操作不沿原方向滑行', () => {
  const ball = createArcball(),
    pose = { x: 0, y: 0, z: 440, roll: 0 }
  ball.begin(0)
  ball.drag(pose, { x: 720, y: 435 }, { x: 810, y: 435 }, 1440, 870, 42, 48)
  ball.drag(pose, { x: 810, y: 435 }, { x: 765, y: 435 }, 1440, 870, 42, 78)
  ball.end(82)
  const distances: number[] = []
  for (let j = 0; j < 5; j++) {
    const first = pose.x
    for (let i = 0; i < 12; i++)
      ball.tick(pose, 82 + ((j * 12 + i + 1) * 1000) / 60, 1 / 60, false, false)
    distances.push(pose.x - first)
  }
  expect(distances[4]).toBeGreaterThan(0.5)
  expect(distances.every((d, j) => d > 0 && (j === 0 || d < distances[j - 1]))).toBe(true)
  ball.begin(1100)
  const paused = { ...pose }
  ball.tick(pose, 1200, 0.1, true, false)
  expect(pose).toEqual(paused)
})

it('惯性与自转的接续包含帧间松手时间，在不同刷新率下转过相同角度', () => {
  function sample(hz: number) {
    const ball = createArcball()
    const pose = { x: 0, y: 0, z: 390, roll: 0 }
    ball.begin(0)
    ball.drag(pose, { x: 720, y: 435 }, { x: 761, y: 435 }, 1440, 870, 42, 34)
    ball.end(39)
    const atRelease = pose.x
    ball.tick(pose, 39, 1 / hz, true, false)
    expect(pose.x).toBe(atRelease)
    for (let i = 1; i <= hz * 2; i++) ball.tick(pose, 39 + (i * 1000) / hz, 1 / hz, true, false)
    return pose.x
  }
  expect(sample(60)).toBeCloseTo(sample(144), 5)
  expect(sample(30)).toBeCloseTo(sample(120), 5)
})

it('普通拖动只取水平位移，同一球体比例的横拨在不同尺寸下转角相同', () => {
  function drag(dx: number, dy: number, scale = 1) {
    const ball = createArcball()
    const pose = { x: 104, y: 28, z: 390, roll: 0.21 }
    ball.begin(0)
    ball.drag(pose, { x: 0, y: 0 }, { x: dx * scale, y: dy * scale }, 1440 * scale, 870 * scale, 42, 35)
    ball.end(40)
    ball.tick(pose, 90, 0.05, false, false)
    expect(pose.y).toBe(28)
    expect(pose.roll).toBe(0.21)
    return pose.x
  }
  expect(drag(0, 200)).toBe(104)
  expect(drag(200, 40)).toBeLessThan(104)
  expect(drag(200, 40)).toBe(drag(200, 0))
  expect(drag(200, -80, 0.5)).toBe(drag(200, 0))
})

it('按稳 80 ms 后没有滑行，约一秒后从零平滑接回自转', () => {
  const ball = createArcball()
  const pose = { x: 0, y: 28, z: 390, roll: 0.21 }
  ball.begin(0)
  ball.drag(pose, { x: 0, y: 0 }, { x: 150, y: 0 }, 1440, 870, 42, 30)
  ball.end(110)
  const x = pose.x
  ball.tick(pose, 1110, 1, true, false)
  expect(pose.x).toBe(x)
  ball.tick(pose, 1170, 0.06, true, false)
  expect(x - pose.x).toBeGreaterThan(0)
  expect(x - pose.x).toBeLessThan(0.001)
})

it('反向快拨只过零一次，最终回到每秒 5 度', () => {
  const ball = createArcball()
  const pose = { x: 0, y: 28, z: 390, roll: 0.21 }
  ball.begin(0)
  ball.drag(pose, { x: 180, y: 0 }, { x: 30, y: 0 }, 1440, 870, 42, 30)
  ball.end(33)
  let prev = -Infinity,
    crossings = 0
  for (let i = 1; i <= 360; i++) {
    const before = pose.x
    ball.tick(pose, 33 + (i * 1000) / 60, 1 / 60, true, false)
    const rate = (before - pose.x) * 60
    if (i === 1) expect(rate).toBeLessThan(-100)
    if (rate >= 0 && prev < 0) crossings++
    expect(rate).toBeGreaterThanOrEqual(prev)
    prev = rate
  }
  expect(crossings).toBe(1)
  expect(prev).toBeCloseTo(5, 3)
  expect(ball.moving).toBe(false)
})
