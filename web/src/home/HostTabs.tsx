import { useEffect, useMemo, useState } from 'react'
import { hostTabs, loadPeers, probe, tabTarget, type Peer, type PeerStatus } from '../lib/peers'

// Fork: one tab per Hearth host (lib/peers.ts). Rendered as a Qyin glass tabs
// control (styles/qyin.ts, .host-tabs). Other hosts are checked every 15 s.
export function HostTabs({ fallback }: { fallback: string }) {
  const [peers, setPeers] = useState<{ peers: Peer[]; self: number }>({ peers: [], self: -1 })
  const [status, setStatus] = useState<Record<string, PeerStatus>>({})
  useEffect(() => { void loadPeers().then(setPeers) }, [])
  const tabs = useMemo(() => hostTabs(peers.peers, peers.self, window.location.origin, status), [peers, status])
  useEffect(() => {
    const others = tabs.filter((t) => !t.current).map((t) => t.url)
    if (others.length === 0) return
    let live = true
    const check = (): void => {
      for (const u of others) void probe(u).then((s) => { if (live) setStatus((m) => (m[u] === s ? m : { ...m, [u]: s })) })
    }
    check()
    const id = setInterval(check, 15000)
    return () => { live = false; clearInterval(id) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabs.map((t) => t.url).join(' ')])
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
