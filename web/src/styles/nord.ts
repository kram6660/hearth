// Fork: liquid glass from nordify/css-liquid-glass (MIT, vendor/), mounted the
// way the kram front end does it (read-only reference): Apple-measured
// refraction profile, Fresnel edge reflection, two lit corners, baked
// nine-slice maps (no per-size recompute). Chromium refracts; other engines
// keep the frosted CSS of glass.css.

interface Glass { destroy(): void }
interface NordGlassAPI {
  supportsRefraction?: boolean
  createLiquidGlass(host: HTMLElement, o: Record<string, unknown>): Glass
}
declare global { interface Window { NordGlass?: NordGlassAPI } }

const RULES: Array<[string, Record<string, unknown>]> = [
  ['.board .t.icon', { rim: 1.25, blur: 1.5, reflect: true }],    // clear glass, like iOS 26 icons
  ['.board .t.wgt', { rim: 0.9, blur: 12, reflect: false }],      // reading glass; no reflection for speed
  ['.board .t.fb', { rim: 1.1, blur: 4, reflect: true }],
  ['.top .tb', { rim: 1.3, blur: 2, reflect: true }],             // the capsule
]

export async function installNord(): Promise<void> {
  // Loaded on its own: if the library fails in some browser, the page still draws (frosted).
  try { await import('../vendor/nordify-liquid-glass.js') } catch (e) { console.warn('liquid glass unavailable', e) }
  const G = window.NordGlass
  const refract = !!(G && G.supportsRefraction && typeof G.createLiquidGlass === 'function')
  document.documentElement.classList.toggle('lg-refract', refract)
  if (!refract || !G) return
  const all: Array<[HTMLElement, Glass]> = []
  const mounted = new WeakSet<Element>()
  const done = new WeakSet<Element>()
  const radiusOf = (el: Element): number => parseFloat(getComputedStyle(el).borderTopLeftRadius) || 24
  const mount = (el: HTMLElement, opt: Record<string, unknown>): void => {
    done.add(el)
    el.toggleAttribute('data-lg-dark', true)
    try {
      all.push([el, G.createLiquidGlass(el, { radius: radiusOf(el), promote: false, ...opt })])
      mounted.add(el)
    } catch {
      done.delete(el)
    }
  }
  let pending = 0
  const sweep = (): void => {
    pending = 0
    for (let i = all.length - 1; i >= 0; i--) {
      const [el, g] = all[i]
      if (!el.isConnected || !el.querySelector(':scope > .lg-layer')) {
        try { g.destroy() } catch { /* gone */ }
        all.splice(i, 1)
        done.delete(el)
      }
    }
    for (const [sel, opt] of RULES) {
      document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        if (done.has(el) || !el.offsetWidth) return
        mount(el, opt)
      })
    }
  }
  const schedule = (): void => { if (!pending) pending = requestAnimationFrame(sweep) }
  // React rewrites className (e.g. toggling .sel) and drops lg-host: put it back
  // in the same microtask, before the frame paints.
  new MutationObserver((ms) => {
    for (const m of ms) {
      const el = m.target as HTMLElement
      if (mounted.has(el) && !el.classList.contains('lg-host')) {
        el.classList.add('lg-host')
        el.toggleAttribute('data-lg-dark', true)
      }
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'data-lg-dark'] })
  new MutationObserver((ms) => {
    for (const m of ms) {
      for (const n of [...m.addedNodes, ...m.removedNodes]) {
        if (n.nodeType === 1) {
          const c = (n as Element).classList
          if (!c.contains('lg-layer') && !c.contains('lg-cover') && !c.contains('lg-tick') && !c.contains('lg-defs')) { schedule(); return }
        }
      }
    }
  }).observe(document.body, { childList: true, subtree: true })
  addEventListener('resize', schedule, { passive: true })
  sweep()
}
