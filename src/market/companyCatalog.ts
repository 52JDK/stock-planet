import type { Locale } from '../i18n'

export interface Profile {
  name: string
  location: string
  industry: string
  exchange: string
  summary: string
  website: string
  source: string
  url: string
  updated: string
  stale?: boolean
}

type Details = [name: string, location: string, industry: string, summary: string]
const catalog = new Map<
  string,
  { zh: Details; en: Details; website: string; url: string; exchange: string }
>()
function add(
  listings: Record<string, string>,
  website: string,
  zh: Details,
  en: Details,
  url = website,
) {
  for (const [key, exchange] of Object.entries(listings))
    catalog.set(key, { zh, en, website, url, exchange })
}
add(
  { 'CN-300750': 'SZSE' },
  'https://www.catl.com/',
  [
    '宁德时代新能源科技股份有限公司',
    '福建宁德',
    '动力电池',
    '为新能源汽车和储能系统研发、生产电池，也开展电池材料回收业务。',
  ],
  [
    'Contemporary Amperex Technology Co., Limited',
    'Ningde, China',
    'Batteries',
    'Develops batteries for electric vehicles and energy storage, and recycles battery materials.',
  ],
  'https://www.catl.com/en/about/profile/',
)
add(
  { 'HK-0700.HK': 'HKEX' },
  'https://www.tencent.com/',
  [
    '腾讯控股有限公司',
    '广东深圳',
    '互联网服务',
    '运营微信、QQ 等社交平台，提供游戏、数字内容、广告、支付和云服务。',
  ],
  [
    'Tencent Holdings Limited',
    'Shenzhen, China',
    'Internet services',
    'Operates Weixin, WeChat and QQ, with businesses in games, media, advertising, payments and cloud services.',
  ],
  'https://www.tencent.com/who-we-are/our-story/',
)
add(
  { 'CN-600519': 'SSE' },
  'https://www.moutaichina.com/mtgf/',
  [
    '贵州茅台酒股份有限公司',
    '贵州仁怀',
    '白酒',
    '生产和销售贵州茅台酒及茅台系列酒，主要产品为酱香型白酒。',
  ],
  [
    'Kweichow Moutai Co., Ltd.',
    'Renhuai, China',
    'Distilled spirits',
    'Produces and sells Moutai and related lines of sauce-aroma baijiu.',
  ],
  'https://www.moutaichina.com/mtgf/articleFileDir/2026-04/17/e1cfd9e4d71d4e32a69b79c707f3a82e.pdf#page=3',
)
add(
  { 'CN-688981': 'SSE', 'HK-0981.HK': 'HKEX' },
  'https://www.smics.com/en/',
  [
    '中芯国际集成电路制造有限公司',
    '上海',
    '晶圆代工',
    '为芯片设计企业提供集成电路晶圆代工、工艺开发和配套技术服务。',
  ],
  [
    'Semiconductor Manufacturing International Corporation',
    'Shanghai, China',
    'Semiconductors',
    'Provides wafer fabrication, process development and technical support for chip designers.',
  ],
  'https://www.smics.com/uploads/e_SMIC%202024%20ESG%20report.pdf#page=3',
)
add(
  { 'CN-002594': 'SZSE', 'HK-1211.HK': 'HKEX' },
  'https://www.byd.com/',
  [
    '比亚迪股份有限公司',
    '广东深圳',
    '新能源汽车',
    '研发和生产新能源汽车、动力电池和储能系统，业务也涵盖电子制造及轨道交通。',
  ],
  [
    'BYD Company Limited',
    'Shenzhen, China',
    'Electric vehicles',
    'Makes electric and hybrid vehicles, batteries, energy storage systems, electronics and rail transit equipment.',
  ],
  'https://www.byd.com/en/about-byd',
)
add(
  { 'US-NVDA': 'Nasdaq' },
  'https://www.nvidia.com/',
  [
    'NVIDIA Corporation',
    '美国圣克拉拉',
    '半导体',
    '设计图形处理器和加速计算系统，提供 CUDA 软件平台，应用于人工智能、科学计算和游戏。',
  ],
  [
    'NVIDIA Corporation',
    'Santa Clara, US',
    'Semiconductors',
    'Designs GPUs, accelerated computing systems and the CUDA software platform for AI, science and gaming.',
  ],
  'https://www.nvidia.com/en-us/about-nvidia/',
)
add(
  { 'US-AAPL': 'Nasdaq' },
  'https://www.apple.com/',
  [
    'Apple Inc.',
    '美国库比蒂诺',
    '消费电子',
    '设计和销售 iPhone、Mac、iPad 等设备，开发操作系统并提供应用商店、云存储和订阅服务。',
  ],
  [
    'Apple Inc.',
    'Cupertino, US',
    'Consumer electronics',
    'Designs iPhone, Mac and iPad devices and provides operating systems, apps, cloud storage and subscription services.',
  ],
  'https://www.apple.com/newsroom/',
)
add(
  { 'US-MSFT': 'Nasdaq' },
  'https://www.microsoft.com/',
  [
    'Microsoft Corporation',
    '美国雷德蒙德',
    '软件与云计算',
    '提供 Azure 云服务、Microsoft 365 办公应用和 Windows 操作系统，也经营游戏业务。',
  ],
  [
    'Microsoft Corporation',
    'Redmond, US',
    'Software and cloud',
    'Provides Azure cloud services, Microsoft 365, Windows and gaming products.',
  ],
  'https://www.microsoft.com/en-us/about',
)
add(
  { 'US-TSLA': 'Nasdaq' },
  'https://www.tesla.com/',
  ['Tesla, Inc.', '美国奥斯汀', '电动汽车', '设计和制造电动汽车，提供充电、储能及太阳能产品和服务。'],
  [
    'Tesla, Inc.',
    'Austin, US',
    'Electric vehicles',
    'Designs and builds electric vehicles, charging infrastructure, battery storage and solar products.',
  ],
  'https://www.tesla.com/about',
)
add(
  { 'TW-2330.TW': 'TWSE', 'US-TSM': 'NYSE' },
  'https://www.tsmc.com/',
  [
    '台湾积体电路制造股份有限公司',
    '新竹',
    '晶圆代工',
    '为芯片设计企业制造集成电路，提供晶圆代工和先进封装服务。',
  ],
  [
    'Taiwan Semiconductor Manufacturing Company Limited',
    'Hsinchu, Taiwan',
    'Semiconductors',
    'Manufactures integrated circuits for chip designers and offers advanced packaging services.',
  ],
  'https://www.tsmc.com/english/aboutTSMC/company_profile',
)

export function localProfile(key: string, locale: Locale): Profile | undefined {
  const entry = catalog.get(key)
  if (!entry) return
  const [name, location, industry, summary] = entry[locale]
  const { exchange, website, url } = entry
  return {
    name,
    location,
    industry,
    summary,
    exchange,
    website,
    url,
    source: locale === 'zh' ? '公司公开资料' : 'Company materials',
    updated: '2026-12-31',
  }
}
