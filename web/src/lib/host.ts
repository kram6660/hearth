// Fork: which Hearth host the page is showing (multi-host tabs).
//
// The page always talks to the host it was opened at. Another host's API is
// reached through this one at /h/{name}/api/... (internal/api/gateway.go),
// so switching hosts never reloads the page: only the data changes. Links and
// widget frames, which the browser opens itself, go to that host's own
// address (its HEARTH_PEERS URL).

import { createContext, useContext, useSyncExternalStore } from 'react'

export interface HostRef { name: string; url: string }

/**
 * Fork: which host a subtree draws. The page keeps one board per host mounted
 * side by side (home/HostTrack.tsx); a board of a host that is not the one
 * shown has its HostRef here (null: the page's own host), so its icons and
 * widget frames load from that host. undefined: follow the shown host.
 */
export const HostScope = createContext<HostRef | null | undefined>(undefined)

export interface PageAtHost {
  hostname: string
  port: string
  protocol: string
  origin: string
  secure: boolean
}

let active: HostRef | null = null
const listeners = new Set<(h: HostRef | null) => void>()

/** The gateway prefix for a host ("" for the page's own host). */
export function hostBase(h: HostRef | null): string {
  return h ? `/h/${encodeURIComponent(h.name)}` : ''
}

/**
 * The page's own look (theme, palettes, wallpaper) is the page's, not the
 * shown host's: one page shows every host in the same layout, top bar and
 * colours, and only the board changes on a switch.
 */
export function pageLevel(path: string): boolean {
  return /^\/api\/(theme|palettes|wallpaper)(\/|\?|$)/.test(path)
}

/** A path on the page's own host as seen for host `h`: only /api/ paths move, except the page's own look. */
export function apiPathFor(h: HostRef | null, path: string): string {
  if (!h || !path.startsWith('/api/') || pageLevel(path)) return path
  return hostBase(h) + path
}

/** Where a host's own pages are, as a location-like object. */
export function pageAtFor(h: HostRef | null, loc: { hostname: string; port: string; protocol: string; origin: string }): PageAtHost {
  if (h) {
    try {
      const u = new URL(h.url)
      return { hostname: u.hostname.replace(/^\[|\]$/g, ''), port: u.port, protocol: u.protocol, origin: u.origin, secure: u.protocol === 'https:' }
    } catch { /* fall through to the page */ }
  }
  return { hostname: loc.hostname, port: loc.port, protocol: loc.protocol, origin: loc.origin, secure: loc.protocol === 'https:' }
}

/** The host being shown; null means the one the page was opened at. */
export function activeHost(): HostRef | null { return active }

export function apiPath(path: string): string { return apiPathFor(active, path) }

export function pageAt(): PageAtHost {
  const loc = typeof window === 'undefined'
    ? { hostname: 'localhost', port: '', protocol: 'http:', origin: 'http://localhost' }
    : window.location
  return pageAtFor(active, loc)
}

export function setActiveHost(h: HostRef | null): void {
  if ((h?.name ?? null) === (active?.name ?? null) && (h?.url ?? null) === (active?.url ?? null)) return
  active = h
  for (const fn of [...listeners]) fn(h)
}

export function onHostChange(fn: (h: HostRef | null) => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

const KEY = 'hearth-host'

/** The host chosen last time on this page's origin, if any. */
export function savedHost(): HostRef | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const j = JSON.parse(raw) as Partial<HostRef>
    return typeof j.name === 'string' && typeof j.url === 'string' ? { name: j.name, url: j.url } : null
  } catch { return null }
}

export function saveHost(h: HostRef | null): void {
  try {
    if (h) localStorage.setItem(KEY, JSON.stringify(h))
    else localStorage.removeItem(KEY)
  } catch { /* private mode */ }
}

/** An image or file address from a host's data, as this page loads it. */
export function hostSrc<T extends string | undefined | null>(src: T): T {
  if (typeof src !== 'string' || !active || !src.startsWith('/api/')) return src
  return apiPath(src) as T
}

/** A page the browser frames or opens itself (/w/..., /apps/...): on the shown host's own address. */
export function hostPage(path: string): string {
  if (!active || !path.startsWith('/')) return path
  return pageAt().origin + path
}

/** hostSrc for a given host. */
export function hostSrcFor<T extends string | undefined | null>(h: HostRef | null, src: T): T {
  if (typeof src !== 'string' || !h || !src.startsWith('/api/')) return src
  return apiPathFor(h, src) as T
}

/** hostPage for a given host. */
export function hostPageFor(h: HostRef | null, path: string): string {
  if (!h || !path.startsWith('/')) return path
  const loc = typeof window === 'undefined' ? { hostname: 'localhost', port: '', protocol: 'http:', origin: 'http://localhost' } : window.location
  return pageAtFor(h, loc).origin + path
}

const subscribeActive = (fn: () => void): (() => void) => onHostChange(fn)
const NONE = 'none'
let activeKey = NONE
let activeSnap: HostRef | null = null
function snapActive(): HostRef | null {
  const k = active ? `${active.name} ${active.url}` : NONE
  if (k !== activeKey) { activeKey = k; activeSnap = active }
  return activeSnap
}

/** The host the calling component draws: its scope's, else the shown one. */
export function useDrawnHost(): HostRef | null {
  const scoped = useContext(HostScope)
  const shown = useSyncExternalStore(subscribeActive, snapActive, snapActive)
  return scoped === undefined ? shown : scoped
}
