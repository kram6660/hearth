// Fork: the EasyTier panel's data (GET /api/easytier) and the small rules it draws by.

export interface EtNode {
  hostname: string
  ipv4: string
  network: string
  version: string
  peer_id: string
  nat: string
  public_ips: string[]
  listeners: string[]
  proxy_cidrs: string[]
}
export interface EtPeer {
  id: string
  hostname: string
  ipv4: string
  cidr: string
  cost: string
  tunnel: string
  latency_ms: number | null
  loss: string
  rx: string
  tx: string
  nat: string
  version: string
  next_hop?: string
  local: boolean
}
export interface EtState { available: boolean; error?: string; node?: EtNode; peers: EtPeer[]; at: number }

/** good under 30 ms, fair under 100 ms, poor above; none when unknown. */
export function etLatencyTone(ms: number | null | undefined): 'good' | 'fair' | 'poor' | 'none' {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return 'none'
  if (ms < 30) return 'good'
  if (ms < 100) return 'fair'
  return 'poor'
}

/** The route as the official client words it: 本机, P2P, or 中继 with its hop count and next hop. */
export function etRoute(p: Pick<EtPeer, 'local' | 'cost' | 'next_hop'>): string {
  if (p.local) return '本机'
  if (p.cost === 'p2p') return 'P2P'
  const m = /relay\((\d+)\)/.exec(p.cost)
  const hops = m ? `${m[1]} 跳` : ''
  return ['中继', hops, p.next_hop ? `经 ${p.next_hop}` : ''].filter(Boolean).join(' · ')
}

/** What the button says: how many other devices, and whether EasyTier answers. */
export function etSummary(st: EtState | null): { state: 'up' | 'down' | 'loading'; online: number; title: string } {
  if (!st) return { state: 'loading', online: 0, title: 'EasyTier' }
  if (!st.available) return { state: 'down', online: 0, title: st.error ?? 'EasyTier 不可用' }
  const online = st.peers.filter((p) => !p.local).length
  const net = st.node?.network ? `网络 ${st.node.network}，` : ''
  return { state: 'up', online, title: `EasyTier：${net}${online} 个节点` }
}
