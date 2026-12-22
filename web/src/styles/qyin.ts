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

// Material presets, after the studio's own scene values.
const READ = { material: 1, opacity: 1, clarity: 0.72, thickness: 0.9, shine: 1, reflection: 'soft', interactive: false, readZone: [0.02, 0.02, 0.98, 0.98] }
const CLEAR = { material: 0.12, opacity: 0.9, thickness: 1, shine: 1.1, reflection: 'soft', interactive: true }
const FLOAT = { material: 0.46, opacity: 0.52, clarity: 0.8, thickness: 0.62, shine: 1.17, reflection: 'soft', interactive: false }
const PANEL = { material: 0.9, opacity: 0.94, clarity: 0.85, thickness: 0.7, shine: 1, reflection: 'soft', interactive: false }
const CHIP = { appearance: 'interaction', material: 0.08, reflection: 'soft', isolatePress: true }

const RULES: Array<[string, 'surface' | 'button', Record<string, unknown>]> = [
  ['.board .t.wgt', 'surface', READ],
  ['.board .t.icon, .board .t.fb', 'surface', CLEAR],
  ['.top .tb', 'surface', FLOAT],
  ['.top .tb > button, .top .tb > a', 'button', CHIP],
  ['.menu, .bell, .st, .st-dlg, .ed-dlg, .pk-modal, .drawer, .bn, .snv, .srch, .pv-hint, .pvx-bar, .pvx-more-menu', 'surface', PANEL],
  ['.toast', 'surface', FLOAT],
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
