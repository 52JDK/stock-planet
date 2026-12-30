import * as THREE from 'three'
import { R, clamp, smooth } from './geo'
import type { Market, City } from '../market/types'
const { PI, min, max, sin } = Math
export function createRoutes(scene: THREE.Object3D, markets: Market[], cyanPulseTex: THREE.Texture) {
  const routes: ReturnType<typeof arc>[] = []
  function arc(from: City, to: City, i: number, world = false) {
    let a = from.pos.clone().normalize(),
      b = to.pos.clone().normalize(),
      angle = Math.acos(clamp(a.dot(b), -1, 1))
    let points = []
    for (let k = 0; k <= 64; k++) {
      let t = k / 64,
        amp = world ? min(43, angle * 41) : (3.6 + (i % 3) * 1.1) * from.m.scale
      points.push(
        a
          .clone()
          .multiplyScalar(sin((1 - t) * angle))
          .addScaledVector(b, sin(t * angle))
          .normalize()
          .multiplyScalar(R + 0.15 + sin(t * PI) * amp),
      )
    }
    const curve = new THREE.CatmullRomCurve3(points)
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(points),
      new THREE.LineBasicMaterial({
        color: world ? 0xbda5ff : 0x38bdf8,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    const orb = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: cyanPulseTex,
        color: world ? 0xdaaaff : 0xffffff,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    scene.add(line, orb)
    return { curve, line, orb, world, i, from }
  }
  for (const m of markets) {
    const pairs =
      m.groups.length === 8
        ? [
            [4, 0],
            [5, 1],
            [7, 2],
            [4, 1],
            [6, 0],
            [6, 2],
            [7, 3],
            [0, 1],
          ]
        : m.groups.length === 7
          ? [
              [4, 0],
              [0, 1],
              [6, 2],
              [4, 3],
              [5, 1],
              [6, 3],
            ]
          : [
              [0, 1],
              [2, 0],
            ]
    pairs.forEach(([a, b], i) => routes.push(arc(m.groups[a], m.groups[b], i)))
  }
  // A connection is a pair of sector slots in named markets. It is not a cash transfer.
  const links = [
    ['US', 0, 'TW', 0],
    ['US', 1, 'KR', 0],
    ['US', 2, 'JP', 0],
    ['CN', 0, 'HK', 0],
    ['CN', 1, 'TW', 0],
    ['US', 4, 'GB', 1],
    ['US', 3, 'AU', 2],
    ['EU', 1, 'ME', 1],
    ['CN', 2, 'AU', 0],
  ] as const
  const byId = new Map(markets.map((m) => [m.id, m]))
  links.forEach(([a, j, b, k], i) => {
    const from = byId.get(a)?.groups[j],
      to = byId.get(b)?.groups[k]
    if (from && to) routes.push(arc(from, to, i, true))
  })
  return function update(
    visualTime: number,
    farView: number,
    rotation: boolean,
    cross: boolean,
    z: number,
    focused: boolean,
    market: Market | null = null,
  ) {
    const local = 1 - smooth(170, 325, z)
    for (let { line, orb, from, curve, world, i } of routes) {
      line.visible = world ? cross : rotation && local > 0 && (!market || market === from.m)
      orb.visible = line.visible && !focused
      if (!line.visible) continue
      line.material.opacity = (world ? 0.64 : (market ? 0.62 : 0.3) * local) * (focused ? 0.28 : 1)
      if (!orb.visible) continue
      let size = world ? 1.5 + farView * 2.1 : 1.1 * max(from.m.scale, 0.24, z / 82)
      orb.material.opacity = world ? 1 : local
      orb.scale.set(size, size, size)
      curve.getPointAt((i * 0.17 + visualTime * (0.105 + (i % 3) * 0.024)) % 1, orb.position)
    }
  }
}
