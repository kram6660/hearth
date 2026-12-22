// Fork: other Hearth hosts as tabs above the board (GET /api/peers, set by
// HEARTH_PEERS on every host). A tab opens that host's own page; a host that
// does not answer is shown offline and cannot be opened.

export interface Peer { name: string; url: string; online?: boolean }
export type PeerStatus = 'online' | 'offline' | 'checking'
export interface HostTab { name: string; url: string; current: boolean; disabled: boolean; status: PeerStatus }

const originOf = (u: string): string => {
  try { return new URL(u).origin } catch { return '' }
}

/**
 * The tabs: every peer in order; the current one is the host being shown
 * (`active`, by name), else the server's own entry (`self`), else the one this
 * page was opened at. The current tab is never disabled; any other host is
 * disabled exactly while it is offline. With fewer than two peers there are
 * no tabs.
 */
export function hostTabs(peers: Peer[], self: number, pageOrigin: string, status: Record<string, PeerStatus>, active: string | null = null): HostTab[] {
  if (peers.length < 2) return []
  let cur = active === null ? -1 : peers.findIndex((p) => p.name === active)
  if (cur < 0) cur = Number.isInteger(self) && self >= 0 && self < peers.length ? self : -1
  if (cur < 0) cur = peers.findIndex((p) => originOf(p.url) === pageOrigin)
  return peers.map((p, i) => {
    const current = i === cur
    const st: PeerStatus = status[p.url] ?? (current ? 'online' : 'checking')
    return { name: p.name, url: p.url, current, disabled: !current && st === 'offline', status: st }
  })
}

/** Where a tab takes the page: the same path on that host. */
export function tabTarget(tabUrl: string, page: { pathname: string; search: string; hash: string }): string {
  try {
    const u = new URL(tabUrl)
    return new URL(`${page.pathname}${page.search}${page.hash}`, u.origin).href
  } catch {
    return tabUrl
  }
}

export async function loadPeers(): Promise<{ peers: Peer[]; self: number }> {
  try {
    const r = await fetch('/api/peers', { cache: 'no-store' })
    if (!r.ok) return { peers: [], self: -1 }
    const j = (await r.json()) as { peers?: Peer[]; self?: number }
    return { peers: Array.isArray(j.peers) ? j.peers : [], self: typeof j.self === 'number' ? j.self : -1 }
  } catch {
    return { peers: [], self: -1 }
  }
}

/**
 * Each host's state as the server saw it (it asks the others itself: the
 * page's CSP keeps the browser to its own origin).
 */
export function statusOf(peers: Peer[]): Record<string, PeerStatus> {
  const out: Record<string, PeerStatus> = {}
  for (const p of peers) out[p.url] = p.online === undefined ? 'checking' : p.online ? 'online' : 'offline'
  return out
}

/**
 * Fork: the look is the same on every host. A change of theme or palette made
 * on this page is written to the other hosts too (through this host's
 * gateway, best effort: an offline host keeps its old look until it is
 * changed again), so a page opened at any host looks the same.
 */
export async function writeToPeers(method: 'PUT' | 'DELETE', path: string, body?: unknown): Promise<void> {
  const { peers, self } = await loadPeers()
  await Promise.all(peers.map(async (p, i) => {
    if (i === self || p.online === false) return
    try {
      await fetch(`/h/${encodeURIComponent(p.name)}${path}`, {
        method,
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch { /* that host keeps its look */ }
  }))
}
