import { quoteColor } from '../market/palette'
import pointVertex from './shaders/pointVertex.glsl?raw'
import pointFragment from './shaders/pointFragment.glsl?raw'
import beamVertex from './shaders/beamVertex.glsl?raw'
import beamFragment from './shaders/beamFragment.glsl?raw'
import * as THREE from 'three'
import { Vector3 as V } from 'three'
import { hash,smooth } from './geo'
import { matchesSpotlight, getNightLuminance, getCapSize, type Highlight } from '../market/filters'
import { applyLayoutMode } from '../market/universe'
import type { Stock, Universe } from '../market/types'
import { createRoutes } from './routes'
const { max, min, abs, PI } = Math
export type Lights = ReturnType<typeof createLights>
export function createLights(
  scene: THREE.Scene,
  { markets, cities, stocks: ALL_STOCKS, landmarks }: Universe,
) {
  const group = new THREE.Group()
  scene.add(group)
  const TOTAL_STOCKS = ALL_STOCKS.length
  function createSoftRadialTex(innerHex: string, outerHex: string) {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 256
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
    g.addColorStop(0.0, innerHex)
    g.addColorStop(0.32, outerHex + '55')
    g.addColorStop(0.68, outerHex + '18')
    g.addColorStop(1.0, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 256, 256)
    const t = new THREE.CanvasTexture(c)
    t.needsUpdate = true
    return t
  }

  const cityHazeTex = createSoftRadialTex('#ffffff', '#ffffff')
  const cyanPulseTex = createSoftRadialTex('#ffffff', '#38bdf8')

  const upVec = new V(0, 1, 0)
  const hazes = cities.map((c) => {
    const size = c.spread * 2.4
    const haze = new THREE.Mesh(
      new THREE.PlaneGeometry(size, size),
      new THREE.MeshBasicMaterial({
        map: cityHazeTex,
        transparent: true,
        opacity: 0.3,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    haze.position.copy(c.pos)
    haze.quaternion.setFromUnitVectors(new V(0, 0, 1), c.pos.clone().normalize())
    group.add(haze)
    return haze
  })
  const lightPos = new Float32Array(TOTAL_STOCKS * 3)
  const spacing = new THREE.BufferAttribute(new Float32Array(TOTAL_STOCKS),1)
  const lightCol = new Float32Array(TOTAL_STOCKS * 3)
  const lightSize = new Float32Array(TOTAL_STOCKS)
  const lightAlpha = new Float32Array(TOTAL_STOCKS)
  const lightSeed = new Float32Array(TOTAL_STOCKS)

  for (let i = 0; i < TOTAL_STOCKS; i++) {
    const p = ALL_STOCKS[i].pos
    // Tight markets need less energy per stock at globe scale, never a different hue.
    spacing.setX(i,Math.min(1,Math.pow(ALL_STOCKS[i].m.scale/.55,.86)))
    lightPos[i * 3] = p.x
    lightPos[i * 3 + 1] = p.y
    lightPos[i * 3 + 2] = p.z
    lightSeed[i] = hash(i * 41 + 7) * 6.283
  }

  const lightsGeo = new THREE.BufferGeometry()
  const lightPosAttr = new THREE.BufferAttribute(lightPos, 3)
  lightsGeo.setAttribute('position', lightPosAttr)
  const lightColAttr = new THREE.BufferAttribute(lightCol, 3)
  const lightSizeAttr = new THREE.BufferAttribute(lightSize, 1)
  const lightAlphaAttr = new THREE.BufferAttribute(lightAlpha, 1)
  lightsGeo.setAttribute('aColor', lightColAttr)
  lightsGeo.setAttribute('aSpacing', spacing)
  lightsGeo.setAttribute('aSize', lightSizeAttr)
  lightsGeo.setAttribute('aAlpha', lightAlphaAttr)
  lightsGeo.setAttribute('aSeed', new THREE.BufferAttribute(lightSeed, 1))

  const lightUniforms = {
    uOverview: { value: 0 },
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uFocus: { value: 0 },
    uFocusPosition: { value: new V() },
  }

  const lightsMat = new THREE.ShaderMaterial({
    uniforms: lightUniforms,
    vertexShader: pointVertex,
    fragmentShader: pointFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })

  const lightsPoints = new THREE.Points(lightsGeo, lightsMat)
  lightsPoints.visible = TOTAL_STOCKS > 0
  group.add(lightsPoints)
  function createBeamMat(hexColor: number) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(hexColor) },
        uOpacity: { value: 0.85 },
      },
      vertexShader: beamVertex,
      fragmentShader: beamFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  }
  const updateRoutes = createRoutes(group, markets, cyanPulseTex)
  function makeMark(stk: Stock) {
    const holder = new THREE.Group(),
      scale = max(0.25, stk.m.scale),
      h = (2.6 + min(3.4, stk.turnover / 40)) * scale
    const mat = createBeamMat(0xff385c)
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.019 * scale, 0.108 * scale, h, 10, 1, true),
      mat,
    )
    beam.position.y = h / 2
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.27, 32),
      new THREE.MeshBasicMaterial({
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    ring.position.y = 0.05
    ring.rotation.x = -PI / 2
    holder.add(beam, ring)
    group.add(holder)
    holder.visible = false
    holder.position.copy(stk.pos)
    holder.quaternion.setFromUnitVectors(upVec, stk.normal)
    const mark = { holder, mat, ring, scale, h, stk, xy: undefined as number[] | undefined }
    return mark
  }
  const markers = new Map(landmarks.map((s) => [s, makeMark(s)]))
  const marks = [...markers.values()]
  function syncLayout(geoLayout: boolean) {
    applyLayoutMode({ markets, cities, stocks: ALL_STOCKS, landmarks }, geoLayout)
    for (let i = 0; i < TOTAL_STOCKS; i++) {
      const p = ALL_STOCKS[i].pos
      lightPosAttr.setXYZ(i, p.x, p.y, p.z)
    }
    lightPosAttr.needsUpdate = true
    for (const mark of marks) {
      mark.holder.position.copy(mark.stk.pos)
      mark.holder.quaternion.setFromUnitVectors(upVec, mark.stk.normal)
    }
  }
  function sync(state: Highlight, observed: Stock | null) {
    lightUniforms.uFocus.value = Number(!!observed)
    if (observed) lightUniforms.uFocusPosition.value.copy(observed.pos)
    const pos = new THREE.Color(quoteColor(1, state.cnColors))
    const neg = new THREE.Color(quoteColor(-1, state.cnColors))
    const neutral = new THREE.Color(quoteColor(0, state.cnColors))
    const direction = (v: number) => (v === 0 ? neutral : v > 0 ? pos : neg)
    for (const m of markets) {
      const quoted = m.stocks.filter((s) => !s.missing)
      const sample = quoted.length ? quoted : m.stocks
      m.pct = sample.length ? sample.reduce((sum, s) => sum + s.pct, 0) / sample.length : 0
      m.show = m.stocks.some((s) => matchesSpotlight(s, state))
    }
    for (const [index, c] of cities.entries()) {
      const quoted = c.items.filter((s) => !s.missing)
      const sample = quoted.length ? quoted : c.items
      const v = sample.length ? sample.reduce((sum, s) => sum + s.pct, 0) / sample.length : 0
      hazes[index].material.color.copy(direction(v))
      const base = sample.length ? (state.spotlight === 'all' ? 0.24 + min(0.28, abs(v) * 0.11) : 0.04) : 0
      hazes[index].userData.strength = observed ? base * 0.5 : base
    }
    for (const s of ALL_STOCKS) {
      const i = s.idx,
        mark = markers.get(s)
      s.active = matchesSpotlight(s, state)
      const lit = direction(s.pct)
      const lum = getNightLuminance(s, state)
      const size = getCapSize(s, s === observed)
      lightColAttr.setXYZ(i, lit.r, lit.g, lit.b)
      lightAlphaAttr.setX(i, lum)
      lightSizeAttr.setX(i, size)
      if (mark) {
        mark.mat.uniforms.uColor.value.copy(lit)
        mark.ring.material.color.copy(lit)
      }
    }
    lightColAttr.needsUpdate = lightAlphaAttr.needsUpdate = lightSizeAttr.needsUpdate = true
    const customWatch = ALL_STOCKS.filter((s) => s.isWatch && !markers.has(s))
    const candidates = ALL_STOCKS.filter(
      (s) =>
        !s.isWatch &&
        !markers.has(s) &&
        (state.spotlight === 'all' ? s.tier === 3 || s.idx % 10 === 0 : s.active),
    )
    const neighbors = observed
      ? observed.c.items
          .filter((s) => s !== observed && (s.active || (state.spotlight === 'all' && (s.tier > 1 || s.turnover > 18))))
          .sort((a, b) => a.pos.distanceToSquared(observed.pos) - b.pos.distanceToSquared(observed.pos))
          .slice(0, 80)
      : []
    return { extra: customWatch.concat(candidates), hasWatch: customWatch.length > 0, neighbors }
  }
  function animate(t: number, z: number, all: boolean) {
    lightUniforms.uTime.value = t
    lightUniforms.uOverview.value = all ? smooth(160, 365, z) : 0
    const fade = 1 - smooth(135, 285, z)
    for (const haze of hazes) {
      haze.visible = fade > 0
      if (haze.visible) haze.material.opacity = haze.userData.strength * fade
    }
  }
  function dispose() {
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    group.traverse((o) => {
      if (
        o instanceof THREE.Mesh ||
        o instanceof THREE.Points ||
        o instanceof THREE.Sprite ||
        o instanceof THREE.Line
      ) {
        geometries.add(o.geometry)
        for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
          materials.add(material)
        }
      }
    })
    geometries.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
    cityHazeTex.dispose()
    cyanPulseTex.dispose()
    scene.remove(group)
  }
  return { sync, syncLayout, markers, marks, lightUniforms, updateRoutes, animate, dispose }
}
