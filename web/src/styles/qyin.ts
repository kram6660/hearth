import { boxKey, chooseWall, holdsFocus, movedHosts, optionsFor, restoreClasses, selectedIndex, type Role } from './glassPolicy'
import { getTune, onTune, syncTuneFromServer } from './glassTune'

// Fork: liquid glass from Qyin Liquid Glass 3.0 (MIT, vendor/), the engine of
// 青音玻璃工作台 (GlassStudio). It renders each surface in WebGL from a known
// backdrop (the wallpaper <img>), so it needs no backdrop-filter, no secure
// context, and ignores OS "reduce transparency" switches. Every component
// type GlassStudio demonstrates is used where Hearth has its counterpart:
// surfaces (tiles, bars, panels), buttons (top bar, settings nav), tabs
// (segmented controls), switches and sliders (React-owned, via mountGlass).
interface Handle { destroy(): void; update(o: Record<string, unknown>): void; refresh?(): void; sync?(): void }
type Kind = 'surface' | 'button' | 'tabs' | 'switch' | 'slider'
interface Qyin {
  configure(o: Record<string, unknown>): void
  surface(el: Element, o?: Record<string, unknown>): Handle
  button(el: Element, o?: Record<string, unknown>): Handle
  tabs(el: Element, o?: Record<string, unknown>): Handle
  switch(el: Element, o?: Record<string, unknown>): Handle
  slider(el: Element, o?: Record<string, unknown>): Handle
  get(el: Element): Handle | undefined
  refresh(): void
  holdsFocus?: (el: Element) => boolean
}
declare global { interface Window { QyinGlass?: Qyin } }

const TAB_ITEMS = ':scope > button'
const RULES: Array<[string, Kind, Role]> = [
  ['.board .t.wgt', 'surface', 'card'],
  ['.board .t.icon, .board .t.fb', 'surface', 'icon'],
  ['.top .tb', 'surface', 'bar'],
  ['.top .tb > button, .top .tb > a', 'button', 'chip'],
  ['.menu, .bell, .et-pop, .st, .st-dlg, .ed-dlg, .pk-modal, .drawer, .bn, .snv, .srch, .pv-hint, .pvx-bar, .pvx-more-menu', 'surface', 'panel'],
  ['.st-nav, .sizes > button, .et-btn', 'button', 'chip'],
  ['.pn-seg, .pk-seg, .snv-tabs, .gl-seg, .host-tabs', 'tabs', 'tabs'],
  ['.toast', 'surface', 'bar'],
  ['.pv', 'surface', 'panel'],
  ['.drag-ghost > .t.wgt', 'surface', 'card'],
  ['.drag-ghost > .t:not(.wgt)', 'surface', 'icon'],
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

// The wallpaper: the server's browser-side source (the same random API the
// Homepage dashboard uses, see /api/wallpaper/source), else /api/wallpaper.
// A source without CORS is still shown, as Homepage does; the engine cannot
// read its pixels, so the glass falls back to the browser's live backdrop blur.
const CORS_KEY = 'hearth-wall-cors'
/** How long the page stays dark waiting for the wallpaper before it shows anyway. */
const REVEAL_WAIT_MS = 5000

async function ensureWall(): Promise<HTMLImageElement> {
  if (wall?.isConnected) return wall
  let img: HTMLImageElement | null = null
  let url = ''
  try {
    const r = await fetch('/api/wallpaper/source', { cache: 'no-store' })
    url = r.ok ? (((await r.json()) as { url?: string }).url ?? '') : ''
  } catch { /* no source */ }
  if (url) {
    const fresh = url + (url.includes('?') ? '&' : '?') + '_=' + Date.now()
    // A source that refused CORS once is not asked for it again: that try
    // costs a whole download before the image can be shown.
    let cors = true
    try { cors = localStorage.getItem(CORS_KEY) !== '0' } catch { /* private mode */ }
    const readable = cors ? await loadReadable(fresh, true) : null
    if (cors && !readable) try { localStorage.setItem(CORS_KEY, '0') } catch { /* private mode */ }
    const visible = readable ? null : await loadVisible(fresh)
    const choice = chooseWall(true, !!readable, !!visible)
    img = choice === 'source-readable' ? readable : choice === 'source-visible' ? visible : null
    if (!img) console.warn('wallpaper source failed; using /api/wallpaper')
  }
  if (!img) img = (await loadReadable('/api/wallpaper', false)) ?? new Image()
  wall = img
  wall.className = 'qg-wall'
  wall.alt = ''
  wall.setAttribute('aria-hidden', 'true')
  const veil = document.createElement('div')
  veil.className = 'qg-veil'
  document.body.prepend(wall, veil)
  return wall
}

const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]), textarea, select, [contenteditable]:not([contenteditable=false])'

