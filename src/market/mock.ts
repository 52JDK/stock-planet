import { R, ground, basis, hash, clamp } from '../engine/geo'
import type { Market, City, Stock, Universe } from './types'
import { CN, cnSeed, usa, NAME_A, NAME_B, BOARD_PREFIX } from './seeds'
const { sin, cos, PI, min, max, sqrt } = Math
interface Seed {
  code: string
  name: string
  sec?: number
  pct?: number
  turnover?: number
  leader?: boolean
  netFlow?: number
  watch?: boolean
}
// Preserve the prototype's deterministic layout. Positions represent sectors, not company addresses.
export function createMockUniverse(saved: Set<string> | null = null): Universe {
  const markets: Market[] = [],
    cities: City[] = [],
    ALL_STOCKS: Stock[] = [],
    landmarks: Stock[] = []
  function market(
    id: string,
    name: string,
    x: number,
    y: number,
    count: number,
    scale: number,
    names: string[],
    seed: Seed[],
    currency = 'USD',
  ) {
    const f = basis(x, y),
      m: Market = {
        pct: 0,
        show: false,
        ...f,
        id,
        name,
        x,
        y,
        scale,
        count,
        currency,
        groups: [],
        stocks: [],
        pos: f.n.clone().multiplyScalar(R),
      }
    markets.push(m)
    names.forEach((title, j) => {
      const layout = { ...CN[j] }
      if (id === 'US' && j === 4) layout.gx = 24
      if (id === 'US' && j === 3) layout.gx = -22
      if (id === 'US' && j === 6) layout.gz = 11
      if (names.length <= 3) {
        layout.gx = [-9, 9, 0][j]
        layout.gz = [-3, -4, 9][j]
        layout.spread = 9
        layout.bias += 1.3 * sin(2.4 * markets.length) - 1.16
      }
      layout.gx *= scale
      layout.gz *= scale
      layout.spread *= scale
      const c: City = {
        ...layout,
        name: title,
        m,
        j,
        items: [],
        pos: ground(m, layout.gx, layout.gz),
        caption: ground(m, layout.gx, layout.gz + layout.spread * 0.85, 0.2),
      }
      cities.push(c)
      m.groups.push(c)
    })
    let seen = new Set(),
      next = 0
    for (let i = 0; i < count; i++) {
      const idx = ALL_STOCKS.length,
        h = (n: number) => hash(idx * n + 7 + n),
        o = seed[i],
        j = o ? (o.sec ?? i % names.length) : i % names.length,
        c = m.groups[j],
        k = c.items.length
      let a, r
      if (o) {
        a = k * 2.15 + j * 0.7
        r = (1.6 + k * 2.1) * scale
      } else if (h(13) < 0.36) {
        a = (Math.floor(h(19) * 5) * PI * 2) / 5 + j * 0.4 + (h(7) - 0.5) * 0.14
        r = h(3) ** 0.85 * c.spread * 1.45
      } else {
        a = h(7) * 2 * PI
        r = min(1.55, sqrt(-2 * Math.log(max(0.001, h(3)))) * 0.36) * c.spread
      }
      const pos = ground(m, c.gx + cos(a) * r, c.gz + sin(a) * r, 0.055)
      let code = o?.code
      if (!code) {
        do {
          code =
            id === 'CN'
              ? BOARD_PREFIX[next % 6] + String(Math.floor(next / 6)).padStart(3, '0')
              : id + String(next + 1).padStart(4, '0')
          next++
        } while (seen.has(code))
      }
      seen.add(code)
      const pct = o?.pct ?? +clamp(c.bias + (h(11) + h(5) - 1) * 9.4, -9.98, 10.05).toFixed(2)
      const turnover = o?.turnover ?? +(o ? 55 + h(17) * 70 : 0.4 + h(23) ** 3 * 55).toFixed(1)
      const key = id + '-' + code
      const s: Stock = {
        active: false,
        idx,
        c,
        m,
        key,
        code,
        name:
          o?.name ||
          (id === 'CN'
            ? NAME_A[i % 36] + NAME_B[(i * 5) % 18] + Math.floor(i / 36)
            : c.name + ' · ' + i),
        pct,
        pos,
        normal: pos.clone().normalize(),
        turnover,
        tier: o ? 2 : i < seed.length + 48 ? 3 : 1,
        isLeader: o?.leader ?? !!o,
        price: +(8 + h(29) ** 1.6 * 195).toFixed(2),
        netFlow: o?.netFlow ?? +((pct * turnover) / (o ? 55 : 28)).toFixed(2),
        isWatch: saved ? saved.has(key) : (o?.watch ?? (id === 'US' && i === 0)),
      }
      if (o) landmarks.push(s)
      c.items.push(s)
      m.stocks.push(s)
      ALL_STOCKS.push(s)
    }
  }
  market(
    'CN',
    '中国 A 股',
    108,
    34,
    5200,
    1,
    CN.map((c) => c.name),
    cnSeed,
    'CNY',
  )
  market(
    'US',
    '美国',
    -99,
    38,
    25,
    1,
    ['AI 芯片谷', '云与软件', '消费电子', '新能源与航天', '华尔街金融', '创新医药', '能源消费'],
    usa.map(([code, name, sec, pct]) => ({ code, name, sec, pct })),
  )
  for (const [id, name, x, y, n, k, cur, a, b] of [
    ['HK', '中国香港', 114.17, 22.3, 25, 0.095, 'HKD', '00700 腾讯控股', '09988 阿里巴巴'],
    ['JP', '日本', 138, 36, 25, 0.34, 'JPY', '7203 丰田汽车', '6758 索尼'],
    ['KR', '韩国', 127.5, 36, 25, 0.16, 'KRW', '005930 三星电子', '000660 SK海力士'],
    ['TW', '中国台湾', 120.9, 23.7, 25, 0.12, 'TWD', '2330 台积电', '2317 鸿海'],
    ['GB', '英国', -2, 52.6, 21, 0.21, 'GBP', 'HSBA 汇丰控股', 'AZN 阿斯利康'],
    ['EU', '泛欧', 2.35, 48.85, 25, 0.22, 'EUR', 'ASML 阿斯麦', 'MC 路威酩轩'],
    ['DE', '德国', 10.3, 51.4, 25, 0.22, 'EUR', 'SAP 思爱普', 'SIE 西门子'],
    ['CH', '瑞士', 8.3, 46.9, 25, 0.11, 'CHF', 'NESN 雀巢', 'ROG 罗氏'],
    ['ME', '中东', 47, 25, 25, 0.36, 'SAR', '2222 沙特阿美', '2010 沙特基础工业'],
    ['IN', '印度', 77, 21, 24, 0.55, 'INR', 'TCS 塔塔咨询', 'RELIANCE 信实工业'],
    ['SG', '新加坡', 103.82, 1.35, 25, 0.095, 'SGD', 'D05 星展集团', 'U11 大华银行'],
    ['AU', '澳大利亚', 147, -33, 25, 0.42, 'AUD', 'BHP 必和必拓', 'CBA 联邦银行'],
    ['CA', '加拿大', -98, 53, 25, 0.55, 'CAD', 'RY 加拿大皇家银行', 'SHOP Shopify'],
    ['BR', '巴西', -47, -20, 25, 0.48, 'BRL', 'VALE3 淡水河谷', 'PETR4 巴西石油'],
    ['IT', '意大利', 12.5, 41.9, 25, 0.25, 'EUR', 'UCG 联合信贷', 'ENI 埃尼'],
    ['SE', '瑞典', 18.06, 59.33, 25, 0.13, 'SEK', 'VOLV-B 沃尔沃', 'ATCO-A 阿特拉斯'],
    ['NO', '挪威', 10.75, 59.91, 25, 0.1, 'NOK', 'EQNR 挪威国家石油', 'DNB 挪威银行'],
    ['DK', '丹麦', 12.57, 55.68, 25, 0.09, 'DKK', 'NOVO-B 诺和诺德', 'ORSTED 沃旭能源'],
    ['FI', '芬兰', 24.94, 60.17, 25, 0.1, 'EUR', 'NOKIA 诺基亚', 'NESTE 耐思特'],
    ['PL', '波兰', 21.01, 52.23, 25, 0.2, 'PLN', 'PKN 波兰石油', 'PKO 波兰储蓄银行'],
    ['AT', '奥地利', 16.37, 48.21, 25, 0.08, 'EUR', 'EBS 第一银行', 'OMV 石油'],
    ['GR', '希腊', 23.73, 37.98, 25, 0.08, 'EUR', 'EUROB 欧洲银行', 'NBG 国家银行'],
    ['TR', '土耳其', 28.98, 41.01, 25, 0.22, 'TRY', 'ASELS 阿塞尔桑', 'THYAO 土耳其航空'],
    ['EG', '埃及', 31.24, 30.04, 23, 0.14, 'EGP', 'COMI 商业国际银行', 'HRHO 东方资本'],
    ['IL', '以色列', 34.78, 32.08, 25, 0.12, 'ILS', 'TEVA 梯瓦制药', 'POLI 以色列第一银行'],
    ['MX', '墨西哥', -99.13, 19.43, 22, 0.2, 'MXN', 'GMEXICO 墨西哥集团', 'WALMEX 沃尔玛墨西哥'],
    ['AR', '阿根廷', -58.38, -34.6, 15, 0.12, 'ARS', 'YPFD YPF石油', 'GGAL 加利西亚银行'],
    ['CL', '智利', -70.67, -33.45, 25, 0.1, 'CLP', 'CHILE 智利银行', 'SQM 化学矿业'],
    ['NZ', '新西兰', 174.76, -41.29, 25, 0.08, 'NZD', 'FPH 斐雪派克', 'AIR 新西兰航空'],
    ['MY', '马来西亚', 101.69, 3.14, 24, 0.16, 'MYR', 'MAYBANK 马来亚银行', 'CIMB 联昌国际'],
    ['ID', '印度尼西亚', 106.85, -6.21, 25, 0.3, 'IDR', 'BBCA 中亚银行', 'BBRI 人民银行'],
    ['TH', '泰国', 100.5, 13.75, 25, 0.24, 'THB', 'DELTA 台达电子', 'PTT 泰国石油'],
    ['VN', '越南', 105.85, 21.03, 25, 0.16, 'VND', 'VIC 万盛集团', 'HPG 和发钢铁'],
    ['PK', '巴基斯坦', 67.02, 24.86, 24, 0.12, 'PKR', 'OGDC 石油天然气', 'PPL 巴基斯坦石油'],
  ] as const)
    market(
      id,
      name,
      x,
      y,
      n,
      k,
      ['科技制造', '金融消费', '产业能源'],
      [a, b].map((label) => {
        const [code, name] = label.split(' ')
        return { code, name }
      }),
      cur,
    )
  return { markets, cities, stocks: ALL_STOCKS, landmarks }
}

export function simulatePulse(ALL_STOCKS: Stock[]) {
  const TOTAL_STOCKS = ALL_STOCKS.length
  for (let i = 0; i < 420; i++) {
    let s = ALL_STOCKS[Math.floor(Math.random() * TOTAL_STOCKS)]
    s.pct = +clamp(s.pct + Math.random() * 6 - 3, -11, 13).toFixed(2)
    s.netFlow = +((s.pct * s.turnover) / 38).toFixed(2)
  }
}
