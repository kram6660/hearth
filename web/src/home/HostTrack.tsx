import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { BoardMetrics } from '../grid/metrics'
import { HostScope, activeHost, onHostChange, type HostRef } from '../lib/host'
import { hostKey, usePeerList, useHostData, type HostData } from '../state/hosts'
import { DataScope, type AppState } from '../state/store'
import { Board } from './Board'
import { trackPlan } from './hostTrackPlan'

// Fork: every host's board is on the page at once, side by side, the way the
// panes of a tab control are. A tab moves the track; nothing on a board is
// built again, so its widgets, icons and glass are already there when it
// slides in. The board of the host shown reads the store; the others read
// their cached data (state/hosts.ts) and load their frames and icons from
// their own host (lib/host.ts HostScope).

const subscribeHost = (fn: () => void): (() => void) => onHostChange(fn)
const shownKey = (): string => hostKey(activeHost())

/** What a board of a host not shown reads over the store: its data, the page's look. */
function scopeOf(d: HostData): Partial<AppState> {
  const { theme: _theme, ...rest } = d
  void _theme
  return rest
}

export function HostTrack({ metrics, lead }: { metrics: BoardMetrics; lead: number }) {
  const { peers, self } = usePeerList()
  const shown = useSyncExternalStore(subscribeHost, shownKey, shownKey)
  const plan = trackPlan(peers.map((p) => ({ name: p.name, url: p.url, online: p.online !== false })), self, shown)
  if (!plan) return <Board metrics={metrics} lead={lead} />
  return (
    <div className="host-track">
      {plan.panes.map((p) => (
        <Pane key={p.url} ref_={p.self ? null : { name: p.name, url: p.url }} offset={p.offset} current={p.current} metrics={metrics} lead={lead} />
      ))}
    </div>
  )
}

function Pane({ ref_, offset, current, metrics, lead }: { ref_: HostRef | null; offset: number; current: boolean; metrics: BoardMetrics; lead: number }) {
  const data = useHostData(hostKey(ref_))
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const n = el.current
    if (!n) return
    if (current) n.removeAttribute('inert')
    else n.setAttribute('inert', '')
  }, [current])
  const style = { transform: `translate3d(${offset * 100}%,0,0)` }
  return (
    <div ref={el} className="host-pane" data-current={current || undefined} aria-hidden={!current || undefined} style={style}>
      <HostScope.Provider value={current ? undefined : ref_}>
        <DataScope.Provider value={current ? null : data ? scopeOf(data) : null}>
          {current || data ? <Board metrics={metrics} lead={lead} live={current} /> : null}
        </DataScope.Provider>
      </HostScope.Provider>
    </div>
  )
}
