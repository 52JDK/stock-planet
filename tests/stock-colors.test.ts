import { expect, it, vi } from 'vitest'
import { Scene, Points, Color, NormalBlending, type ShaderMaterial } from 'three'
import { createLights } from '../src/engine/lights'
import { createTestUniverse } from './fixtures'
import { quoteColor } from '../src/market/palette'

it('同一市场的上涨和下跌个股在全景与近景保持各自的颜色', () => {
  const data = createTestUniverse()
  const market = data.markets.find((m) => m.id === 'CN')!
  const samples = [market.stocks.find((s) => s.pct > 0)!, market.stocks.find((s) => s.pct < 0)!]
  const scene = new Scene()
  // The GPU input buffers can be inspected without rendering the halo texture.
  vi.stubGlobal('window', { devicePixelRatio: 1 })
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({ createRadialGradient: () => ({ addColorStop: vi.fn() }), fillRect: vi.fn() }),
    }),
  })
  try {
    const lights = createLights(scene, data)
    let particles: Points | undefined
    scene.traverse((o) => {
      if (o instanceof Points && o.geometry.hasAttribute('aColor')) particles = o
    })
    expect(particles).toBeDefined()
    expect(particles!.geometry.getAttribute('position').count).toBe(data.stocks.length)
    expect((particles!.material as ShaderMaterial).blending).toBe(NormalBlending)
    expect(particles!.geometry.hasAttribute('aMarketColor')).toBe(false)
    const color = particles!.geometry.getAttribute('aColor')
    for (const cnColors of [true, false]) {
      lights.sync({ selectedIdx: -1, spotlight: 'all', cnColors }, null)
      for (const z of [440, 48]) {
        lights.animate(0, z, true)
        for (const stock of samples) {
          const expected = new Color(quoteColor(stock.pct, cnColors))
          expect(color.getX(stock.idx)).toBeCloseTo(expected.r)
          expect(color.getY(stock.idx)).toBeCloseTo(expected.g)
          expect(color.getZ(stock.idx)).toBeCloseTo(expected.b)
        }
      }
    }
  } finally {
    vi.unstubAllGlobals()
  }
})
