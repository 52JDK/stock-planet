import * as THREE from 'three'
import { createEarth } from './earth'
import { createLights } from './lights'
import { createNavigation } from './camera'
import { createLabels, type Bounds } from './labels'
import { bindGestures } from './gestures'
import { clamp } from './geo'
import type { Universe } from '../market/types'
import type { HUDStore, HUDState } from '../store'

export interface PlanetElements extends Bounds {
  container: HTMLElement
  labelsLayer: HTMLElement
  veil: HTMLElement
  altitude: HTMLElement
}
export type Planet = ReturnType<typeof createPlanet>

export function createPlanet(elements: PlanetElements, data: Universe, store: HUDStore) {
  const { container, labelsLayer, veil, altitude } = elements
  const controller = new AbortController()
  const { signal } = controller
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 4800)
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.setClearColor(0x010308, 1)
  container.appendChild(renderer.domElement)
  const earth = createEarth(scene, data.markets)
  const lights = createLights(scene, data)
  const nav = createNavigation(camera, data.markets, store, veil, altitude)
  const overlay = createLabels(camera, labelsLayer, data, lights, nav, elements)
  bindGestures(
    [renderer.domElement, labelsLayer],
    store,
    nav,
    lights,
    data.stocks,
    overlay.project,
    signal,
  )

  function resize() {
    const W = innerWidth,
      H = innerHeight,
      pixelRatio = Math.max(
        1,
        Math.min(devicePixelRatio || 1, 2, Math.sqrt(3400000 / (W * H))),
      )
    camera.aspect = W / H
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(W, H)
    lights.lightUniforms.uPixelRatio.value = pixelRatio
    earth.setPixelRatio(pixelRatio)
    nav.resize(W, H)
    overlay.resize(W, H)
  }
  function sync(state: HUDState) {
    return lights.sync(
      { cnColors: state.cnColors, spotlight: state.spotlight, selectedIdx: state.selected?.idx ?? -1 },
      state.selected,
    )
  }
  let candidates = sync(store.getState())
  const unsubscribe = store.subscribe((state, prev) => {
    if (
      state.selected !== prev.selected ||
      state.cnColors !== prev.cnColors ||
      state.spotlight !== prev.spotlight ||
      state.revision !== prev.revision
    ) {
      candidates = sync(state)
    }
  })
  let prev = performance.now(),
    visualTime = 0,
    frame = 0
  function animate(t: number) {
    const dt = clamp((t - prev) * 0.001, 0, 0.1)
    prev = t
    const state = store.getState()
    if (!state.calm) visualTime += dt
    nav.updateCamera(t, dt)
    lights.animate(visualTime, nav.viewDepth, state.spotlight === 'all')
    const farView = earth.update(camera, nav.viewDepth, state.daylight, dt, state.cnColors, nav.cam.overhead)
    lights.updateRoutes(visualTime, farView, state.rotation, state.cross, nav.viewDepth, !!state.selected, state.market)
    overlay.labels(visualTime, dt, state, candidates)
    renderer.render(scene, camera)
    frame = requestAnimationFrame(animate)
  }
  resize()
  window.addEventListener('resize', resize, { signal })
  frame = requestAnimationFrame(animate)
  function dispose() {
    cancelAnimationFrame(frame)
    controller.abort()
    overlay.dispose()
    unsubscribe()
    const textures = new Set<THREE.Texture>([earth.texture])
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    scene.traverse((o) => {
      if (
        o instanceof THREE.Mesh ||
        o instanceof THREE.Points ||
        o instanceof THREE.Sprite ||
        o instanceof THREE.Line
      ) {
        geometries.add(o.geometry)
        for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
          materials.add(material)
          if (material.map) textures.add(material.map)
        }
      }
    })
    textures.forEach((t) => t.dispose())
    geometries.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
    renderer.dispose()
    renderer.domElement.remove()
    labelsLayer.replaceChildren()
  }
  return { nav, dispose }
}
