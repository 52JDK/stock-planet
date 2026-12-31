import { describe, expect, it } from 'vitest'
import { dawnFrame, introDuration } from '../src/engine/dawn'

describe('orbital dawn', () => {
  it('starts with a dark horizon and reveals land before stocks', () => {
    expect(dawnFrame(0)).toMatchObject({ close: 1, land: 0, stocks: 0, title: 0 })
    expect(dawnFrame(0.4).land).toBeGreaterThan(0)
    expect(dawnFrame(0.4).stocks).toBe(0)
    expect(dawnFrame(0.76)).toMatchObject({ stocks: 1, title: 1, close: 0 })
  })
  it('hands back the unmodified view', () => {
    expect(dawnFrame(1)).toEqual({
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
  it('plays the full opening on every visit without needing browser storage', () => {
    expect(introDuration(false)).toBe(4800)
    expect(introDuration(false)).toBe(4800)
  })
  it('skips the opening with reduced motion', () => {
    expect(introDuration(true)).toBe(0)
  })
})
