import { Vector3 as V } from 'three'
export const R = 135,
  rad = Math.PI / 180
const { sin, cos, min, max } = Math
export const clamp = (v: number, a = 0, b = 1) => max(a, min(v, b)),
  smooth = (a: number, b: number, x: number) => {
    let k = clamp((x - a) / (b - a))
    return k * k * (3 - 2 * k)
  }
export const ll = (x: number, y: number) =>
  new V(sin(x * rad) * cos(y * rad), sin(y * rad), cos(x * rad) * cos(y * rad))
export const coords = (p: V) => [
  Math.atan2(p.x, p.z) / rad,
  Math.asin(clamp(p.y / p.length(), -1, 1)) / rad,
]
export function basis(x: number, y: number) {
  const n = ll(x, y),
    east = ll(x + 90, 0),
    south = east.clone().cross(n)
  return { n, east, south }
}
export function ground(frame: ReturnType<typeof basis>, x: number, z: number, h = 0.06) {
  const r = Math.hypot(x, z),
    a = r / R,
    k = sin(a) / (r || 1)
  return frame.n
    .clone()
    .multiplyScalar(cos(a))
    .addScaledVector(frame.east, x * k)
    .addScaledVector(frame.south, z * k)
    .multiplyScalar(R + h)
}
export function hash(n: number) {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}
export const angular = (x: number, y: number) => ((((x - y) % 360) + 540) % 360) - 180
