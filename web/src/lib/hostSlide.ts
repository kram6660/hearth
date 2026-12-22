// Fork: the board slides on a host switch, the way tabs do: to a tab on the
// right the old board leaves to the left and the new one comes in from the
// right, and the other way round. Only the board moves; the top bar, the tabs
// and the wallpaper stay put.

/** -1: the new host's tab is left of the old one; 1: right of it; 0: no move. */
export function slideDir(from: number, to: number): -1 | 0 | 1 {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from === to) return 0
  return to > from ? 1 : -1
}

/** How far the board travels, in px, for a window `width` wide. */
export function slideDistance(width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 0
  return Math.round(Math.min(220, Math.max(48, width * 0.16)))
}

/** The keyframes of a board leaving (`out`) or arriving, for a move in `dir`. */
export function slideFrames(dir: -1 | 0 | 1, dist: number, out: boolean): Keyframe[] {
  const off = `translate3d(${out ? -dir * dist : dir * dist}px,0,0)`
  const home = 'translate3d(0,0,0)'
  return out
    ? [{ transform: home, opacity: 1 }, { transform: off, opacity: 0 }]
    : [{ transform: off, opacity: 0 }, { transform: home, opacity: 1 }]
}

export const OUT_MS = 160
export const IN_MS = 280

const board = (): HTMLElement | null => (typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.home .board'))
const reduced = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const frame = (): Promise<void> => new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => r()) : setTimeout(r, 16)))

/** The board leaves; resolves when it is gone (at once when there is nothing to move). */
export async function slideOut(dir: -1 | 0 | 1): Promise<void> {
  const el = board()
  if (!el || dir === 0 || reduced() || typeof el.animate !== 'function') return
  const a = el.animate(slideFrames(dir, slideDistance(window.innerWidth), true), { duration: OUT_MS, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' })
  try { await a.finished } catch { /* cancelled */ }
}

/** The new board arrives, once React has drawn it. Always clears what slideOut left. */
export async function slideIn(dir: -1 | 0 | 1): Promise<void> {
  await frame()
  await frame()
  const el = board()
  if (!el) return
  for (const a of el.getAnimations?.() ?? []) a.cancel()
  if (dir === 0 || reduced() || typeof el.animate !== 'function') return
  el.animate(slideFrames(dir, slideDistance(window.innerWidth), false), { duration: IN_MS, easing: 'cubic-bezier(.2,.8,.2,1)' })
}
