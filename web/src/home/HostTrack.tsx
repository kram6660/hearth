import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import type { BoardMetrics } from '../grid/metrics'
import { HostScope, activeHost, onHostChange, type HostRef } from '../lib/host'
import { hostKey, usePeerList, useHostData, type HostData } from '../state/hosts'
import { DataScope, type AppState } from '../state/store'
import { Board } from './Board'
import { trackPlan } from './hostTrackPlan'

// Fork: every host's board is on the page at once, stacked, the way the panes
// of a tab control are; the ones not shown are clipped away (clip-path), not
// moved off screen, so their widgets load and their glass stays rendered. A
// tab slides the new pane in from its side and the old one out to the other;
// nothing on either board is built again. The board of the host shown reads the store; the others read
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
  const track = useRef<HTMLDivElement>(null)
  const last = useRef<{ key: string; index: number } | null>(null)
  const curIndex = plan ? plan.panes.findIndex((p) => p.current) : -1
  const curKey = plan && curIndex >= 0 ? plan.panes[curIndex].url : ''
  // On a switch: the new pane comes in from the side of its tab, the old one
  // leaves to the other side (transform only; see home.css).
  useLayoutEffect(() => {
    const prev = last.current
    last.current = curKey ? { key: curKey, index: curIndex } : null
    const root = track.current
    if (!prev || !root || prev.key === curKey || !plan) return
    const panes = [...root.children] as HTMLElement[]
    const incoming = panes.find((n) => n.dataset.url === curKey)
    const outgoing = panes.find((n) => n.dataset.url === prev.key)
    const oldIndex = plan.panes.findIndex((p) => p.url === prev.key)
    const dir = oldIndex < 0 || oldIndex === curIndex ? 0 : curIndex > oldIndex ? 1 : -1
    if (!incoming || dir === 0 || typeof incoming.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const opts: KeyframeAnimationOptions = { duration: SLIDE_MS, easing: 'cubic-bezier(.22,.8,.24,1)' }
    incoming.animate([{ transform: `translate3d(${dir * 100}%,0,0)` }, { transform: 'translate3d(0,0,0)' }], opts)
    outgoing?.animate([{ transform: 'translate3d(0,0,0)', clipPath: 'none' }, { transform: `translate3d(${-dir * 100}%,0,0)`, clipPath: 'none' }], opts)
  }, [curKey, curIndex, plan])
  if (!plan) return <Board metrics={metrics} lead={lead} />
  return (
    <div className="host-track" ref={track}>
      {plan.panes.map((p) => (
        <Pane key={p.url} url={p.url} ref_={p.self ? null : { name: p.name, url: p.url }} current={p.current} metrics={metrics} lead={lead} />
      ))}
    </div>
  )
}

const SLIDE_MS = 420

function Pane({ url, ref_, current, metrics, lead }: { url: string; ref_: HostRef | null; current: boolean; metrics: BoardMetrics; lead: number }) {
  const data = useHostData(hostKey(ref_))
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const n = el.current
    if (!n) return
    if (current) n.removeAttribute('inert')
    else n.setAttribute('inert', '')
  }, [current])
  return (
    <div ref={el} className="host-pane" data-url={url} data-current={current || undefined} aria-hidden={!current || undefined}>
      <HostScope.Provider value={current ? undefined : ref_}>
        <DataScope.Provider value={current ? null : data ? scopeOf(data) : null}>
          {current || data ? <Board metrics={metrics} lead={lead} live={current} /> : null}
        </DataScope.Provider>
      </HostScope.Provider>
    </div>
  )
}
