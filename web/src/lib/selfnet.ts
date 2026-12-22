// Fork: links follow the address Hearth was opened through.
import { apiPath, pageAt } from './host'
//
// Apps found on this machine keep the LAN address they were found at
// (http://192.168.1.123:8081/). Opened through another address of the same
// machine (an EasyTier or VPN IP, http://10.126.126.123:7700/), that LAN
// address is often unreachable from the device. When the page was opened
// directly on Hearth's own port, a link to one of this machine's own
// addresses is taken to the host the page was opened through instead,
// keeping its scheme, port, path, query and fragment.

export interface SelfNet {
  /** This machine's own host names and addresses, lower case, no brackets. */
  hosts: string[]
  /** The port Hearth listens on ("7700"). */
  port: string
}

export interface PageAt {
  hostname: string
  /** The page's port as location.port gives it ("" for the scheme default). */
  port: string
  protocol: string
}

const bare = (h: string): string => h.replace(/^\[|\]$/g, '').toLowerCase()
const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1'])

/** The page's effective port ("" means the scheme default). */
function portOf(p: PageAt): string {
  return p.port || (p.protocol === 'https:' ? '443' : '80')
}

/**
 * Where `raw` is opened from a page at `page`: on another host of this machine
 * when `raw` names one of this machine's own addresses and the page was
 * reached on Hearth's own port through an address that is not one of them
 * (and not loopback). Anything else is returned unchanged.
 */
export function rehostUrl(raw: string, page: PageAt, self: SelfNet | null): string {
  if (!self || self.hosts.length === 0) return raw
  const pageHost = bare(page.hostname)
  if (!pageHost || LOOPBACK.has(pageHost)) return raw
  const own = new Set(self.hosts.map(bare))
  if (own.has(pageHost)) return raw
  if (portOf(page) !== self.port) return raw
  let u: URL
  try { u = new URL(raw) } catch { return raw }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return raw
  if (!own.has(bare(u.hostname))) return raw
  u.hostname = page.hostname.includes(':') && !page.hostname.startsWith('[') ? `[${page.hostname}]` : page.hostname
  return u.href
}

/** The hosts and port of Hearth's own LAN addresses (GET /api/network → hearth.lan_addresses). */
export function selfNetOf(lanAddresses: string[], listen: string): SelfNet | null {
  const hosts: string[] = []
  let port = ''
  for (const a of lanAddresses) {
    try {
      const u = new URL(a)
      hosts.push(bare(u.hostname))
      if (!port) port = u.port || (u.protocol === 'https:' ? '443' : '80')
    } catch { /* not an address */ }
  }
  if (!port) port = /:(\d+)$/.exec(listen)?.[1] ?? ''
  return hosts.length && port ? { hosts: [...new Set(hosts)], port } : null
}

let current: SelfNet | null = null

export function setSelfNet(s: SelfNet | null): void { current = s }

/** The machine's addresses once loaded (null before, and in tests). */
export function selfNet(): SelfNet | null { return current }

/** rehostUrl for a page given as resolveOpenTarget's arguments. */
export function rehostFor(raw: string, pageHostname: string, secure: boolean, pageOrigin?: string): string {
  if (!current) return raw
  let port = ''
  try { if (pageOrigin && pageOrigin !== 'null') port = new URL(pageOrigin).port } catch { /* none */ }
  return rehostUrl(raw, { hostname: pageHostname, port, protocol: secure ? 'https:' : 'http:' }, current)
}

/** rehostUrl for this page (window.location) and the machine's addresses once known. */
export function rehost(raw: string): string {
  if (typeof window === 'undefined') return raw
  return rehostUrl(raw, pageAt(), current)
}

/** Learn this machine's addresses (once, at start; gives up after `ms`). */
export async function loadSelfNet(ms = 1500): Promise<void> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), ms)
  try {
    const r = await fetch(apiPath('/api/network'), { cache: 'no-store', signal: ctl.signal })
    if (!r.ok) return
    const j = (await r.json()) as { hearth?: { lan_addresses?: string[]; listen?: string } }
    setSelfNet(selfNetOf(j.hearth?.lan_addresses ?? [], j.hearth?.listen ?? ''))
  } catch { /* stays unchanged */ } finally { clearTimeout(t) }
}
