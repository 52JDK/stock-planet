import * as THREE from 'three'
import { R, clamp, smooth } from './geo'
import type { Market, City } from '../market/types'
const { PI, min, max, sin } = Math

const arcVertex = `
attribute float aProgress;
varying float vProgress;
void main() {
  vProgress = aProgress;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const arcFragment = `
varying float vProgress;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
uniform float uPhase;
void main() {
  // Smooth taper at both ends so arcs never stab abruptly into the map surface.
  float ends = pow(sin(clamp(vProgress, 0.0, 1.0) * 3.14159265), 1.15);
  float head = fract(uPhase + uTime);
  float dist = min(abs(vProgress - head), 1.0 - abs(vProgress - head));
  float pulse = exp(-dist * dist * 95.0);
  float alpha = (ends * 0.58 + pulse * ends * 0.85) * uOpacity;
  if (alpha < 0.004) discard;
  vec3 col = mix(uColor, vec3(0.92, 0.98, 1.0), pulse * 0.65);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`

export function createRoutes(scene: THREE.Object3D, markets: Market[], cyanPulseTex: THREE.Texture) {
  const routes: ReturnType<typeof arc>[] = []
  function arc(from: City, to: City, i: number, world = false) {
    const a = from.pos.clone().normalize()
    const b = to.pos.clone().normalize()
    const angle = Math.acos(clamp(a.dot(b), -1, 1))
    const points: THREE.Vector3[] = []
    const progress = new Float32Array(65)
    for (let k = 0; k <= 64; k++) {
      const t = k / 64
      progress[k] = t
      const amp = world ? min(43, angle * 41) : (3.6 + (i % 3) * 1.1) * from.m.scale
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
    const geo = new THREE.BufferGeometry().setFromPoints(points)
    geo.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1))
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(world ? 0xbda5ff : 0x38bdf8) },
        uOpacity: { value: 0.5 },
        uTime: { value: 0 },
        uPhase: { value: (i * 0.17) % 1 },
      },
      vertexShader: arcVertex,
      fragmentShader: arcFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const line = new THREE.Line(geo, mat)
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
    return { curve, line, mat, orb, world, i, from }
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
    for (const { line, mat, orb, from, curve, world, i } of routes) {
      line.visible = world ? cross : rotation && local > 0 && (!market || market === from.m)
      orb.visible = line.visible && !focused
      if (!line.visible) continue
      const speed = 0.105 + (i % 3) * 0.024
      mat.uniforms.uOpacity.value = (world ? 0.68 : (market ? 0.56 : 0.3) * local) * (focused ? 0.25 : 1)
      mat.uniforms.uTime.value = visualTime * speed
      if (!orb.visible) continue
      const size = world ? 1.5 + farView * 2.1 : 1.05 * max(from.m.scale, 0.24, z / 82)
      orb.material.opacity = (world ? 0.95 : local * 0.85)
      orb.scale.set(size, size, size)
      curve.getPointAt((i * 0.17 + visualTime * speed) % 1, orb.position)
    }
  }
}
