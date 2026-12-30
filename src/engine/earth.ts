import limb from './shaders/limb.glsl?raw'
import surfaceVertex from './shaders/surfaceVertex.glsl?raw'
import surfaceFragment from './shaders/surfaceFragment.glsl?raw'
import atmosphereFragment from './shaders/atmosphereFragment.glsl?raw'
import starVertex from './shaders/starVertex.glsl?raw'
import starFragment from './shaders/starFragment.glsl?raw'
import * as THREE from 'three'
import { R, ll, hash, smooth } from './geo'
import land from './land-110m.json'
import reliefUrl from './relief.webp'
import { createSpaceEvents } from './spaceEvents'
const { sin, cos, PI, abs, exp } = Math
export function createEarth(scene: THREE.Scene) {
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
  // Coastline mask from world-atlas land-110m. Red = land, green = coast. Only the stock layer draws lights.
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
  const masks = new THREE.CanvasTexture(atlas)
  masks.wrapS = THREE.RepeatWrapping
  // Natural Earth hillshade is scalar data. Leave it in NoColorSpace.
  const reliefReady = { value: 0 }
  const relief = new THREE.TextureLoader().load(reliefUrl, () => {
    reliefReady.value = 1
  })
  relief.wrapS = THREE.RepeatWrapping
  const uniform = {
    mapData: { value: masks },
    relief: { value: relief },
    reliefReady,
    farView: { value: 0 },
    orbit: { value: 0 },
    overhead: { value: 0 },
    day: { value: 0 },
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
    overhead: number,
    visualTime = 0,
    calm = false,
  ) {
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
  return { update, setPixelRatio, textures: [masks, relief] }
}
