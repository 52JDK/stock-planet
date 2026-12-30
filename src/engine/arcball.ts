import { Euler, Quaternion, Vector3 } from 'three'
import { angular, clamp, rad, R, smooth } from './geo'

export const globeDistance = 275
export const defaultTilt = 12 * rad
export const spinRate = 5
// Keep the release curve in seconds. Pointer frequency and display refresh
// rate are independent, particularly on trackpads and high-refresh displays.
const maxSpeed = 2.32
const coastSeconds = 0.45
const holdMs = 1050
type Pose = { x: number; y: number; z: number; roll: number }
type Point = { x: number; y: number }

export function createArcball() {
  const rotation = new Quaternion(),
    delta = new Quaternion(),
    euler = new Euler(0, 0, 0, 'YXZ')
  const freeVelocity = new Vector3(),
    axis = new Vector3(),
    a = new Vector3(),
    b = new Vector3()
  let held = false,
    lastMove = -Infinity,
    resumeAt = -Infinity,
    free = false,
    coasting = false,
    speed = 0

  // Map a screen point to the visible cap of a perspective sphere. Blend into
  // a soft extension near the limb so a drag never accelerates into a singularity.
  function project(out: Vector3, p: Point, z: number, width: number, height: number, fov: number) {
    const x = p.x - width / 2,
      y = height / 2 - p.y,
      d = Math.hypot(x, y)
    if (d === 0) return out.set(0, 0, 1)
    const ratio = R / (R + z)
    const focal = height / (2 * Math.tan((fov * rad) / 2))
    const radius = (focal * ratio) / Math.sqrt(1 - ratio * ratio)
    const r = d / radius
    const u = r <= 0.73 ? r : 0.73 + 0.27 * Math.tanh((r - 0.73) / 0.27)
    const rayAngle = Math.atan((u * radius) / focal)
    const angle = Math.asin(clamp(Math.sin(rayAngle) / ratio)) - rayAngle
    const scale = Math.sin(angle) / d
    return out.set(x * scale, y * scale, Math.cos(angle))
  }

  // Inverse rotation of the view is the same rigid rotation as turning the
  // whole Earth. All geodetic positions, picking rays and labels stay in one frame.
  function apply(pose: Pose, q: Quaternion) {
    rotation.setFromEuler(euler.set(-pose.y * rad, pose.x * rad, pose.roll, 'YXZ'))
    rotation.multiply(q).normalize()
    readView(pose, rotation)
  }
  function readView(pose: Pose, view: Quaternion) {
    const before = pose.x
    euler.setFromQuaternion(view, 'YXZ')
    pose.x = before + angular(euler.y / rad, before)
    pose.y = -euler.x / rad
    pose.roll = euler.z
  }
  function pause(t: number, delay = holdMs) {
    freeVelocity.set(0, 0, 0)
    speed = 0
    coasting = false
    resumeAt = t + delay
    lastMove = t
  }
  function begin(t: number, freeRotation = false) {
    held = true
    free = freeRotation
    pause(t)
  }
  function drag(
    pose: Pose,
    from: Point,
    to: Point,
    width: number,
    height: number,
    fov: number,
    t: number,
  ) {
    const dt = clamp((t - lastMove) / 1000, 0.001, 0.09)
    const weight = 1 - Math.exp(-dt / 0.045)
    if (free) {
      project(a, from, pose.z, width, height, fov)
      project(b, to, pose.z, width, height, fov)
      delta.setFromUnitVectors(b, a)
      apply(pose, delta)
      axis.set(delta.x, delta.y, delta.z)
      const angle = 2 * Math.atan2(axis.length(), delta.w)
      axis.normalize().multiplyScalar(angle / dt)
      if (axis.dot(freeVelocity) < 0 || t - lastMove > 90) freeVelocity.set(0, 0, 0)
      freeVelocity.lerp(axis, weight)
    } else {
      // Screen-space radius of the parallel under the centre of the view.
      // Cap the polar gain, where a degree spans almost no pixels.
      const focal = height / (2 * Math.tan((fov * rad) / 2))
      const radius = (focal * R * Math.max(0.65, Math.cos(pose.y * rad))) / pose.z
      const angle = (to.x - from.x) / radius
      if (!angle) return
      pose.x -= angle / rad
      if (angle * speed < 0 || t - lastMove > 90) speed = 0
      speed += (angle / dt - speed) * weight
    }
    lastMove = t
  }
  function end(t: number, cancel = false) {
    held = false
    const rate = free ? freeVelocity.length() : Math.abs(speed)
    const brake = 1 - smooth(16, 80, t - lastMove)
    const carry = maxSpeed * Math.tanh(rate / maxSpeed) * brake * smooth(0.05, 0.5, rate)
    if (cancel || carry < 0.001) return pause(t)
    if (free) freeVelocity.setLength(carry)
    else speed = Math.sign(speed) * carry
    coasting = true
    resumeAt = t
  }
  function tick(pose: Pose, t: number, dt: number, auto: boolean, calm: boolean) {
    if (held || calm || pose.z < globeDistance) return
    // Integrate only the part of this frame after release or the reading pause.
    const step = clamp((t - resumeAt) / 1000, 0, dt)
    if (!step) return
    const decay = Math.exp(-step / coastSeconds)
    const integral = coastSeconds * (1 - decay)
    const target = auto ? spinRate * rad * smooth(globeDistance, 380, pose.z) : 0
    // Free rotation acts in camera space. The ordinary signed velocity acts
    // around the Earth's axis, smoothly crossing zero after an opposite flick.
    const rate = freeVelocity.length()
    if (rate > 0.00001) {
      delta.setFromAxisAngle(axis.copy(freeVelocity).normalize(), rate * integral)
      apply(pose, delta)
      freeVelocity.multiplyScalar(decay)
    }
    pose.x -= (target * step + (speed - target) * integral) / rad
    speed = target + (speed - target) * decay
    if (Math.abs(speed - target) < 0.035 && freeVelocity.lengthSq() < 0.001) coasting = false
  }
  return {
    readView,
    begin,
    drag,
    end,
    pause,
    tick,
    get moving() {
      return held || coasting
    },
    get held() {
      return held
    },
  }
}
