// Market files are split by Vite. Opening a card loads only the selected exchange group.
type Index = Record<string, string | [name: string, id: string]>
const dark = new Set(
  ['CN-920166', 'CN-920357', 'CN-920445', 'CN-920679', 'HK-1392.HK', 'US-IOND'].map(
    (key) => 'sites/' + key + '.png',
  ),
)
const markets = import.meta.glob<Index>('./marks/*.json', { import: 'default' })

export async function lookupMark(market: string, code: string, name: string) {
  const load = markets['./marks/' + market + '.json']
  if (!load) return
  const index = await load()
  if (!Object.hasOwn(index, code)) return
  const entry = index[code]
  // Temporary HK counters can be reassigned. Empty entries suppress known placeholder images.
  if (Array.isArray(entry)) return name === entry[0] ? entry[1] : ''
  return entry
}

export function markSource(id: string) {
  if (/^[a-z0-9_-]+$/i.test(id))
    return { url: 'https://s3-symbol-logo.tradingview.com/' + id + '--big.svg', full: true }
  if (/^(?:sites\/)?[a-z0-9._-]+\.(?:ico|png|jpg)$/i.test(id) && !id.includes('..'))
    return {
      url: import.meta.env.BASE_URL + 'marks/' + id,
      dark: dark.has(id),
      full: ['tencent.png', 'apple.png', 'moutai.ico'].includes(id),
    }
}

// Only send a public domain to the icon service, never a profile URL, path or query.
export function websiteMark(website: string) {
  try {
    const url = new URL(website)
    if (
      !/^https?:$/.test(url.protocol) ||
      url.username ||
      url.password ||
      url.port ||
      !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(url.hostname)
    )
      return
    return { url: 'https://www.google.com/s2/favicons?domain=' + url.hostname + '&sz=64', full: false }
  } catch {
    return
  }
}
