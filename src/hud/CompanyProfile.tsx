import { useEffect, useState } from 'react'
import { localProfile, type Profile } from '../market/companyCatalog'
import { quoteApiBase, hasDetailsApi } from '../market/live'
import type { Stock } from '../market/types'
import type { Locale } from '../i18n'

function link(url: string, label: string) {
  if (!/^https?:\/\//i.test(url)) return null
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {label} ↗
    </a>
  )
}

export function CompanyProfile({ stock, locale }: { stock: Stock; locale: Locale }) {
  const zh = locale === 'zh'
  const local = localProfile(stock.key, locale)
  const [remote, setRemote] = useState<Profile | null>()
  const [attempt, retry] = useState(0)
  const [expanded, expand] = useState(false)
  const market = stock.m.id,
    code = stock.code
  const query = !local && hasDetailsApi
  useEffect(() => {
    if (!query) return
    const controller = new AbortController()
    let active = true
    const timer = setTimeout(async () => {
      const timeout = setTimeout(() => controller.abort(), 12000)
      try {
        const res = await fetch(quoteApiBase + '/api/company?' + new URLSearchParams({ market, code }), {
          signal: controller.signal,
        })
        if (!res.ok) throw Error()
        const data = await res.json()
        if (active) setRemote(data?.updated ? data : null)
      } catch {
        if (active) setRemote(null)
      } finally {
        clearTimeout(timeout)
      }
    }, 180)
    return () => {
      active = false
      clearTimeout(timer)
      controller.abort()
    }
  }, [market, code, query, attempt])
  const info = local ?? remote
  const long = info && info.summary.length > 220
  return (
    <section className="company-profile" aria-live="polite">
      <header>{info && link(info.website, zh ? '官网' : 'Website')}</header>
      {info ? (
        <>
          {info.name && <strong>{info.name}</strong>}
          <p className="company-facts">
            {[info.location && (zh ? '总部 · ' : 'HQ · ') + info.location, info.industry, info.exchange]
              .filter(Boolean)
              .join('　')}
          </p>
          {info.summary && (
            <p lang={local ? locale : info.source === '东方财富' ? 'zh' : 'en'}>
              {long && !expanded
                ? info.summary.slice(0, 220).replace(/\s+\S*$/, '') + '…'
                : info.summary}
              {long && (
                <button type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
                  {expanded ? (zh ? '收起' : 'Less') : zh ? '展开' : 'More'}
                </button>
              )}
            </p>
          )}
          <small>
            {link(info.url, info.source)} ·{' '}
            {local ? (zh ? '核对' : 'Reviewed') : zh ? '获取' : 'Fetched'}{' '}
            {local
              ? info.updated
              : new Date(info.updated).toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US')}{' '}
            {info.stale && (zh ? ' · 缓存已过期' : ' · Outdated cache')}
          </small>
        </>
      ) : !hasDetailsApi ? (
        <p>{zh ? '静态版暂未收录这家公司的资料。' : 'This company is not in the static catalog.'}</p>
      ) : remote === null ? (
        <p>
          {zh ? '暂时无法获取公司资料。' : 'Profile unavailable.'}
          <button
            type="button"
            onClick={() => {
              setRemote(undefined)
              retry((n) => n + 1)
            }}
          >
            {zh ? '重试' : 'Retry'}
          </button>
        </p>
      ) : (
        <p>{zh ? '正在查询公司资料…' : 'Loading profile…'}</p>
      )}
    </section>
  )
}
