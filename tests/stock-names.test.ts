import { expect, it } from 'vitest'
import { stockDisplayName } from '../src/i18n'
import { searchTargets } from '../src/market/filters'
import { createTestUniverse } from './fixtures'

it('英文行情按完整证券代码显示中文简称，保留前导零并区分同号股票', () => {
  expect(stockDisplayName('300502', 'EOPTOLINK', 'zh')).toBe('新易盛')
  expect(stockDisplayName('000001.SZ', 'PING AN BANK', 'zh')).toBe('平安银行')
  expect(stockDisplayName('00700.HK', 'TENCENT', 'zh')).toBe('腾讯控股')
  expect(stockDisplayName('2330.HK', 'CHINA UPTOWN', 'zh')).toBe('中国上城')
  expect(stockDisplayName('2330.TW', 'TAIWAN SEMICONDUCTOR', 'zh')).toBe('台积电')
  expect(stockDisplayName('5274.TWO', 'ASPEED', 'zh')).toBe('信骅')
})

it('优先保留行情里的中文新名和英文界面原名，不按英文片段猜公司', () => {
  expect(stockDisplayName('300502', '最新简称', 'zh')).toBe('最新简称')
  expect(stockDisplayName('000858', '五 粮 液', 'zh')).toBe('五粮液')
  expect(stockDisplayName('300502', 'EOPTOLINK', 'en')).toBe('EOPTOLINK')
  expect(stockDisplayName('9999.TW', 'Other Semiconductor Manufacturing', 'zh')).toBe(
    'Other Semiconductor Manufacturing',
  )
})

it('中文显示名、原始英文名和代码均能找到同一只股票', () => {
  const data = createTestUniverse()
  const stock = data.stocks.find((s) => s.code === '300750')!
  stock.name = 'CATL'
  for (const q of ['宁德时代', 'CATL', '300750']) {
    expect(searchTargets(data, q)[0]).toBe(stock)
  }
})
