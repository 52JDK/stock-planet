const workflow = 'https://api.github.com/repos/52JDK/stock-planet/actions/workflows/deploy.yml'
const snapshot = 'https://52jdk.github.io/stock-planet/snapshot.json'
const minute = 60_000

type Metadata = {
  asOf: string
  openMarkets: string[]
  marketMeta: Record<string, { lastUpdated: string | null; tier: string }>
}
type Run = { status: string; created_at: string; conclusion: string | null }
type Env = { GITHUB_TOKEN: string }

// The exporter puts metadata before the indices and the multi-MB stock arrays.
// Also bound reads when a cache ignores Range and returns the entire snapshot.
async function readMetadata(): Promise<Metadata> {
  const response = await fetch(snapshot, {
    headers: { Range: 'bytes=0-16383', 'Accept-Encoding': 'identity' },
    cache: 'no-store',
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok || !response.body) throw new Error('Snapshot HTTP ' + response.status)
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let prefix = ''
  try {
    while (prefix.length < 16384) {
      const { value, done } = await reader.read()
      if (done) break
      prefix += decoder.decode(value.subarray(0, 16384), { stream: true })
      const end = prefix.search(/,\s*"(indices|markets)"\s*:/)
      if (end < 0) continue
      const data = JSON.parse(prefix.slice(0, end) + '}') as Metadata
      if (Array.isArray(data.openMarkets) && data.marketMeta && Date.parse(data.asOf)) return data
      break
    }
    throw new Error('Missing snapshot metadata')
  } finally {
    await reader.cancel()
  }
}

// The snapshot might predate an opening bell. Probe around major sessions even
// if it says "closed". The Python service decides actual exchange holidays.
export function dueMarket(data: Metadata, now: number): string | null {
  const date = new Date(now)
  const weekday = date.getUTCDay() % 6 !== 0
  const time = date.getUTCHours() * 60 + date.getUTCMinutes()
  const open = new Set(data.openMarkets)
  if (weekday && time >= 90 && time < 495) {
    if (time <= 220 || (time >= 300 && time <= 435)) open.add('CN')
    if (time <= 250 || time >= 300) open.add('HK')
  }
  // Include both summer and winter US hours and a final close refresh.
  if (weekday && time >= 810 && time < 1275) open.add('US')
  for (const id of open) {
    const meta = data.marketMeta[id]
    if (id === 'CN' && time >= 220 && time < 300) continue
    if (id === 'HK' && time >= 250 && time < 300) continue
    const target = meta?.tier === 'major' ? 5 : meta?.tier === 'developed' ? 15 : 30
    const updated = Date.parse(meta?.lastUpdated ?? '')
    if (!Number.isFinite(updated) || now - updated >= target * minute) return id
  }
  return now - Date.parse(data.asOf) >= (weekday ? 30 : 120) * minute ? 'idle' : null
}

export async function check(now: number, env: Env): Promise<string> {
  if (!env.GITHUB_TOKEN) throw new Error('Missing GITHUB_TOKEN')
  let reason: string | null
  try {
    reason = dueMarket(await readMetadata(), now)
  } catch {
    // Do not turn a Pages cache outage into an unbounded rebuild loop.
    reason = 'unavailable'
  }
  if (!reason) return 'fresh'
  const headers = {
    Authorization: 'Bearer ' + env.GITHUB_TOKEN,
    Accept: 'application/vnd.github+json',
    'User-Agent': 'stock-planet-scheduler',
  }
  // Never forward the authorization header on a redirect.
  const options = { headers, redirect: 'manual', cache: 'no-store' } as const
  const runs = await fetch(workflow + '/runs?branch=main&per_page=5', {
    ...options,
    signal: AbortSignal.timeout(12000),
  })
  if (!runs.ok) throw new Error('Workflow lookup HTTP ' + runs.status)
  const { workflow_runs } = (await runs.json()) as { workflow_runs: Run[] }
  if (workflow_runs.some((run) => run.status !== 'completed')) return 'busy'
  const latest = workflow_runs[0]
  if (latest) {
    // Allow time for Pages caches to converge, including after a native cron run.
    const cooldown = reason === 'unavailable' || reason === 'idle' ? 29 : 9
    if (now - Date.parse(latest.created_at) < cooldown * minute) return 'cooldown'
  }
  const dispatch = await fetch(workflow + '/dispatches', {
    ...options,
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: 'main', inputs: { force_all: false } }),
    signal: AbortSignal.timeout(12000),
  })
  if (!dispatch.ok) throw new Error('Workflow dispatch HTTP ' + dispatch.status)
  return 'dispatched:' + reason
}

export default {
  async scheduled(_event: unknown, env: Env) {
    console.log('stock-planet', await check(Date.now(), env))
  },
}