/** The DOM reading of glassPolicy.holdsFocus. */
function domHoldsFocus(el: Element): boolean {
  const a = document.activeElement
  const inside = !!a && a !== el && el.contains(a)
  return holdsFocus({ host: a === el, field: inside && !!a?.matches(FIELD), keyboardInside: inside && !!a?.matches(':focus-visible') })
}

// Everything mounted, by host element, with its role (for tuning updates).
const mounted = new Map<Element, Handle>()
const roles = new Map<Element, Role>()
let engine: Qyin | null = null
let readyResolve: (q: Qyin | null) => void = () => {}
const ready = new Promise<Qyin | null>((r) => { readyResolve = r })

function extra(role: Role, el: Element): Record<string, unknown> {
  if (role !== 'tabs') return {}
  return {
    items: TAB_ITEMS,
    getSelected: () => selectedIndex([...el.querySelectorAll(TAB_ITEMS)].map((b) => ({
      checked: b.getAttribute('aria-checked'), pressed: b.getAttribute('aria-pressed'),
      selected: b.getAttribute('aria-selected'), current: b.getAttribute('aria-current'),
    }))),
  }
}

/**
 * Glass for an element React owns and keeps (a switch's or slider's input).
 * Returns the cleanup for the effect that called it. The engine wraps the
 * input in its own host span, so give it a wrapper element of its own.
 */
export function mountGlass(el: Element, kind: Kind, role: Role): () => void {
  let dead = false
  let h: Handle | null = null
  void ready.then((Q) => {
    if (dead || !Q || !el.isConnected) return
    try {
      h = Q[kind](el, { ...optionsFor(role, getTune()), ...extra(role, el) })
      mounted.set(el, h); roles.set(el, role)
    } catch (e) { console.warn(e) }
  })
  return () => {
    dead = true
    mounted.delete(el); roles.delete(el)
    if (h) { try { h.destroy() } catch { /* gone */ } }
  }
}

/** Tell the engine a React-controlled value changed (switch/slider). */
export function syncGlass(el: Element): void { mounted.get(el)?.sync?.() }

function reveal(on: boolean): void {
  const root = document.documentElement.classList
  if (on) { root.add('qg-on'); root.remove('qg-off') } else if (!root.contains('qg-on')) root.add('qg-off')
  root.add('qg-shown')
}

/**
 * Fork: the look the user built was made while the wallpaper came from a
 * site without CORS, so the engine could not read it and every surface fell
 * back to the browser's own blur. Now the wallpaper is served by the host
 * itself (readable), the engine would switch to its WebGL rendering and the
 * page would look different. Unless the tuning asks for WebGL, the wallpaper
 * is marked unreadable to the engine, exactly as before.
 */
function keepBrowserBlur(Q: NonNullable<typeof window.QyinGlass>, bg: HTMLImageElement): void {
  const tries = { n: 0 }
  const apply = (): void => {
    const denied = (Q as unknown as { optics?: { denied?: WeakSet<object> } }).optics?.denied
    if (!denied) { if (tries.n++ < 120) requestAnimationFrame(apply); return }
    const del = denied.delete.bind(denied)
    denied.delete = (x: object) => (x === bg ? false : del(x))
    denied.add(bg)
  }
  apply()
}

