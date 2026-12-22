// Fork: switching the host the page shows (multi-host tabs) without reloading.
//
// Each host's data stays on that host; the page keeps one copy per host it has
// shown or prefetched, so going back is instant, and refreshes it from the
// host on every switch. Wallpaper, glass and the page itself are untouched.

import type { AppState } from './store'
import { getState, setState, setUI, loadAll, loadLayout, reconnectEvents } from './store'
import { activeHost, hostBase, saveHost, setActiveHost, type HostRef } from '../lib/host'
import { loadSelfNet } from '../lib/selfnet'
import { normalizeHomeApp } from '../lib/decl'
import type { HomeApp, Layout } from '../lib/types'

export type HostData = Pick<AppState, 'apps' | 'layout' | 'theme' | 'changes' | 'system' | 'settings' | 'diagnostics' | 'recent' | 'unread'>

const cache = new Map<string, HostData>()
export const hostKey = (h: HostRef | null): string => h?.name ?? ''

export function hostDataOf(s: AppState): HostData {
  return { apps: s.apps, layout: s.layout, theme: s.theme, changes: s.changes, system: s.system, settings: s.settings, diagnostics: s.diagnostics, recent: s.recent, unread: s.unread }
}

const EMPTY: HostData = { apps: [], layout: null, theme: null, changes: [], system: null, settings: null, diagnostics: null, recent: null, unread: 0 }

/** For tests. */
export function hostCache(): Map<string, HostData> { return cache }

let switchSeq = 0

/**
 * Shows host `to` (null: the host the page was opened at). Refused while the
 * board is being edited. Open menus, panels and settings close: they belong to
 * the host being left.
 */
export async function switchHost(to: HostRef | null): Promise<boolean> {
  const from = activeHost()
  if (hostKey(from) === hostKey(to) && (from?.url ?? '') === (to?.url ?? '')) return false
  const s = getState()
  if (s.edit) return false
  const seq = ++switchSeq
  if (s.boot === 'ready') cache.set(hostKey(from), hostDataOf(s))
  const layoutId = s.layout?.id
  setUI({ menu: null, preview: null, panel: null, settings: null, settingsReturn: null, libraryMenu: null, boardMenu: null, search: false, bell: false, bellHighlightId: null, focusKey: null })
  setActiveHost(to)
  saveHost(to)
  const hit = cache.get(hostKey(to))
  setState({ ...(hit ?? { ...EMPTY, layout: null }), candidates: null, deleted: null, snapshots: null, layoutError: null, boot: 'ready', bootError: null })
  await loadSelfNet()
  if (seq !== switchSeq) return true
  reconnectEvents()
  await loadAll()
  if (seq !== switchSeq) return true
  const want = layoutId ?? getState().layout?.id
  if (want && !getState().layout) await loadLayout(want)
  return true
}

async function getJSON<T>(url: string, ms: number): Promise<T> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(url, { cache: 'no-store', signal: ctl.signal })
    if (!r.ok) throw new Error(String(r.status))
    return (await r.json()) as T
  } finally { clearTimeout(t) }
}

/**
 * Loads what a switch to `h` shows first, so the switch draws at once. Keeps
 * whatever the cache already holds when the host does not answer.
 */
export async function prefetchHost(h: HostRef | null, ms = 6000): Promise<void> {
  const key = hostKey(h)
  if (key === hostKey(activeHost())) return
  const base = hostBase(h)
  const layoutId = getState().layout?.id
  try {
    const [system, apps, theme, changes, layout] = await Promise.all([
      getJSON<AppState['system']>(`${base}/api/system/info`, ms),
      getJSON<HomeApp[]>(`${base}/api/ui/apps`, ms).then((a) => a.map(normalizeHomeApp)),
      getJSON<AppState['theme']>(`${base}/api/theme`, ms),
      getJSON<AppState['changes']>(`${base}/api/changes?limit=50`, ms),
      layoutId ? getJSON<Layout>(`${base}/api/layouts/${layoutId}`, ms) : Promise.resolve(null),
    ])
    if (key === hostKey(activeHost())) return
    const prev = cache.get(key)
    cache.set(key, { ...(prev ?? EMPTY), system, apps, theme, changes, layout: layout ?? prev?.layout ?? null })
  } catch { /* offline: the tab says so */ }
}
