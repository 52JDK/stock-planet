import { it, expect } from 'vitest'
import { quoteColor } from '../src/market/palette'
it('市场和个股的颜色随红涨绿跌设置反转，零涨跌保持中性', () => {
  expect(quoteColor(1, true)).toBe('#ff385c')
  expect(quoteColor(-1, true)).toBe('#00e8aa')
  expect(quoteColor(-1, false)).toBe(quoteColor(1, true))
  expect(quoteColor(1, false)).toBe(quoteColor(-1, true))
  expect(quoteColor(0, false)).toBe(quoteColor(0, true))
  expect(quoteColor(0, true)).not.toBe(quoteColor(1, true))
})
