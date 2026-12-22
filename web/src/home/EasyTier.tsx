import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { activeHost, apiPath, onHostChange } from '../lib/host'
import { etLatencyTone, etRoute, etSummary, type EtState } from '../lib/easytier'
import './easytier.css'

// Fork: the EasyTier button beside the host tabs. Its panel shows the shown
// host's EasyTier network the way the official client does: the node, then
// every device in the network with its IP, route, protocol, latency, loss and
// traffic. GET /api/easytier (internal/api/easytier.go), every 3 s while open.

const subscribeHost = (fn: () => void): (() => void) => onHostChange(fn)

async function loadEt(signal: AbortSignal): Promise<EtState> {
  const r = await fetch(apiPath('/api/easytier'), { cache: 'no-store', signal })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return (await r.json()) as EtState
}

export function EasyTierButton() {
  const [open, setOpen] = useState(false)
  const [st, setSt] = useState<EtState | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const host = useSyncExternalStore(subscribeHost, () => activeHost()?.name ?? '')
  const pop = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)

  // The count on the button stays current even while the panel is closed (every 15 s).
  useEffect(() => {
    let live = true
    const ctl = new AbortController()
    const tick = (): void => {
      loadEt(ctl.signal).then((s) => { if (live) { setSt(s); setErr(null) } }).catch((e: unknown) => { if (live && !ctl.signal.aborted) setErr(e instanceof Error ? e.message : String(e)) })
    }
    tick()
    const id = setInterval(tick, open ? 3000 : 15000)
    return () => { live = false; ctl.abort(); clearInterval(id) }
  }, [open, host])

  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent): void => {
      const t = e.target as Node
      if (pop.current?.contains(t) || btn.current?.contains(t)) return
      setOpen(false)
    }
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key) }
  }, [open])

  const sum = etSummary(st)
  return (
    <>
      <button
        ref={btn}
        type="button"
        className="et-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-state={sum.state}
        title={sum.title}
        onClick={() => setOpen((o) => !o)}
      >
        <i className="et-dot" aria-hidden="true" />
        <span className="et-l" data-qg-text="">EasyTier</span>
        <span className="et-s" data-qg-text="">ET</span>
        {sum.online > 0 && <span className="et-n" data-qg-text="">{sum.online}</span>}
      </button>
      {open && (
        <div ref={pop} className="et-pop" role="dialog" aria-label="EasyTier 组网">
          <EtPanel st={st} err={err} host={host} />
        </div>
      )}
    </>
  )
}

function EtPanel({ st, err, host }: { st: EtState | null; err: string | null; host: string }) {
  if (!st) return <div className="et-empty">{err ? `读取失败：${err}` : '正在读取…'}</div>
  if (!st.available) return <div className="et-empty">{st.error ?? 'EasyTier 不可用'}</div>
  const n = st.node
  const others = st.peers.filter((p) => !p.local)
  const p2p = others.filter((p) => p.cost === 'p2p').length
  return (
    <>
      <div className="et-head">
        <div className="et-title">
          <b>EasyTier</b>
          <span className="et-run"><i />运行中</span>
          {n?.network && <span className="et-chip">网络 {n.network}</span>}
        </div>
        <span className="et-from">{host ? `从 ${host} 查看` : '本机视角'} · {others.length} 个节点 · {p2p} 个直连</span>
      </div>
      {n && (
        <dl className="et-node">
          <div><dt>虚拟 IPv4</dt><dd className="mono">{n.ipv4 || '—'}</dd></div>
          <div><dt>主机名</dt><dd>{n.hostname}</dd></div>
          <div><dt>NAT 类型</dt><dd>{n.nat}</dd></div>
          <div><dt>公网 IP</dt><dd className="mono">{n.public_ips.join(', ') || '—'}</dd></div>
          <div><dt>版本</dt><dd className="mono">{n.version}</dd></div>
          <div><dt>节点 ID</dt><dd className="mono">{n.peer_id}</dd></div>
          {n.listeners.length > 0 && <div className="wide"><dt>监听</dt><dd className="mono">{n.listeners.join('  ')}</dd></div>}
          {n.proxy_cidrs.length > 0 && <div className="wide"><dt>子网代理</dt><dd className="mono">{n.proxy_cidrs.join(', ')}</dd></div>}
        </dl>
      )}
      <div className="et-tablewrap">
        <table className="et-table">
          <thead>
            <tr>
              <th>虚拟 IPv4</th><th>主机名</th><th>路由</th><th>协议</th><th className="r">延迟</th><th className="r">丢包</th><th className="r">↓ 接收</th><th className="r">↑ 发送</th><th>NAT</th><th>版本</th>
            </tr>
          </thead>
          <tbody>
            {st.peers.map((p) => (
              <tr key={p.id || p.hostname} className={p.local ? 'local' : undefined}>
                <td className="mono" data-l="虚拟 IPv4">{p.ipv4 || '—'}</td>
                <td data-l="主机名"><span className="et-host">{p.hostname}</span>{p.local && <span className="et-me">本机</span>}</td>
                <td data-l="路由"><span className={`et-route ${p.local ? 'local' : p.cost === 'p2p' ? 'p2p' : 'relay'}`}>{etRoute(p)}</span></td>
                <td data-l="协议" className="mono">{p.tunnel || '—'}</td>
                <td data-l="延迟" className={`r mono lat ${etLatencyTone(p.latency_ms)}`}>{p.latency_ms == null ? '—' : `${p.latency_ms < 10 ? p.latency_ms.toFixed(2) : Math.round(p.latency_ms)} ms`}</td>
                <td data-l="丢包" className="r mono">{p.loss || '—'}</td>
                <td data-l="接收" className="r mono">{p.rx || '—'}</td>
                <td data-l="发送" className="r mono">{p.tx || '—'}</td>
                <td data-l="NAT">{p.nat}</td>
                <td data-l="版本" className="mono dim">{p.version}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="et-foot">每 3 秒刷新 · {new Date(st.at * 1000).toLocaleTimeString('zh-CN', { hour12: false })}</div>
    </>
  )
}
