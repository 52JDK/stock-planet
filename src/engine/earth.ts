import limb from './shaders/limb.glsl?raw'
import surfaceVertex from './shaders/surfaceVertex.glsl?raw'
import surfaceFragment from './shaders/surfaceFragment.glsl?raw'
import atmosphereFragment from './shaders/atmosphereFragment.glsl?raw'
import starVertex from './shaders/starVertex.glsl?raw'
import starFragment from './shaders/starFragment.glsl?raw'
import * as THREE from 'three'
import { R, ll, hash, smooth } from './geo'
import type { Market } from '../market/types'
import land from './land-110m.json'
import { createSpaceEvents } from './spaceEvents'
const { sin, cos, PI, abs, min, exp } = Math
export function createEarth(scene: THREE.Scene, markets: Market[]) {
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const o = new THREE.Mesh(geo, mat)
    scene.add(o)
    return o
  }
  const SKY_R = 2200
  const STAR_COUNT = 5200
  const DUST_COUNT = 1900
  const starGeo = new THREE.BufferGeometry()
  const starPos = new Float32Array((STAR_COUNT + DUST_COUNT) * 3)
  const starCol = new Float32Array((STAR_COUNT + DUST_COUNT) * 3)
  const starSize = new Float32Array(STAR_COUNT + DUST_COUNT)
  const starBrightness = new Float32Array(STAR_COUNT + DUST_COUNT)
  // A tilted galactic band gives the sky depth instead of uniform salt-and-pepper noise.
  const gaze = ll(104, 28).normalize()
  const galaxyAxis = ll(194, 0).normalize().addScaledVector(gaze, 0.26).normalize()
  const galaxyEast = gaze.clone().addScaledVector(galaxyAxis, -gaze.dot(galaxyAxis)).normalize()
  const galaxyNorth = new THREE.Vector3().crossVectors(galaxyAxis, galaxyEast).normalize()
  // Cool blue-white, ivory, pale gold and a trace of mint. Kept desaturated so the
  // background never competes with the red/green market lights.
  const temps: [number, number, number][] = [
    [0.7, 0.82, 0.98],
    [0.86, 0.92, 0.99],
    [0.96, 0.94, 0.88],
    [1.0, 0.86, 0.69],
  ]
  for (let i = 0; i < STAR_COUNT + DUST_COUNT; i++) {
    let x: number, y: number, z: number
    const dust = i >= STAR_COUNT
    if (dust) {
      const k = i - STAR_COUNT
      const edge = hash(k * 17 + 31) * 2 - 1
      const lat = Math.sign(edge) * edge * edge * 0.22
      const along = hash(k * 29 + 19) * 2 * PI
      const spread = cos(lat)
      const wide = hash(k * 13 + 37) * 2 - 1
      x = (cos(along) * galaxyEast.x + sin(along) * galaxyNorth.x) * spread
      y = (cos(along) * galaxyEast.y + sin(along) * galaxyNorth.y) * spread
      z = (cos(along) * galaxyEast.z + sin(along) * galaxyNorth.z) * spread
      x += galaxyAxis.x * (sin(lat) + wide * 0.035)
      y += galaxyAxis.y * (sin(lat) + wide * 0.035)
      z += galaxyAxis.z * (sin(lat) + wide * 0.035)
      const length = Math.hypot(x, y, z)
      x = (x / length) * SKY_R
      y = (y / length) * SKY_R
      z = (z / length) * SKY_R
      const fine = hash(k * 23 + 5)
      starSize[i] = fine < 0.65 ? 1.0 : 4.2 + fine * 1.8
      starBrightness[i] = 0.2 + hash(k * 41 + 29) ** 2 * 0.35
    } else {
      const a = hash(i * 7 + 1) * 2 * PI
      const b = Math.acos(hash(i * 11 + 3) * 2 - 1)
      x = SKY_R * cos(a) * sin(b)
      y = SKY_R * cos(b)
      z = SKY_R * sin(a) * sin(b)
      const power = hash(i * 19 + 11)
      const rare = hash(i * 31 + 23)
      starSize[i] =
        rare < 0.42 ? 1.0 : rare < 0.93 ? 5.0 + power * 2.2 : 8.0 + ((rare - 0.93) / 0.07) * 3.2
      starBrightness[i] = 0.46 + 0.54 * power ** 1.6
    }
    starPos[i * 3] = x
    starPos[i * 3 + 1] = y
    starPos[i * 3 + 2] = z
    const tone = temps[Math.min(temps.length - 1, Math.floor(hash(i * 37 + 17) * temps.length))]
    const wash = dust ? 0.68 + hash(i * 43 + 7) * 0.32 : 0.88 + hash(i * 47 + 7) * 0.12
    starCol[i * 3] = tone[0] * wash
    starCol[i * 3 + 1] = tone[1] * wash
    starCol[i * 3 + 2] = tone[2] * wash
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3))
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starCol, 3))
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1))
  starGeo.setAttribute('aBrightness', new THREE.BufferAttribute(starBrightness, 1))
  const starUniforms = {
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uFade: { value: 0.9 },
    uTime: { value: 0 },
  }
  const stars = new THREE.Points(
    starGeo,
    new THREE.ShaderMaterial({
      uniforms: starUniforms,
      vertexShader: starVertex,
      fragmentShader: starFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  stars.renderOrder = -2
  stars.frustumCulled = false
  scene.add(stars)
  // Coastline mask from world-atlas land-110m. Red = land, green = coast, blue = ambient city texture.
  const atlas = document.createElement('canvas')
  atlas.width = 4096
  atlas.height = 2048
  const ctx = atlas.getContext('2d')!
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, 4096, 2048)
  ctx.fillStyle = '#ff0000'
  ctx.strokeStyle = '#ffff00'
  ctx.lineWidth = 1.6
  // Unwrap at the antimeridian and repeat across the texture seam. Close the Antarctic cap at the pole.
  for (const poly of land) {
    const outline = new Path2D(),
      fill = new Path2D()
    for (const ring of poly) {
      let last = ring[0][0]
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i]
        last = x + 360 * Math.round((last - x) / 360)
        for (const path of [outline, fill])
          path[i ? 'lineTo' : 'moveTo'](((180 + last) / 360) * 4096, ((90 - y) / 180) * 2048)
      }
      if (abs(last - ring[0][0]) > 180) {
        fill.lineTo(((180 + last) / 360) * 4096, 2048)
        fill.lineTo(((180 + ring[0][0]) / 360) * 4096, 2048)
      }
      fill.closePath()
    }
    for (const dx of [-4096, 0, 4096]) {
      ctx.setTransform(1, 0, 0, 1, dx, 0)
      ctx.fill(fill, 'evenodd')
      ctx.stroke(outline)
    }
  }
  ctx.resetTransform()
  const pixels = ctx.getImageData(0, 0, 4096, 2048)
  for (const [lon, lat] of [
    ...markets.map((m) => [m.x, m.y]),
    [-122, 38],
    [-118, 34],
    [-74, 41],
    [-87, 42],
    [-82, 28],
    [-101, 22],
    [-77, -12],
    [-58, -34],
    [-70, -33],
    [-73, 4],
    [-123, 49],
    [-79, 44],
    [-63, 45],
    [-46, -23],
    [-91, 31],
    [-84, 33],
    [-99, 20],
    [37, 55],
    [30, 60],
    [28, 41],
    [31, 30],
    [36, -1],
    [3, 7],
    [28, -26],
    [18, -34],
    [10, 36],
    [12, 42],
    [19, 52],
    [5, 52],
    [19, 59],
    [-4, 40],
    [-8, 39],
    [59, 58],
    [52, 36],
    [72, 30],
    [90, 24],
    [100, 14],
    [106, -6],
    [121, 15],
    [115, -32],
    [174, -37],
    [153, -27],
    [140, 38],
    [121, 31],
    [116, 40],
    [114, 23],
    [82, 16],
    [67, 25],
    [55, 25],
    [130, 48],
    [136, 35],
    [87, 55],
    [22, 45],
    [15, 49],
    [23, 39],
    [106, 30],
    [107, 16],
    [76, 12],
    [-157, 21],
    [-149, 61],
    [-123, 54],
    [179, -17],
  ]) {
    for (let j = 1; j <= 2200; j++) {
      // A diffuse network of small settlements with denser cores.
      const group = j % 54,
        a = hash(group * 27 + lon) * 6.28,
        r = hash(group * 37 + lat) ** 1.45 * 89
      const angle = hash(j * 11 + lat) * 6.28,
        offset = hash(j * 97 + lon) ** 1.8 * (group % 5 ? 16 : 39)
      const x = Math.floor(((lon + 180) * 4096) / 360 + (cos(a) * r + cos(angle) * offset) * 1.15)
      const y = Math.floor(((90 - lat) * 2048) / 180 + sin(a) * r * 0.83 + sin(angle) * offset)
      if (x < 0 || x >= 4096 || y < 0 || y >= 2048) continue
      const n = (4096 * y + x) * 4
      if (pixels.data[n] > 125)
        pixels.data[n + 2] = min(255, pixels.data[n + 2] + hash(j * 3 + lat) * 230)
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const masks = new THREE.CanvasTexture(atlas)
  masks.wrapS = THREE.RepeatWrapping
  const uniform = {
    mapData: { value: masks },
    farView: { value: 0 },
    orbit: { value: 0 },
    overhead: { value: 0 },
    day: { value: 0 },
    cityPalette: { value: 1 },
    sun: { value: ll(65, 12) },
  }
  const glslVertex = surfaceVertex
  add(
    new THREE.SphereGeometry(R, 128, 96),
    new THREE.ShaderMaterial({
      uniforms: uniform,
      vertexShader: glslVertex,
      fragmentShader: limb + surfaceFragment,
    }),
  )
  add(
    new THREE.SphereGeometry(R + 52, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: uniform,
      vertexShader: glslVertex,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fragmentShader: limb + atmosphereFragment,
    }),
  )
  // The camera orbits the market sphere. Anchor the sky to its first
  // orientation so a globe drag does not also whip the star field around.
  const spaceEvents = createSpaceEvents(scene)
  const skyTarget = new THREE.Quaternion()
  const skyIdentity = new THREE.Quaternion()
  let skyBasis: THREE.Quaternion | undefined
  let lastSunUpdate = -1
  function setPixelRatio(ratio: number) {
    starUniforms.uPixelRatio.value = ratio
    spaceEvents.setPixelRatio(ratio)
  }
  function update(
    camera: THREE.Camera,
    z: number,
    daylight: boolean,
    dt: number,
    cnColors: boolean,
    overhead: number,
    visualTime = 0,
    calm = false,
  ) {
    uniform.cityPalette.value = cnColors ? 1 : -1
    stars.position.copy(camera.position)
    skyBasis ??= camera.quaternion.clone().invert()
    // Subtle cosmic parallax instead of rigidly pasting stars to the camera.
    skyTarget.copy(camera.quaternion).multiply(skyBasis)
    stars.quaternion.copy(skyIdentity).slerp(skyTarget, 0.35)
    uniform.farView.value = smooth(49, 210, z)
    uniform.orbit.value = smooth(170, 405, z)
    const deepSpace = smooth(430, 680, z)
    uniform.overhead.value = overhead * (1 - smooth(70, 200, z))
    starUniforms.uFade.value = 0.9 - 0.49 * uniform.orbit.value + 0.35 * deepSpace
    starUniforms.uTime.value = visualTime
    spaceEvents.update(camera, dt, uniform.farView.value, uniform.orbit.value, calm, deepSpace)
    const second = Math.floor(Date.now() / 1000)
    if (daylight && second !== lastSunUpdate) {
      lastSunUpdate = second
      const now = new Date(second * 1000)
      const utc = (second % 86400) / 3600
      const doy = (now.getTime() - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86400000
      uniform.sun.value.copy(ll(180 - utc * 15, -23.44 * cos((2 * PI * (doy + 10)) / 365.25)))
    }
    uniform.day.value += (Number(daylight) - uniform.day.value) * (1 - exp(-dt * 4))
    return uniform.farView.value
  }
  return { update, setPixelRatio, texture: masks }
}
