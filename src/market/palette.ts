export const upRed = '#ff385c'
export const downGreen = '#00e8aa'
export const unchanged = '#9dabb9'

export function quoteColor(change: number, cnColors: boolean) {
  if (change === 0) return unchanged
  return change > 0 === cnColors ? upRed : downGreen
}
