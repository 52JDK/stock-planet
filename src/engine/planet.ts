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
  renderer.setClearColor(0x000103, 1)
  container.appendChild(renderer.domElement)
  const earth = createEarth(scene)
  const nav = createNavigation(camera, data.markets, store, veil, altitude)

  let pixelRatio = 1
  let width = innerWidth
  let height = innerHeight
  let lights = createLights(scene, data)
  let overlay = createLabels(camera, labelsLayer, data, lights, nav, elements)
  let gestureController = new AbortController()
  bindGestures(
    [renderer.domElement, labelsLayer],
    store,
    nav,
    lights,
    data.stocks,
    overlay.project,
    gestureController.signal,
  )

  function sync(state: HUDState) {
    return lights.sync(
      { cnColors: state.cnColors, spotlight: state.spotlight, selectedIdx: state.selected?.idx ?? -1 },
      state.selected,
    )
  }
  let candidates = sync(store.getState())

  function rebuild() {
    gestureController.abort()
    overlay.dispose()
    lights.dispose()
    labelsLayer.replaceChildren()

    const prevSelected = store.getState().selected
    if (prevSelected) {
      const rebound = data.stocks.find((s) => s.key === prevSelected.key) ?? null
      if (rebound !== prevSelected) store.setState({ selected: rebound })
    }

    lights = createLights(scene, data)
    lights.lightUniforms.uPixelRatio.value = pixelRatio
    overlay = createLabels(camera, labelsLayer, data, lights, nav, elements)
    overlay.resize(width, height)
    gestureController = new AbortController()
    bindGestures(
      [renderer.domElement, labelsLayer],
      store,
      nav,
      lights,
      data.stocks,
      overlay.project,
      gestureController.signal,
    )
    candidates = sync(store.getState())
  }

  function resize() {
    width = innerWidth
    height = innerHeight
    pixelRatio = Math.max(1, Math.min(devicePixelRatio || 1, 2, Math.sqrt(3400000 / (width * height))))
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(width, height)
    lights.lightUniforms.uPixelRatio.value = pixelRatio
    lights.lightUniforms.uViewHeight.value = height
    earth.setPixelRatio(pixelRatio)
    nav.resize(width, height)
    overlay.resize(width, height)
  }

  const unsubscribe = store.subscribe((state, prev) => {
    if (state.geoLayout !== prev.geoLayout) {
      lights.syncLayout(state.geoLayout)
      candidates = sync(state)
      return
    }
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
    const farView = earth.update(
      camera,
      nav.viewDepth,
      state.daylight,
      dt,
      nav.cam.overhead,
      visualTime,
      state.calm,
    )
    const showSectorRoutes =
      state.rotation && !(state.geoLayout && (state.market?.geoHubs.length ?? 0) > 0)
    lights.updateRoutes(
      visualTime,
      farView,
      showSectorRoutes,
      state.cross,
      nav.viewDepth,
      !!state.selected,
      state.market,
    )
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
    gestureController.abort()
    overlay.dispose()
    lights.dispose()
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
  return { nav, rebuild, dispose }
}
