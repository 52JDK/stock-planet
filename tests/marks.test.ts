import { expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { lookupMark, markSource, websiteMark } from '../src/market/marks'

it('keeps the original local icons and resolves symbols within their market', async () => {
  expect(await lookupMark('CN', '600519', '贵州茅台')).toBe('moutai.ico')
  expect(await lookupMark('CN', '000858', '五粮液')).toBe('wuliangye-yibin-co')
  expect(await lookupMark('US', 'TSLA', 'Tesla')).toBe('tesla')
  expect(await lookupMark('CN', 'TSLA', 'Tesla')).toBeUndefined()
  expect(await lookupMark('HK', '9988.HK', '阿里巴巴')).toBe('alibaba')
  expect(await lookupMark('HK', '2900.HK', 'different issuer')).toBe('')
  expect(await lookupMark('US', 'constructor', '')).toBeUndefined()
})

it('uses only known icon sources and omits private URL components', () => {
  expect(markSource('wuliangye-yibin-co')?.url).toBe(
    'https://s3-symbol-logo.tradingview.com/wuliangye-yibin-co--big.svg',
  )
  expect(markSource('../unrelated.png')).toBeUndefined()
  expect(markSource('https://other.example/logo.svg')).toBeUndefined()
  expect(websiteMark('https://www.example.org/issuer?tracking=1')?.url).toBe(
    'https://www.google.com/s2/favicons?domain=www.example.org&sz=64',
  )
  expect(websiteMark('https://user@other.example')).toBeUndefined()
  expect(websiteMark('file:///local/icon.png')).toBeUndefined()
})

it('validates all market files and every local image reference', async () => {
  const files = import.meta.glob<Record<string, string | [string, string]>>(
    '../src/market/marks/*.json',
    { import: 'default' },
  )
  expect(Object.keys(files)).toHaveLength(36)
  const broken = []
  let total = 0
  for (const load of Object.values(files)) {
    for (const row of Object.values(await load())) {
      const id = Array.isArray(row) ? row[1] : row
      if (!id) continue
      const source = markSource(id)
      if (!source || (!source.url.startsWith('https://') && !existsSync('public/marks/' + id)))
        broken.push(id)
      total++
    }
  }
  expect(broken).toEqual([])
  expect(total).toBeGreaterThan(17500)
})
