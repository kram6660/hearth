import { useEffect, useMemo, useState } from 'react'
import { hostTabs, loadPeers, statusOf, tabTarget, type Peer } from '../lib/peers'

// Fork: one tab per Hearth host (lib/peers.ts). Rendered as a Qyin glass tabs
// control (styles/qyin.ts, .host-tabs). The list and each host's state come
// from GET /api/peers, asked again every 15 s.
export function HostTabs({ fallback }: { fallback: string }) {
  const [peers, setPeers] = useState<{ peers: Peer[]; self: number }>({ peers: [], self: -1 })
  useEffect(() => {
    let live = true
    const load = (): void => { void loadPeers().then((p) => { if (live) setPeers(p) }) }
    load()
    const id = setInterval(load, 15000)
    return () => { live = false; clearInterval(id) }
  }, [])
  const tabs = useMemo(() => hostTabs(peers.peers, peers.self, window.location.origin, statusOf(peers.peers)), [peers])
  if (tabs.length === 0) return <span className="host">{fallback}</span>
  return (
    <div className="host-tabs" role="tablist" aria-label="主机">
      {tabs.map((t) => (
        <button
          key={t.url}
          type="button"
          role="tab"
          aria-selected={t.current}
          disabled={t.disabled}
          data-status={t.status}
          title={t.disabled ? `${t.name} 离线` : t.name}
          onClick={() => { if (!t.current && !t.disabled) window.location.assign(tabTarget(t.url, window.location)) }}
        >
          <i className="ht-dot" aria-hidden="true" />
          <span data-qg-text="">{t.name}</span>
        </button>
      ))}
    </div>
  )
}
