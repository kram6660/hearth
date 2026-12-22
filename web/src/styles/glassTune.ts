// Fork: the liquid glass tuning that 设置 › 液态玻璃 edits, kept per device in
// localStorage. The fields and presets are GlassStudio's (青音玻璃工作台);
// styles/qyin.ts turns them into engine options and re-applies on change.

export type Reflection = 'crystal' | 'soft' | 'subtle'
export type ContentMotion = 'auto' | 'follow' | 'subtle' | 'fixed'
export type Quality = 'auto' | 'high' | 'standard'

export interface GlassTune {
  material: number // 0..1 clear crystal .. soft frost
  opacity: number // 0..2 how dense the glass coat is
  clarity: number // 0..1 keep the picture's own colour in the middle
  frost: number // 0..2 background blur
  reflection: Reflection
  shine: number // 0..2 rim light
  thickness: number // 0..2
  refraction: number // 0..2
  elasticity: number // 0..2
  stretch: number // 0..2
  follow: number // .35..2
  damping: number // .65..1.5
  release: number // .35..2
  glint: boolean
  ambient: boolean
  contentMotion: ContentMotion
  quality: Quality
  panelFrost: number // 0..1 how much more frost menus and dialogs get
}

export const LOOKS: Array<[string, Partial<GlassTune>]> = [
  ['轻磨砂', { material: 0.62, opacity: 0.95, clarity: 0.4, reflection: 'soft', frost: 1 }],
  ['纯净水晶', { material: 0, opacity: 0.38, clarity: 0.94, reflection: 'subtle', frost: 0 }],
  ['晶莹透亮', { material: 0.12, opacity: 0.52, clarity: 0.82, reflection: 'crystal', frost: 0.38 }],
  ['海盐薄冰', { material: 0.26, opacity: 0.61, clarity: 0.74, reflection: 'soft', frost: 0.6 }],
  ['棱镜高光', { material: 0.04, opacity: 0.67, clarity: 0.76, reflection: 'crystal', frost: 0.16 }],
  ['墨夜微光', { material: 0.66, opacity: 1.08, clarity: 0.54, reflection: 'subtle', frost: 0.93 }],
  ['柔雾磨砂', { material: 1, opacity: 1.18, clarity: 0.18, reflection: 'soft', frost: 1.36 }],
  ['纸上柔光', { material: 0.94, opacity: 1.42, clarity: 0.14, reflection: 'subtle', frost: 1.5 }],
]

export const FEELS: Array<[string, Partial<GlassTune>]> = [
  ['轻盈', { elasticity: 1.12, stretch: 0.92, follow: 1.14, damping: 0.93, release: 0.84 }],
  ['标准', { elasticity: 1, stretch: 1, follow: 1, damping: 1, release: 1 }],
  ['沉稳', { elasticity: 0.68, stretch: 0.76, follow: 0.91, damping: 1.14, release: 1.18 }],
]

export const DEFAULT_TUNE: GlassTune = {
  material: 0.62, opacity: 0.95, clarity: 0.4, frost: 1, reflection: 'soft',
  shine: 1, thickness: 1, refraction: 1,
  elasticity: 1.12, stretch: 0.92, follow: 1.14, damping: 0.93, release: 0.84,
  glint: true, ambient: true, contentMotion: 'auto', quality: 'high', panelFrost: 0.2,
}

const KEY = 'hearth.glass.tune.v1'
let current: GlassTune = load()
const subs = new Set<(t: GlassTune) => void>()

function load(): GlassTune {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...DEFAULT_TUNE, ...(JSON.parse(raw) as Partial<GlassTune>) }
  } catch { /* private mode or bad JSON */ }
  return { ...DEFAULT_TUNE }
}

export function getTune(): GlassTune { return current }

export function setTune(change: Partial<GlassTune>): void {
  current = { ...current, ...change }
  try { localStorage.setItem(KEY, JSON.stringify(current)) } catch { /* ignore */ }
  for (const fn of subs) fn(current)
}

export function resetTune(): void {
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
  current = { ...DEFAULT_TUNE }
  for (const fn of subs) fn(current)
}

export function onTune(fn: (t: GlassTune) => void): () => void {
  subs.add(fn)
  return () => { subs.delete(fn) }
}

/** The look preset the values match, if any. */
export function matchName(t: GlassTune, list: Array<[string, Partial<GlassTune>]>): string | null {
  for (const [name, v] of list) {
    if (Object.entries(v).every(([k, x]) => (t as unknown as Record<string, unknown>)[k] === x)) return name
  }
  return null
}
