import { expect, it } from 'vitest'
import { localProfile } from '../src/market/companyCatalog'

it('keeps exchange and language specific to the selected listing', () => {
  expect(localProfile('HK-1211.HK', 'zh')?.exchange).toBe('HKEX')
  expect(localProfile('CN-002594', 'en')?.exchange).toBe('SZSE')
  expect(localProfile('CN-002594', 'zh')?.name).toBe('比亚迪股份有限公司')
  expect(localProfile('US-002594', 'en')).toBeUndefined()
})
