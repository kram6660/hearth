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

// A light frost between GlassStudio's 纯净水晶 and 柔雾磨砂: the wallpaper
// stays readable through the glass but is softened (about 8px of blur), with
// the studio's motion: press squash and stretch, content that follows the
// glass, pointer glint, and the 轻盈 feel. Floating panels frost a bit more.
const CRYSTAL = { material: 0.62, opacity: 0.95, clarity: 0.4, reflection: 'soft', frost: 1 }
const FROSTED = { material: 0.8, opacity: 1.05, clarity: 0.3, reflection: 'soft', frost: 1.1 }
const LIGHT_FEEL = { elasticity: 1.12, stretch: 0.92, follow: 1.14, damping: 0.93, release: 0.84 }
const MOTION = { ...LIGHT_FEEL, glint: true, ambient: true, appearance: 'persistent' }
const ICON = { ...CRYSTAL, ...MOTION, interactive: true, contentMotion: 'follow', thickness: 1.1, shine: 1.15 }
const CARD = { ...CRYSTAL, ...MOTION, interactive: true, contentMotion: 'subtle', thickness: 0.9 }
const BAR = { ...CRYSTAL, ...MOTION, interactive: false, thickness: 0.62, shine: 1.17 }
const PANEL = { ...FROSTED, ...MOTION, interactive: false, thickness: 0.7 }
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

// Load an image the glass may sample: it must be same-origin or CORS-clean,
// otherwise WebGL refuses to read it.
function loadReadable(src: string, cors: boolean): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const img = new Image()
    if (cors) { img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer' }
    const t = setTimeout(() => done(null), 8000)
    img.onload = () => {
      clearTimeout(t)
      try {
        const c = document.createElement('canvas'); c.width = c.height = 1
        const x = c.getContext('2d'); x?.drawImage(img, 0, 0, 1, 1); x?.getImageData(0, 0, 1, 1)
        done(img)
      } catch { done(null) }
    }
    img.onerror = () => { clearTimeout(t); done(null) }
    img.src = src
  })
}

function loadVisible(src: string): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const img = new Image()
    const t = setTimeout(() => done(null), 8000)
    img.onload = () => { clearTimeout(t); done(img.naturalWidth ? img : null) }
    img.onerror = () => { clearTimeout(t); done(null) }
    img.src = src
  })
}

// The wallpaper: the server's browser-side source first (the same random API
// the Homepage dashboard uses, see /api/wallpaper/source), else /api/wallpaper.
async function ensureWall(): Promise<HTMLImageElement> {
  if (wall?.isConnected) return wall
  let img: HTMLImageElement | null = null
  try {
    const r = await fetch('/api/wallpaper/source', { cache: 'no-store' })
    const url = r.ok ? ((await r.json()) as { url?: string }).url : ''
    if (url) {
      const fresh = url + (url.includes('?') ? '&' : '?') + '_=' + Date.now()
      img = await loadReadable(fresh, true)
      // No CORS (the Homepage-style random APIs): still show it, as Homepage
      // does. The engine cannot read its pixels, so the glass falls back to
      // the browser's own live backdrop blur instead of WebGL refraction.
      if (!img) img = await loadVisible(fresh)
      if (!img) console.warn('wallpaper source failed; using /api/wallpaper')
    }
  } catch { /* no source */ }
  if (!img) img = await loadReadable('/api/wallpaper', false) ?? new Image()
  wall = img
  wall.className = 'qg-wall'
  wall.alt = ''
  wall.setAttribute('aria-hidden', 'true')
  const veil = document.createElement('div')
  veil.className = 'qg-veil'
  document.body.prepend(wall, veil)
  return wall
}

export async function installQyin(): Promise<void> {
  try { await import('../vendor/qyin-liquid-glass.js') } catch (e) { console.warn('liquid glass unavailable', e); return }
  const Q = window.QyinGlass
  if (!Q) return
  const bg = await ensureWall()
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

  // The engine redraws on scroll, resize and size changes, but not when a host
  // only moves (a tile dragged or re-flowed via transform, a menu sliding in,
  // the board's bounce). Without this the lens keeps showing the wallpaper
  // from where the host used to be. Track every host's box each frame and
  // resample the ones that moved; idle frames cost one rect read per host.
  const boxes = new WeakMap<Element, string>()
  const track = (): void => {
    if (!document.hidden) {
      for (const [el, h] of mounted) {
        const r = el.getBoundingClientRect()
        const k = `${Math.round(r.left * 2)},${Math.round(r.top * 2)},${Math.round(r.width)},${Math.round(r.height)}`
        if (boxes.get(el) !== k) {
          const first = !boxes.has(el)
          boxes.set(el, k)
          if (!first) (h as Handle & { refresh?: () => void }).refresh?.()
        }
      }
    }
    requestAnimationFrame(track)
  }
  requestAnimationFrame(track)
}
