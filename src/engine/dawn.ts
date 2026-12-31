import { smooth } from './geo'

export function introDuration(calm: boolean) {
  return calm ? 0 : 4800
}

export function dawnFrame(t: number) {
  const pull = smooth(0.04, 0.64, t)
  return {
    close: 1 - pull,
    lift: pull * (1 - smooth(0.78, 1, t)),
    bearing: smooth(0.19, 0.73, t),
    rise: smooth(0.09, 0.39, t),
    flare: smooth(0.08, 0.22, t) * (1 - smooth(0.38, 0.61, t)),
    land: smooth(0.28, 0.62, t),
    stocks: smooth(0.41, 0.76, t),
    title: smooth(0.56, 0.7, t) * (1 - smooth(0.84, 0.97, t)),
  }
}
export type Dawn = ReturnType<typeof dawnFrame>
