import * as THREE from 'three'
import { R } from './geo'

const METEOR_COUNT = 3
const SKY_DISTANCE = 1980

interface MeteorSlot {
  active: boolean
  age: number
  duration: number
  cooldown: number
  origin: THREE.Vector3
  tangent: THREE.Vector3
  side: THREE.Vector3
  speed: number
  length: number
  width: number
  color: THREE.Color
}

const meteorVertex = `
attribute float aAlpha;
attribute vec3 aColor;
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vUv = uv;
  vAlpha = aAlpha;
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const meteorFragment = `
varying vec2 vUv;
varying float vAlpha;
varying vec3 vColor;
uniform float uVisibility;
void main() {
  float headFade = smoothstep(1.0, 0.90, vUv.x);
  float tail = pow(clamp(vUv.x, 0.0, 1.0), 3.0) * headFade;
  float cross = exp(-pow((vUv.y - 0.5) * 2.0, 2.0) * 10.5);
  float headCore = exp(-pow((vUv.x - 0.93) * 15.0, 2.0)) * exp(-pow((vUv.y - 0.5) * 2.0, 2.0) * 6.0);
  float intensity = (tail * cross * 0.92 + headCore * 1.15) * vAlpha * uVisibility;
  if (intensity < 0.002) discard;
  vec3 col = mix(vColor, vec3(1.0, 0.98, 0.94), clamp(headCore * 0.85, 0.0, 1.0));
  gl_FragColor = vec4(col * intensity, clamp(intensity, 0.0, 1.0));
}
`

const flareVertex = `
uniform float uPixelRatio;
uniform float uSize;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(2.0, uSize * uPixelRatio);
}
`

const flareFragment = `
uniform float uAlpha;
uniform vec3 uColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  if (d > 1.0) discard;
  float core = exp(-d * d * 18.0);
  float crossFlare = exp(-abs(p.x) * 14.0) * exp(-abs(p.y) * 2.6)
                   + exp(-abs(p.y) * 14.0) * exp(-abs(p.x) * 2.6);
  float glow = (core + 0.42 * crossFlare) * uAlpha;
  if (glow < 0.003) discard;
  gl_FragColor = vec4(uColor * glow, clamp(glow, 0.0, 1.0));
}
`

const moonVertex = `
varying vec3 vNormal;
varying vec3 vLocal;
void main() {
  vLocal = normalize(position);
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const moonFragment = `
varying vec3 vNormal;
varying vec3 vLocal;
uniform float uOpacity;

float hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x),
        mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
        mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z
  );
}

void main() {
  // Procedural lunar maria + crater detail lit by the 1-o'clock orbital sun.
  float maria = noise3(vLocal * 2.8) * 0.65 + noise3(vLocal * 7.5) * 0.35;
  float craters = noise3(vLocal * 18.0);
  float albedo = mix(0.42, 0.86, smoothstep(0.32, 0.72, maria)) - craters * 0.08;
  vec3 sunDir = normalize(vec3(0.56, 0.68, 0.48));
  float ndl = dot(normalize(vNormal), sunDir);
  float lit = smoothstep(-0.08, 0.72, ndl);
  float rim = pow(1.0 - max(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0), 4.0);
  vec3 base = vec3(0.84, 0.87, 0.93) * albedo * (0.04 + 0.96 * lit);
  base += vec3(0.28, 0.48, 0.76) * rim * (0.12 + 0.24 * lit);
  gl_FragColor = vec4(base, uOpacity);
}
`

const coronaVertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const coronaFragment = `
varying vec2 vUv;
uniform float uOpacity;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float d = length(p);
  if (d > 1.0) discard;
  float core = exp(-d * d * 26.0);
  float halo = exp(-d * 4.2) * 0.52;
  float rays = exp(-abs(p.y) * 18.0) * exp(-abs(p.x) * 2.4) * 0.34
             + exp(-abs(p.x) * 18.0) * exp(-abs(p.y) * 3.0) * 0.22;
  float energy = (core + halo + rays) * uOpacity;
  vec3 col = mix(vec3(1.0, 0.70, 0.36), vec3(1.0, 0.96, 0.88), clamp(core * 1.2, 0.0, 1.0));
  gl_FragColor = vec4(col * energy, clamp(energy, 0.0, 1.0));
}
`

/**
 * Ambient deep-space events: shooting stars, high-orbit satellite glint,
 * orbiting lunar body with sunlit phase, and distant solar corona.
 * Pre-allocated GPU buffers with zero per-frame allocations; respects farView and calm mode.
 */
export function createSpaceEvents(scene: THREE.Scene) {
  let rngState = 0x52a1f319
  const rand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0
    return rngState / 4294967296
  }

  const palette = [new THREE.Color(0xcbe8ff), new THREE.Color(0x93d4ff), new THREE.Color(0xffdfa8)]

  // 4 vertices and 2 triangles per meteor ribbon.
  const positions = new Float32Array(METEOR_COUNT * 4 * 3)
  const uvs = new Float32Array(METEOR_COUNT * 4 * 2)
  const alphas = new Float32Array(METEOR_COUNT * 4)
  const colors = new Float32Array(METEOR_COUNT * 4 * 3)
  const indices: number[] = []

  for (let i = 0; i < METEOR_COUNT; i++) {
    const v = i * 4
    uvs.set([0, 0, 0, 1, 1, 0, 1, 1], v * 2)
    indices.push(v, v + 1, v + 2, v + 2, v + 1, v + 3)
  }

  const meteorGeo = new THREE.BufferGeometry()
  const posAttr = new THREE.BufferAttribute(positions, 3)
  const alphaAttr = new THREE.BufferAttribute(alphas, 1)
  const colorAttr = new THREE.BufferAttribute(colors, 3)
  posAttr.setUsage(THREE.DynamicDrawUsage)
  alphaAttr.setUsage(THREE.DynamicDrawUsage)
  colorAttr.setUsage(THREE.DynamicDrawUsage)
  meteorGeo.setAttribute('position', posAttr)
  meteorGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  meteorGeo.setAttribute('aAlpha', alphaAttr)
  meteorGeo.setAttribute('aColor', colorAttr)
  meteorGeo.setIndex(indices)

  const meteorUniforms = { uVisibility: { value: 1 } }
  const meteorMesh = new THREE.Mesh(
    meteorGeo,
    new THREE.ShaderMaterial({
      uniforms: meteorUniforms,
      vertexShader: meteorVertex,
      fragmentShader: meteorFragment,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    }),
  )
  meteorMesh.renderOrder = -1
  meteorMesh.frustumCulled = false
  scene.add(meteorMesh)

  const slots: MeteorSlot[] = Array.from({ length: METEOR_COUNT }, (_, idx) => ({
    active: false,
    age: 0,
    duration: 1,
    // Stagger initial appearances so the first shooting star arrives gently within ~2.4s.
    cooldown: idx === 0 ? 2.4 : 6.5 + idx * 4.5,
    origin: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    side: new THREE.Vector3(),
    speed: 360,
    length: 190,
    width: 6.5,
    color: palette[idx % palette.length].clone(),
  }))

  // Occasional high-orbit satellite glint passing quietly across the outer sky.
  const flarePos = new Float32Array(3)
  const flareGeo = new THREE.BufferGeometry()
  const flarePosAttr = new THREE.BufferAttribute(flarePos, 3)
  flarePosAttr.setUsage(THREE.DynamicDrawUsage)
  flareGeo.setAttribute('position', flarePosAttr)

  const flareUniforms = {
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uSize: { value: 11 },
    uAlpha: { value: 0 },
    uColor: { value: new THREE.Color(0xdcf2ff) },
  }
  const flarePoints = new THREE.Points(
    flareGeo,
    new THREE.ShaderMaterial({
      uniforms: flareUniforms,
      vertexShader: flareVertex,
      fragmentShader: flareFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  flarePoints.renderOrder = 2
  flarePoints.frustumCulled = false
  scene.add(flarePoints)

  // Orbiting Moon visible in panoramic / deep-space views.
  const moonUniforms = { uOpacity: { value: 0 } }
  const moonMesh = new THREE.Mesh(
    new THREE.SphereGeometry(12.5, 40, 32),
    new THREE.ShaderMaterial({
      uniforms: moonUniforms,
      vertexShader: moonVertex,
      fragmentShader: moonFragment,
      transparent: true,
      depthWrite: true,
    }),
  )
  moonMesh.visible = false
  scene.add(moonMesh)

  // Distant solar corona in the 1-o'clock deep-space direction.
  const coronaUniforms = { uOpacity: { value: 0 } }
  const coronaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.ShaderMaterial({
      uniforms: coronaUniforms,
      vertexShader: coronaVertex,
      fragmentShader: coronaFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  )
  coronaMesh.renderOrder = -1
  coronaMesh.frustumCulled = false
  coronaMesh.visible = false
  scene.add(coronaMesh)

  let satActive = false
  let satAge = 0
  let satDuration = 3.6
  let satCooldown = 11
  let moonAngle = 0.62
  const satAxis = new THREE.Vector3(0.32, 0.91, 0.26).normalize()
  const satStart = new THREE.Vector3(1, 0, 0)
  const satOrbitRadius = R + 24

  // Scratch vectors to keep per-frame updates allocation-free.
  const forward = new THREE.Vector3()
  const right = new THREE.Vector3()
  const up = new THREE.Vector3()
  const head = new THREE.Vector3()
  const tail = new THREE.Vector3()
  const tmp = new THREE.Vector3()

  function spawnMeteor(slot: MeteorSlot, camera: THREE.Camera) {
    camera.getWorldDirection(forward).normalize()
    right.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize()
    up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize()

    const ringAngle = rand() * Math.PI * 2
    const spread = 0.28 + rand() * 0.34
    slot.origin
      .copy(forward)
      .addScaledVector(right, Math.cos(ringAngle) * spread)
      .addScaledVector(up, Math.sin(ringAngle) * spread * 0.72)
      .normalize()
      .multiplyScalar(SKY_DISTANCE)

    const dirAngle = -Math.PI * (0.65 + rand() * 0.35) + (rand() < 0.35 ? Math.PI : 0)
    slot.tangent
      .copy(right)
      .multiplyScalar(Math.cos(dirAngle))
      .addScaledVector(up, Math.sin(dirAngle))
      .normalize()

    slot.side.crossVectors(slot.tangent, forward).normalize()
    slot.age = 0
    slot.duration = 0.75 + rand() * 0.55
    slot.speed = 320 + rand() * 210
    slot.length = 155 + rand() * 145
    slot.width = 4.2 + rand() * 3.2
    slot.color.copy(palette[Math.floor(rand() * palette.length)])
    slot.active = true
  }

  function spawnSatellite(camera: THREE.Camera) {
    camera.getWorldDirection(forward).normalize()
    right.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize()
    up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize()
    satStart
      .copy(forward)
      .multiplyScalar(-0.35)
      .addScaledVector(right, 0.72 + (rand() - 0.5) * 0.3)
      .addScaledVector(up, 0.55 + (rand() - 0.5) * 0.3)
      .normalize()
    satAxis
      .copy(forward)
      .multiplyScalar(0.25)
      .addScaledVector(up, 0.85)
      .addScaledVector(right, -0.45 + rand() * 0.9)
      .normalize()
    satAge = 0
    satDuration = 2.8 + rand() * 1.6
    satActive = true
  }

  function clearSlot(i: number) {
    const base = i * 4
    alphas[base] = alphas[base + 1] = alphas[base + 2] = alphas[base + 3] = 0
  }

  function setPixelRatio(ratio: number) {
    flareUniforms.uPixelRatio.value = ratio
  }

  function update(
    camera: THREE.Camera,
    dt: number,
    farView: number,
    orbit: number,
    calm: boolean,
    deepSpace = 0,
  ) {
    // Update orbiting Moon and distant Sun corona (visible in orbit & deep space even when calm).
    const bodyAlpha = orbit * (0.55 + 0.45 * deepSpace)
    moonMesh.visible = bodyAlpha > 0.04
    if (moonMesh.visible) {
      if (!calm) moonAngle += dt * 0.022
      const moonOrbitR = 355
      moonMesh.position.set(
        Math.cos(moonAngle) * moonOrbitR,
        Math.sin(moonAngle * 0.7) * 86 + 34,
        Math.sin(moonAngle) * moonOrbitR,
      )
      moonMesh.rotation.y = moonAngle * 0.5
      moonUniforms.uOpacity.value = Math.min(1, bodyAlpha * 1.15)
    }

    const coronaAlpha = orbit * (0.24 + 0.58 * deepSpace)
    coronaMesh.visible = coronaAlpha > 0.03
    if (coronaMesh.visible) {
      camera.getWorldDirection(forward).normalize()
      right.set(1, 0, 0).applyQuaternion(camera.quaternion).normalize()
      up.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize()
      coronaMesh.position
        .copy(camera.position)
        .addScaledVector(forward, 1750)
        .addScaledVector(right, 520)
        .addScaledVector(up, 420)
      coronaMesh.quaternion.copy(camera.quaternion)
      coronaUniforms.uOpacity.value = coronaAlpha
    }

    const visibility = calm ? 0 : farView * (0.35 + 0.65 * orbit)
    meteorUniforms.uVisibility.value = visibility
    meteorMesh.visible = visibility > 0.01

    if (!meteorMesh.visible) {
      flarePoints.visible = false
      return
    }

    meteorMesh.position.copy(camera.position)

    let dirty = false
    for (let i = 0; i < METEOR_COUNT; i++) {
      const slot = slots[i]
      if (!slot.active) {
        slot.cooldown -= dt
        if (slot.cooldown <= 0) {
          spawnMeteor(slot, camera)
          dirty = true
        } else {
          continue
        }
      }

      slot.age += dt
      const u = slot.age / slot.duration
      if (u >= 1) {
        slot.active = false
        slot.cooldown = (deepSpace > 0.3 ? 3.2 : 5.5) + rand() * 7.5
        clearSlot(i)
        dirty = true
        continue
      }

      const envelope = Math.sin(Math.PI * u) ** 0.7
      const travel = slot.speed * slot.age
      const curLen = slot.length * Math.min(1, u * 3.2) * (1 - Math.max(0, u - 0.65) * 1.2)

      head.copy(slot.origin).addScaledVector(slot.tangent, travel)
      tail.copy(head).addScaledVector(slot.tangent, -Math.max(12, curLen))

      const vBase = i * 4
      const pBase = vBase * 3
      const halfW = slot.width * 0.5

      tmp.copy(tail).addScaledVector(slot.side, -halfW)
      positions[pBase] = tmp.x
      positions[pBase + 1] = tmp.y
      positions[pBase + 2] = tmp.z

      tmp.copy(tail).addScaledVector(slot.side, halfW)
      positions[pBase + 3] = tmp.x
      positions[pBase + 4] = tmp.y
      positions[pBase + 5] = tmp.z

      tmp.copy(head).addScaledVector(slot.side, -halfW)
      positions[pBase + 6] = tmp.x
      positions[pBase + 7] = tmp.y
      positions[pBase + 8] = tmp.z

      tmp.copy(head).addScaledVector(slot.side, halfW)
      positions[pBase + 9] = tmp.x
      positions[pBase + 10] = tmp.y
      positions[pBase + 11] = tmp.z

      for (let k = 0; k < 4; k++) {
        alphas[vBase + k] = envelope * 0.88
        const cOff = (vBase + k) * 3
        colors[cOff] = slot.color.r
        colors[cOff + 1] = slot.color.g
        colors[cOff + 2] = slot.color.b
      }
      dirty = true
    }

    if (dirty) {
      posAttr.needsUpdate = true
      alphaAttr.needsUpdate = true
      colorAttr.needsUpdate = true
    }

    if (!satActive) {
      satCooldown -= dt
      flarePoints.visible = false
      if (satCooldown <= 0 && orbit > 0.45) {
        spawnSatellite(camera)
      }
    } else {
      satAge += dt
      const u = satAge / satDuration
      if (u >= 1) {
        satActive = false
        satCooldown = 14 + rand() * 14
        flarePoints.visible = false
      } else {
        const angle = (u - 0.5) * 0.42
        tmp.copy(satStart).applyAxisAngle(satAxis, angle).normalize().multiplyScalar(satOrbitRadius)
        flarePos[0] = tmp.x
        flarePos[1] = tmp.y
        flarePos[2] = tmp.z
        flarePosAttr.needsUpdate = true
        flareUniforms.uAlpha.value = Math.sin(Math.PI * u) ** 3 * 0.78 * visibility
        flarePoints.visible = flareUniforms.uAlpha.value > 0.01
      }
    }
  }

  return { update, setPixelRatio }
}
