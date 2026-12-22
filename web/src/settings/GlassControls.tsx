import { useEffect, useLayoutEffect, useRef } from 'react'
import { mountGlass, syncGlass } from '../styles/qyin'

// Fork: GlassStudio's switch and slider (Qyin `switch` / `slider`) for React.
// The native input stays the keyboard, form and accessibility target; the
// engine wraps it in its own host inside the span we render, so React never
// sees its parent change.

/** A switch: a checkbox with role=switch, glass knob that can be dragged. */
export function GlassSwitch({ on, label, disabled, onToggle, className = 'st-tgl' }: { on: boolean; label: string; disabled?: boolean; onToggle: () => void; className?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => (ref.current ? mountGlass(ref.current, 'switch', 'switch') : undefined), [])
  useLayoutEffect(() => { if (ref.current) syncGlass(ref.current) }, [on, disabled])
  return (
    <span className="gl-sw">
      <input ref={ref} type="checkbox" role="switch" className={className} checked={on} aria-label={label} disabled={disabled} onChange={onToggle} />
    </span>
  )
}

/** A range slider with GlassStudio's glass thumb. */
export function GlassRange({ value, min, max, step = 1, label, onChange }: { value: number; min: number; max: number; step?: number; label: string; onChange: (v: number) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => (ref.current ? mountGlass(ref.current, 'slider', 'slider') : undefined), [])
  useLayoutEffect(() => { if (ref.current) syncGlass(ref.current) }, [value])
  return (
    <span className="gl-rg">
      <input ref={ref} type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(+e.currentTarget.value)} />
    </span>
  )
}
