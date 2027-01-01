import { useEffect, useRef } from 'react'
import { basis, ll, rad } from '../engine/geo'
import { isLand } from '../market/headquarters'

// Sample the same coastlines as the main planet once. No second WebGL context.
function sampleLand() {
  const dots = []
  for (let lat = -88; lat <= 88; lat += 2) {
    const columns = Math.round(180 * Math.cos(lat * rad))
    for (let i = 0; i < columns; i++) {
      const lon = (360 * i) / columns - 180
      if (isLand(lon, lat)) dots.push(ll(lon, lat))
    }
  }
  return dots
}
let land: ReturnType<typeof sampleLand> | undefined

export function CompanyGlobe({ lon, lat }: { lon?: number; lat?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    const located = lon != null && lat != null
    // Keep nearby cities in the same frame so their pins move relative to the coast.
    const viewLon = located ? Math.round(lon / 20) * 20 + 8 : 115
    const viewLat = located ? Math.round(lat / 15) * 15 - 15 : 20
    const { n, east, south } = basis(viewLon, viewLat)
    ctx.setTransform(2, 0, 0, 2, 190, 190)
    ctx.clearRect(-95, -95, 190, 190)
    ctx.shadowBlur = 0
    ctx.fillStyle = '#7ae4ff'
    land ??= sampleLand()
    for (const point of land) {
      const depth = point.dot(n)
      if (depth <= 0) continue
      ctx.globalAlpha = 0.24 + depth * 0.55
      ctx.beginPath()
      ctx.arc(94 * point.dot(east), 94 * point.dot(south), 0.5 + depth * 0.56, 0, Math.PI * 2)
      ctx.fill()
    }
    if (!located) return
    // Project the actual headquarters, never a displaced stock marker.
    const site = ll(lon, lat)
    ctx.globalAlpha = 1
    ctx.translate(94 * site.dot(east), 94 * site.dot(south))
    ctx.shadowColor = '#00faff'
    ctx.shadowBlur = 15
    ctx.fillStyle = '#fff'
    ctx.lineWidth = 1.4
    ctx.strokeStyle = '#91ffff'
    for (const radius of [4, 8, 14]) {
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, Math.PI * 2)
      if (radius === 4) ctx.fill()
      else ctx.stroke()
      ctx.globalAlpha *= 0.8
    }
  }, [lon, lat])

  return (
    <div className="company-orbit" aria-hidden="true">
      <canvas width="380" height="380" ref={canvas} />
      <svg viewBox="0 0 280 190" fill="none">
        <g transform="translate(0 -12) rotate(24 140 95)" stroke="#90deff">
          <ellipse cx="140" cy="95" rx="137" ry="34" strokeOpacity=".34" strokeDasharray="2 4" />
          <path d="M 7 88 C -20 130 276 148 276 91" strokeOpacity=".65" />
          <circle cx="74" cy="120" r="2" fill="white" />
        </g>
      </svg>
    </div>
  )
}
