// Fork: where each host's board sits on the track (home/HostTrack.tsx).

export interface TrackPeer { name: string; url: string; online: boolean }
export interface TrackPane { name: string; url: string; self: boolean; current: boolean; offset: number }

/**
 * One pane per host, in tab order. `shown` is the key of the host shown ('' for
 * the page's own host). The shown pane has offset 0, the others sit a screen
 * width apart to its left and right. An offline host other than the shown one
 * gets no pane. null: fewer than two hosts, or the shown host is not among
 * them; the page then draws its one board as before.
 */
export function trackPlan(peers: TrackPeer[], self: number, shown: string): { panes: TrackPane[] } | null {
  if (peers.length < 2 || self < 0 || self >= peers.length) return null
  const keyOf = (i: number): string => (i === self ? '' : peers[i].name)
  const cur = peers.findIndex((_, i) => keyOf(i) === shown)
  if (cur < 0) return null
  const panes: TrackPane[] = []
  peers.forEach((p, i) => {
    if (!p.online && i !== cur && i !== self) return
    panes.push({ name: p.name, url: p.url, self: i === self, current: i === cur, offset: i - cur })
  })
  return { panes }
}
