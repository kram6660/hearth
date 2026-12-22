// Fork: other Hearth hosts as tabs above the board (GET /api/peers, set by
// HEARTH_PEERS on every host). A tab opens that host's own page; a host that
// does not answer is shown offline and cannot be opened.

export interface Peer { name: string; url: string }
export type PeerStatus = 'online' | 'offline' | 'checking'
export interface HostTab { name: string; url: string; current: boolean; disabled: boolean; status: PeerStatus }

const originOf = (u: string): string => {
  try { return new URL(u).origin } catch { return '' }
}

/**
 * The tabs: every peer in order; the current one is the server's own entry
 * (`self`), else the one this page was opened at. The current host is always
 * online and never disabled; any other host is disabled exactly while it is
 * offline. With fewer than two peers there are no tabs.
 */
export function hostTabs(peers: Peer[], self: number, pageOrigin: string, status: Record<string, PeerStatus>): HostTab[] {
  if (peers.length < 2) return []
  let cur = Number.isInteger(self) && self >= 0 && self < peers.length ? self : -1
  if (cur < 0) cur = peers.findIndex((p) => originOf(p.url) === pageOrigin)
  return peers.map((p, i) => {
    const current = i === cur
    const st: PeerStatus = current ? 'online' : (status[p.url] ?? 'checking')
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

/** Whether a host answers. Opaque (no-cors): any answer at all counts. */
export async function probe(url: string, ms = 4000): Promise<PeerStatus> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    await fetch(new URL('healthz', url).href, { mode: 'no-cors', cache: 'no-store', signal: ctl.signal })
    return 'online'
  } catch {
    return 'offline'
  } finally {
    clearTimeout(t)
  }
}
