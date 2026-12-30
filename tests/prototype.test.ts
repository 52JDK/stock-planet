import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { it, expect } from 'vitest'
it('原版单文件保持逐字节不变', () => {
  const original = readFileSync(new URL('../股票星球.html', import.meta.url))
  expect(createHash('sha256').update(original).digest('hex')).toBe(
    '1d7cbad5d27a504fa37d1374a13bc0b8369073b7d127a48106338ff37d8622d9',
  )
})
