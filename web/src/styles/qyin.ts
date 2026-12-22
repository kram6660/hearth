// Fork: liquid glass from Qyin Liquid Glass 3.0 (MIT, vendor/), the engine of
// 青音玻璃工作台 (GlassStudio). It renders each surface in WebGL from a known
// backdrop (the wallpaper <img>), so it needs no backdrop-filter, no secure
// context, and ignores OS "reduce transparency" switches.
interface Handle { destroy(): void; update(o: Record<string, unknown>): void }
interface Qyin {
  configure(o: Record<string, unknown>): void
  surface(el: Element, o?: Record<string, unknown>): Handle
  button(el: Element, o?: Record<string, unknown>): Handle
  get(el: Element): Handle | undefined
  refresh(): void
}
declare global { interface Window { QyinGlass?: Qyin } }

// 纯净水晶 (GlassStudio's "Pure Crystal" look) everywhere, with the studio's
// motion: press squash and stretch, content that follows the glass, pointer
// glint, and the 轻盈 feel.
const CRYSTAL = { material: 0, opacity: 0.38, clarity: 0.94, reflection: 'subtle', frost: 0 }
const LIGHT_FEEL = { elasticity: 1.12, stretch: 0.92, follow: 1.14, damping: 0.93, release: 0.84 }
const MOTION = { ...LIGHT_FEEL, glint: true, ambient: true, appearance: 'persistent' }
const ICON = { ...CRYSTAL, ...MOTION, interactive: true, contentMotion: 'follow', thickness: 1.1, shine: 1.15 }
const CARD = { ...CRYSTAL, ...MOTION, interactive: true, contentMotion: 'subtle', thickness: 0.9 }
const BAR = { ...CRYSTAL, ...MOTION, interactive: false, thickness: 0.62, shine: 1.17 }
const PANEL = { ...CRYSTAL, ...MOTION, interactive: false, thickness: 0.7 }
const CHIP = { ...CRYSTAL, ...LIGHT_FEEL, appearance: 'interaction', material: 0.08, reflection: 'soft', isolatePress: true, contentMotion: 'follow' }

const RULES: Array<[string, 'surface' | 'button', Record<string, unknown>]> = [
  ['.board .t.wgt', 'surface', CARD],
  ['.board .t.icon, .board .t.fb', 'surface', ICON],
  ['.top .tb', 'surface', BAR],
  ['.top .tb > button, .top .tb > a', 'button', CHIP],
  ['.menu, .bell, .st, .st-dlg, .ed-dlg, .pk-modal, .drawer, .bn, .snv, .srch, .pv-hint, .pvx-bar, .pvx-more-menu', 'surface', PANEL],
  ['.st-nav, .sizes > button', 'button', CHIP],
  ['.toast', 'surface', BAR],
]

let wall: HTMLImageElement | null = null

function ensureWall(): HTMLImageElement {
  if (wall?.isConnected) return wall
  wall = document.createElement('img')
  wall.className = 'qg-wall'
  wall.alt = ''
  wall.setAttribute('aria-hidden', 'true')
  wall.decoding = 'async'
  wall.src = '/api/wallpaper'
  const veil = document.createElement('div')
  veil.className = 'qg-veil'
  document.body.prepend(wall, veil)
  return wall
}

export async function installQyin(): Promise<void> {
  try { await import('../vendor/qyin-liquid-glass.js') } catch (e) { console.warn('liquid glass unavailable', e); return }
  const Q = window.QyinGlass
  if (!Q) return
  const bg = ensureWall()
  await bg.decode().catch(() => undefined)
  Q.configure({ backdrop: bg, theme: 'dark', quality: 'auto' })
  document.documentElement.classList.add('qg-on')

  const mounted = new Map<Element, Handle>()
  // React rewrites className (e.g. toggling .sel) and drops the engine's qg-*
  // classes; put them back in the same microtask, before the frame paints.
  const keep = new WeakMap<Element, string[]>()
  new MutationObserver((ms) => {
    for (const m of ms) {
      const want = keep.get(m.target as Element)
      if (want && mounted.has(m.target as Element)) {
        const cl = (m.target as Element).classList
        for (const c of want) if (!cl.contains(c)) cl.add(c)
      }
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] })
  let pending = 0
  const sweep = (): void => {
    pending = 0
    for (const [el, h] of mounted) {
      if (!el.isConnected) { try { h.destroy() } catch { /* gone */ } mounted.delete(el) }
    }
    for (const [sel, kind, opt] of RULES) {
      document.querySelectorAll(sel).forEach((el) => {
        if (mounted.has(el) || !(el as HTMLElement).offsetWidth) return
        if (el.parentElement?.closest('.qg-surface') && kind === 'surface') return
        try {
          mounted.set(el, Q[kind](el, opt))
          keep.set(el, [...el.classList].filter((c) => c.startsWith('qg-')))
        } catch (e) { console.warn(e) }
      })
    }
  }
  const schedule = (): void => { if (!pending) pending = requestAnimationFrame(sweep) }
  new MutationObserver((ms) => {
    for (const m of ms) {
      for (const n of [...m.addedNodes, ...m.removedNodes]) {
        if (n.nodeType === 1 && !(n as Element).className?.toString().includes('qg-')) { schedule(); return }
      }
    }
  }).observe(document.body, { childList: true, subtree: true })
  addEventListener('resize', schedule, { passive: true })
  sweep()
}
