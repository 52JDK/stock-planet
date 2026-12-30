import { describe, expect, it } from 'vitest'
import { dawnFrame, introDuration } from '../src/engine/dawn'

describe('orbital dawn', () => {
  it('starts with a dark horizon and reveals land before stocks', () => {
    expect(dawnFrame(0)).toMatchObject({ close: 1, land: 0, stocks: 0, title: 0 })
    expect(dawnFrame(0.4).land).toBeGreaterThan(0)
    expect(dawnFrame(0.4).stocks).toBe(0)
    expect(dawnFrame(0.76)).toMatchObject({ stocks: 1, title: 1, close: 0 })
  })
  it.each([true, false])('hands back the unmodified view (quick=%s)', (quick) => {
    expect(dawnFrame(1, quick)).toEqual({
      close: 0,
      lift: 0,
      rise: 1,
      bearing: 1,
      flare: 0,
      land: 1,
      stocks: 1,
      title: 0,
    })
  })
  it('respects reduced motion and avoids a camera move on repeat visits', () => {
    expect(introDuration(true)).toBe(0)
    expect(dawnFrame(0.5, true)).toMatchObject({ close: 0, lift: 0, title: 0, flare: 0 })
  })
})
