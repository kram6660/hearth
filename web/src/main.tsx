import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Stylesheets first: later files (home.css and the other batches' css) win ties.
import './design/base.css'
import './vendor/qyin-liquid-glass.css'
import './styles/topbar.css'
import './styles/tile.css'
import './styles/widget.css'
import './styles/menu.css'
import './styles/toast.css'
import './styles/edit.css'
import './styles/v1.css'
import { App } from './app/App'
import { syncDevice } from './app/device'
import './styles/safe-area.css'
import './styles/glass.css'
import { loadSelfNet } from './lib/selfnet'
import { hostBase, saveHost, savedHost, setActiveHost } from './lib/host'
import { installQyin } from './styles/qyin'
import { installTheme } from './design/theme'
import { getState, subscribe } from './state/store'

// Fork addition: wallpaper + glass look, on unless turned off with ?glass=0.
function syncGlass(): void {
  try {
    const q = new URLSearchParams(location.search).get('glass')
    if (q === '0' || q === '1') localStorage.setItem('hearth-glass', q)
    if (localStorage.getItem('hearth-glass') === '0') delete document.documentElement.dataset.glass
    else document.documentElement.dataset.glass = ''
  } catch {
    document.documentElement.dataset.glass = ''
  }
}

// A clock in the middle of the top bar (liquid look only).
function installClock(): void {
  const el = document.createElement('div')
  el.className = 'lg-clock'
  el.setAttribute('aria-hidden', 'true')
  const tick = (): void => {
    const d = new Date()
    const t = d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })
    const day = d.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' })
    el.innerHTML = `<b>${t}</b><span>${day}</span>`
  }
  tick()
  setInterval(tick, 15000)
  const place = (): void => {
    const top = document.querySelector('.top')
    if (top && el.parentElement !== top) {
      const brand = top.querySelector('.brand')
      if (brand && brand.nextSibling) top.insertBefore(el, brand.nextSibling)
      else top.appendChild(el)
    }
  }
  new MutationObserver(place).observe(document.body, { childList: true, subtree: true })
  place()
}

// macOS-like hover light: the tile under the pointer gets --mx / --my.
function trackGlassLight(): void {
  let last: HTMLElement | null = null
  document.addEventListener('pointermove', (e) => {
    const t = (e.target as Element | null)?.closest?.('.t') as HTMLElement | null
    if (last && last !== t) { last.style.removeProperty('--mx'); last.style.removeProperty('--my') }
    last = t
    if (!t) return
    const r = t.getBoundingClientRect()
    t.style.setProperty('--mx', `${e.clientX - r.left}px`)
    t.style.setProperty('--my', `${e.clientY - r.top}px`)
  }, { passive: true })
}

async function restoreHost(): Promise<void> {
  const h = savedHost()
  if (!h) return
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 1500)
  try {
    const r = await fetch(`${hostBase(h)}/api/version`, { cache: 'no-store', signal: ctl.signal })
    if (r.ok) { setActiveHost(h); return }
  } catch { /* offline */ } finally { clearTimeout(t) }
  saveHost(null)
}

async function main(): Promise<void> {
  syncGlass()
  trackGlassLight()
  if (document.documentElement.dataset.glass !== undefined) {
    const go = (): void => { installClock(); void installQyin().catch((e) => console.warn(e)) }
    if (document.body) go()
    else document.addEventListener('DOMContentLoaded', go, { once: true })
  }
  if (import.meta.env.VITE_MOCK === '1') {
    // Dev only: the whole branch (and the mock, with its test vectors) is
    // removed from production builds.
    const { installMock } = await import('./lib/mock')
    installMock()
    const { installMockPush } = await import('./lib/mock-push')
    installMockPush()
  }
  installTheme(document.documentElement, { getTheme: () => getState().theme, subscribe })
  // What kind of screen this is decides the layout; know it before the first render.
  syncDevice()
  // Which addresses are this machine's, so its links follow the address the
  // page came in on (lib/selfnet.ts). Not in the mock, which has no network.
  // The host shown last time on this address (multi-host tabs), if it answers.
  if (import.meta.env.VITE_MOCK !== '1') await restoreHost()
  if (import.meta.env.VITE_MOCK !== '1') await loadSelfNet()
  createRoot(document.getElementById('root') as HTMLElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void main()
