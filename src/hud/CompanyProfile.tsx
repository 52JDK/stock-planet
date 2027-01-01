import { useEffect, useState } from 'react'
import { localProfile, type Profile } from '../market/companyCatalog'
import { quoteApiBase, hasDetailsApi } from '../market/live'
import type { Stock } from '../market/types'
import type { Locale } from '../i18n'

const exchanges: Record<string, string> = {
  SSE: '上海证券交易所',
  SZSE: '深圳证券交易所',
  HKEX: '香港交易所',
  NASDAQ: '纳斯达克',
  NYSE: '纽约证券交易所',
}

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
      {info ? (
        <>
          <header>
            <strong>{info.name || stock.name}</strong>
            {link(info.website, zh ? '官网' : 'Website')}
          </header>
          {info.summary && (
            <p lang={local ? locale : info.source === '东方财富' ? 'zh' : 'en'}>
              {long && !expanded
                ? info.summary.slice(0, 220).replace(/\s+[a-zA-Z]+$/, '') + '…'
                : info.summary}
              {long && (
                <button type="button" aria-expanded={expanded} onClick={() => expand(!expanded)}>
                  {expanded ? (zh ? '收起' : 'Less') : zh ? '展开' : 'More'}
                </button>
              )}
            </p>
          )}
          <dl className="company-facts">
            {(info.location || stock.hq) && (
              <div>
                <dt>{zh ? '总部' : 'HQ'}</dt>
                <dd>{info.location || stock.hq}</dd>
              </div>
            )}
            {info.exchange && (
              <div>
                <dt>{zh ? '交易所' : 'Exchange'}</dt>
                <dd>{zh ? (exchanges[info.exchange.toUpperCase()] ?? info.exchange) : info.exchange}</dd>
              </div>
            )}
            {info.industry && info.industry !== stock.sector && (
              <div>
                <dt>{zh ? '细分行业' : 'Industry'}</dt>
                <dd>{info.industry}</dd>
              </div>
            )}
          </dl>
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
