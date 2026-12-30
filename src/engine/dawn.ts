import { smooth } from './geo'

export function introDuration(calm: boolean) {
  if (calm) return 0
  if (new URLSearchParams(location.search).get('intro') === 'full') return 4800
  try {
    const last = localStorage.getItem('stock-planet:dawn')
    return !last ? 4800 : last === new Date().toDateString() ? 900 : 2600
  } catch {
    return 4800
  }
}

export function dawnFrame(t: number, quick = false) {
  const pull = quick ? 1 : smooth(0.04, 0.64, t)
  return {
    close: 1 - pull,
    lift: quick ? 0 : pull * (1 - smooth(0.78, 1, t)),
    bearing: quick ? 1 : smooth(0.19, 0.73, t),
    rise: quick ? 1 : smooth(0.09, 0.39, t),
    flare: quick ? 0 : smooth(0.08, 0.22, t) * (1 - smooth(0.38, 0.61, t)),
    land: quick ? smooth(0, 0.62, t) : smooth(0.28, 0.62, t),
    stocks: quick ? smooth(0, 0.95, t) : smooth(0.41, 0.76, t),
    title: quick ? 0 : smooth(0.56, 0.7, t) * (1 - smooth(0.84, 0.97, t)),
  }
}
export type Dawn = ReturnType<typeof dawnFrame>
