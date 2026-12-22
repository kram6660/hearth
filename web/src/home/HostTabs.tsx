import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { hostTabs, loadPeers, statusOf, type Peer } from '../lib/peers'
import { activeHost, onHostChange, type HostRef } from '../lib/host'
import { prefetchHost, setPeerList, switchHost } from '../state/hosts'
import { slideDir } from '../lib/hostSlide'
import { useStore } from '../state/store'

// Fork: one tab per Hearth host (lib/peers.ts), as a Qyin glass tabs control
// (styles/qyin.ts, .host-tabs). A tab shows that host's board in this page
// (state/hosts.ts): nothing reloads. The list and each host's state come from
// GET /api/peers every 15 s; the other hosts' boards are prefetched.

const subscribeHost = (fn: () => void): (() => void) => onHostChange(fn)

export function HostTabs({ fallback }: { fallback: string }) {
  const [peers, setPeers] = useState<{ peers: Peer[]; self: number }>({ peers: [], self: -1 })
  const active = useSyncExternalStore(subscribeHost, () => activeHost()?.name ?? null)
  const editing = useStore((s) => s.edit !== null)
  useEffect(() => {
    let live = true
    const load = (): void => { void loadPeers().then((p) => { if (live) { setPeers(p); setPeerList(p) } }) }
    load()
    const id = setInterval(load, 15000)
    return () => { live = false; clearInterval(id) }
  }, [])
  const refOf = (p: Peer, i: number): HostRef | null => (i === peers.self ? null : { name: p.name, url: p.url })
  // A host chosen on an earlier visit that is gone or offline: back to this one.
  useEffect(() => {
    const a = activeHost()
    if (!a || peers.peers.length === 0) return
    const p = peers.peers.find((x) => x.name === a.name)
    if (!p || p.online === false || peers.peers.indexOf(p) === peers.self) void switchHost(null)
  }, [peers])
  // Prefetch the boards a tab would show.
  useEffect(() => {
    peers.peers.forEach((p, i) => { if (p.online !== false && p.name !== active && !(active === null && i === peers.self)) void prefetchHost(refOf(p, i)) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peers, active])
  const tabs = useMemo(() => hostTabs(peers.peers, peers.self, window.location.origin, statusOf(peers.peers), active), [peers, active])
  if (tabs.length === 0) return <span className="host">{fallback}</span>
  return (
    <div className="host-tabs" role="tablist" aria-label="主机">
      {tabs.map((t, i) => (
        <button
          key={t.url}
          type="button"
          role="tab"
          aria-selected={t.current}
          disabled={t.disabled || (editing && !t.current)}
          data-status={t.status}
          title={t.disabled ? `${t.name} 离线` : editing && !t.current ? '先退出编辑' : t.name}
          onClick={() => { if (!t.current && !t.disabled && !editing) void switchHost(refOf(peers.peers[i], i), slideDir(tabs.findIndex((x) => x.current), i)) }}
        >
          <i className="ht-dot" aria-hidden="true" />
          <span data-qg-text="">{t.name}</span>
        </button>
      ))}
    </div>
  )
}
