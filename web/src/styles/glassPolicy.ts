// Fork: the pure decisions behind the liquid glass integration (styles/qyin.ts),
// kept free of the DOM so the property tests in glassPolicy.test.ts can drive
// them with random inputs.
import type { GlassTune } from './glassTune'

export type Role = 'card' | 'icon' | 'bar' | 'chip' | 'panel' | 'tabs' | 'switch' | 'slider'
export type Options = Record<string, unknown>

/** A host's box, rounded to half a CSS pixel so sub-pixel jitter is no move. */
export function boxKey(r: { left: number; top: number; width: number; height: number }): string {
  return `${Math.round(r.left * 2)},${Math.round(r.top * 2)},${Math.round(r.width)},${Math.round(r.height)}`
}

/**
 * Which hosts must resample this frame: those whose box changed since the last
 * frame. A host seen for the first time only records its box (the engine has
 * just drawn it at mount).
 */
export function movedHosts<K>(last: Map<K, string>, now: Array<[K, string]>): K[] {
  const out: K[] = []
  for (const [k, key] of now) {
    const prev = last.get(k)
    if (prev !== undefined && prev !== key) out.push(k)
    last.set(k, key)
  }
  return out
}

/**
 * The engine stops moving a surface's content and keeps an interaction-only
 * lens visible while the surface "holds focus". Upstream asks
 * `:focus-within`, which in GlassStudio only fires for a field typed into.
 * Hearth's tiles are buttons that take focus when clicked, which froze their
 * content after the first click. Focus holds only when a text field inside is
 * focused, or keyboard focus (focus-visible) sits on a descendant.
 */
export interface FocusState {
  /** The host itself is document.activeElement. */
  host: boolean
  /** A text field (input, textarea, select, contenteditable) inside the host has focus. */
  field: boolean
  /** A descendant other than a field has keyboard focus (:focus-visible). */
  keyboardInside: boolean
}
export function holdsFocus(s: FocusState): boolean {
  return s.field || s.keyboardInside
}

/** The selected item of a segmented control, by its ARIA state; -1 for none. */
export function selectedIndex(items: Array<{ checked?: string | null; pressed?: string | null; selected?: string | null; current?: string | null }>): number {
  return items.findIndex((i) => i.checked === 'true' || i.pressed === 'true' || i.selected === 'true' || (i.current != null && i.current !== 'false'))
}

/** GlassStudio's default material for each control type (its scene items). */
export const CONTROL_MATERIAL: Record<'chip' | 'tabs' | 'switch' | 'slider', number> = { chip: 0.1, tabs: 0.48, switch: 0.25, slider: 0.28 }

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/**
 * The engine options of one role. Surfaces (cards, icons, bars, panels) take
 * the look from the tuning; controls keep GlassStudio's own material, coat and
 * clarity for their type and take the rest (light, edge, feel) from it.
 */
export function optionsFor(role: Role, t: GlassTune): Options {
  const feel = { elasticity: t.elasticity, stretch: t.stretch, follow: t.follow, damping: t.damping, release: t.release }
  const light = { reflection: t.reflection, frost: t.frost, refraction: t.refraction, glint: t.glint, ambient: t.ambient }
  const look = { ...light, material: t.material, opacity: t.opacity, clarity: t.clarity }
  const motion = { ...feel, appearance: 'persistent' }
  const cm = (auto: string): string => (t.contentMotion === 'auto' ? auto : t.contentMotion)
  const control = (kind: keyof typeof CONTROL_MATERIAL): Options => ({ ...light, ...feel, material: CONTROL_MATERIAL[kind], opacity: 1, clarity: 0, shine: t.shine, thickness: t.thickness, keyboard: true })
  let o: Options
  switch (role) {
    case 'icon': o = { ...look, ...motion, interactive: true, contentMotion: cm('follow'), thickness: 1.1 * t.thickness, shine: 1.15 * t.shine }; break
    case 'card': o = { ...look, ...motion, interactive: true, contentMotion: cm('subtle'), thickness: 0.9 * t.thickness, shine: t.shine }; break
    case 'bar': o = { ...look, ...motion, interactive: false, thickness: 0.62 * t.thickness, shine: 1.17 * t.shine }; break
    case 'panel': o = {
      ...look, ...motion, interactive: false, thickness: 0.7 * t.thickness, shine: t.shine,
      material: t.material + 0.5 * t.panelFrost, frost: t.frost + 0.6 * t.panelFrost,
      opacity: t.opacity + 0.3 * t.panelFrost, clarity: t.clarity - 0.3 * t.panelFrost,
    }; break
    case 'chip': o = { ...control('chip'), appearance: 'interaction', reflection: 'soft', isolatePress: true, contentMotion: cm('follow') }; break
    case 'tabs': o = { ...control('tabs'), tabMode: 'smooth', tabMask: true, tabAccent: true, reselect: false }; break
    case 'switch': o = control('switch'); break
    case 'slider': o = control('slider'); break
  }
  return sanitize(o)
}

/** Keep every number inside the range the engine accepts (its own clamps). */
export function sanitize(o: Options): Options {
  const range: Record<string, [number, number]> = {
    material: [0, 1], clarity: [0, 1], opacity: [0, 2], frost: [0, 2], shine: [0, 2], thickness: [0, 2], refraction: [0, 2],
    elasticity: [0, 2], stretch: [0, 2], follow: [0.35, 2], release: [0.35, 2], damping: [0.65, 1.5],
  }
  const out: Options = { ...o }
  for (const [k, [lo, hi]] of Object.entries(range)) {
    const v = out[k]
    if (typeof v === 'number') out[k] = Number.isFinite(v) ? clamp(v, lo, hi) : lo
  }
  return out
}

/**
 * Which wallpaper the glass gets: the browser-side source when its pixels can
 * be read (WebGL refraction), else the same source shown as is (the glass falls
 * back to the browser's live backdrop blur), else the server's /api/wallpaper.
 */
export type WallChoice = 'source-readable' | 'source-visible' | 'server'
export function chooseWall(hasSource: boolean, readable: boolean, visible: boolean): WallChoice {
  if (hasSource && readable) return 'source-readable'
  if (hasSource && visible) return 'source-visible'
  return 'server'
}

/**
 * React rewrites an element's whole className on re-render, which drops the
 * engine's qg-* classes. Given the class attribute before and after one
 * mutation, the qg-* classes to put back: only when the rewrite dropped
 * qg-host (the engine never removes it from a live host). A single state
 * class the engine itself toggles (qg-paused, qg-rendered, ...) is left alone;
 * restoring those froze hosts that were mounted off screen (bug, 2026-12-22).
 */
export function restoreClasses(before: string | null, after: string | null): string[] {
  const was = (before ?? '').split(/\s+/).filter(Boolean)
  const now = new Set((after ?? '').split(/\s+/).filter(Boolean))
  if (!was.includes('qg-host') || now.has('qg-host')) return []
  return was.filter((c) => c.startsWith('qg-') && !now.has(c))
}

/** A class list without the engine's qg-* classes (a cloned host must not look mounted). */
export function withoutGlassClasses(className: string): string {
  return className.split(/\s+/).filter((c) => c && !c.startsWith('qg-')).join(' ')
}
