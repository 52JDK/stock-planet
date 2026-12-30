import { createStore } from 'zustand/vanilla'
import type { Market, Spotlight, Stock } from './market/types'
import { loadLocale, type Locale } from './i18n'

export const presets = ['horizon', 'us', 'eu', 'world'] as const
export type Preset = (typeof presets)[number]
export const watchKey = 'stardome-global.v1'
export const motionKey = 'stardome.reduce-motion.v1'
export function loadWatch() {
  try {
    const keys: unknown = JSON.parse(localStorage.getItem(watchKey) ?? 'null')
    if (Array.isArray(keys) && keys.every((key) => typeof key === 'string')) return new Set<string>(keys)
  } catch {
    /* Storage can be disabled. */
  }
  return null
}
export function savedMotion() {
  try {
    return localStorage.getItem(motionKey)
  } catch {
    return null
  }
}
export const labelModes = ['auto', 'code', 'name', 'dots'] as const
export type LabelMode = (typeof labelModes)[number]
export interface HUDState {
  labelMode: LabelMode
  spotlight: Spotlight
  market: Market | null
  selected: Stock | null
  preset: Preset | ''
  overhead: boolean
  beams: boolean
  geoLayout: boolean
  rotation: boolean
  cross: boolean
  daylight: boolean
  cnColors: boolean
  calm: boolean
  cruising: boolean
  spaceView: boolean
  locale: Locale
  revision: number
  message: string
}
export function createHUDStore(calm: boolean, locale: Locale = loadLocale()) {
  return createStore<HUDState>(() => ({
    labelMode: 'auto',
    spotlight: 'all',
    market: null,
    selected: null,
    preset: 'world',
    overhead: true,
    beams: true,
    geoLayout: true,
    rotation: true,
    cross: false,
    daylight: false,
    cnColors: true,
    calm,
    cruising: !calm,
    spaceView: false,
    locale,
    revision: 0,
    message: '',
  }))
}
export type HUDStore = ReturnType<typeof createHUDStore>