export async function installQyin(): Promise<void> {
  const late = setTimeout(() => reveal(false), REVEAL_WAIT_MS)
  void syncTuneFromServer()
  try { await import('../vendor/qyin-liquid-glass.js') } catch (e) { console.warn('liquid glass unavailable', e); clearTimeout(late); reveal(false); readyResolve(null); return }
  const Q = window.QyinGlass
  if (!Q) { clearTimeout(late); reveal(false); readyResolve(null); return }
  engine = Q
  Q.holdsFocus = domHoldsFocus
  const bg = await ensureWall()
  await bg.decode().catch(() => undefined)
  Q.configure({ backdrop: bg, theme: 'dark', quality: getTune().quality })
  if (getTune().renderer !== 'webgl') keepBrowserBlur(Q, bg)
  clearTimeout(late)
  reveal(true)
  readyResolve(Q)

  // React rewrites className (e.g. toggling .sel) and drops the engine's qg-*
  // classes; put them back in the same microtask, before the frame paints
  // (glassPolicy.restoreClasses). A segmented control's selection is ARIA
  // state; move its pill when it changes.
  new MutationObserver((ms) => {
    for (const m of ms) {
      const t = m.target as Element
      if (m.attributeName === 'class') {
        if (mounted.has(t)) for (const c of restoreClasses(m.oldValue, t.getAttribute('class'))) t.classList.add(c)
      } else {
        const host = t.parentElement
        if (host && roles.get(host) === 'tabs') mounted.get(host)?.refresh?.()
      }
    }
  }).observe(document.body, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'aria-checked', 'aria-pressed', 'aria-selected'] })
  let pending = 0
  const sweep = (): void => {
    pending = 0
    for (const [el, h] of mounted) {
      if (!el.isConnected) { mounted.delete(el); roles.delete(el); try { h.destroy() } catch { /* gone */ } }
    }
    const t = getTune()
    const cssTiles = t.renderer !== 'webgl'
    document.documentElement.classList.toggle('qg-css-tiles', cssTiles)
    for (const [sel, kind, role] of RULES) {
      // Fork: in the browser-blur look tiles are drawn by CSS alone (glass.css, .qg-css-tiles).
      if (cssTiles && (role === 'card' || role === 'icon')) continue
      document.querySelectorAll(sel).forEach((el) => {
        if (mounted.has(el) || !(el as HTMLElement).offsetWidth) return
        if (el.parentElement?.closest('.qg-surface') && kind === 'surface') return
        try {
          mounted.set(el, Q[kind](el, { ...optionsFor(role, t), ...extra(role, el) }))
          roles.set(el, role)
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
  // the board's bounce). Track every host's box each frame and resample the
  // ones that moved (glassPolicy.movedHosts).
  const boxes = new Map<Element, string>()
  const track = (): void => {
    if (!document.hidden) {
      const now: Array<[Element, string]> = []
      for (const el of mounted.keys()) if (el.isConnected) now.push([el, boxKey(el.getBoundingClientRect())])
      for (const el of movedHosts(boxes, now)) mounted.get(el)?.refresh?.()
      for (const el of boxes.keys()) if (!mounted.has(el)) boxes.delete(el)
    }
    requestAnimationFrame(track)
  }
  requestAnimationFrame(track)

  // 设置 › 液态玻璃: apply every change to every surface at once.
  onTune((tune) => {
    Q.configure({ backdrop: bg, theme: 'dark', quality: tune.quality })
    for (const [el, h] of mounted) {
      const role = roles.get(el)
      if (role) try { h.update(optionsFor(role, tune)) } catch { /* gone */ }
    }
  })
}

export function glassEngine(): Qyin | null { return engine }
