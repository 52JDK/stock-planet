import { useEffect, useState } from 'react'
import { hasDetailsApi, quoteApiBase } from '../market/live'
import { lookupMark, markSource, websiteMark } from '../market/marks'
import type { Stock } from '../market/types'

export function CompanyMark({ stock, name }: { stock: Stock; name: string }) {
  const market = stock.m.id
  const code = stock.code
  const issuer = stock.name
  const [icon, setIcon] = useState<{ url: string; full: boolean; dark?: boolean; id?: string }>()
  const [loaded, setLoaded] = useState(false)
  const [failedId, setFailedId] = useState<string>()

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout> | undefined
    async function load() {
      const id = await lookupMark(market, code, issuer)
      if (signal.aborted) return
      if (id && id !== failedId) {
        const source = markSource(id)
        if (source) setIcon({ ...source, id })
        return
      }
      // A new listing may already have a profile before it has a catalog entry.
      if (!hasDetailsApi || id === '' || (market === 'HK' && /^29\d\d\./.test(code))) return
      timer = setTimeout(() => controller.abort(), 8500)
      const res = await fetch(quoteApiBase + '/api/company?' + new URLSearchParams({ market, code }), {
        signal,
      })
      if (!res.ok) return
      const profile = await res.json()
      if (!signal.aborted && profile.website) setIcon(websiteMark(profile.website))
    }
    setLoaded(false)
    setIcon(undefined)
    load()
      .catch(() => {
        /* Keep the initial if a provider is offline. */
      })
      .finally(() => clearTimeout(timer))
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [market, code, issuer, failedId])

  const initial = name.match(/^[NC]?(\p{Script=Han})/u)?.[1] ?? Array.from(name.trim() || stock.code)[0]
  return (
    <span className="company-initial" aria-hidden="true">
      {!loaded && initial}
      {icon && (
        <img
          key={icon.url}
          className="company-mark"
          src={icon.url}
          alt=""
          referrerPolicy="no-referrer"
          width="46"
          height="46"
          data-full={icon.full}
          data-dark={icon.dark}
          data-loaded={loaded}
          onLoad={({ currentTarget }) => {
            // The favicon endpoint can return a 16px generic globe with HTTP 404.
            // Browsers still fire load when that response contains decodable pixels.
            if (!icon.id && currentTarget.naturalWidth <= 16) {
              setIcon(undefined)
              return
            }
            setLoaded(true)
          }}
          onError={() => {
            setIcon(undefined)
            setLoaded(false)
            if (icon.id) setFailedId(icon.id)
          }}
        />
      )}
    </span>
  )
}
