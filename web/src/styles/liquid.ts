// Fork addition: real "liquid glass" for tiles on Chromium.
//
// Each tile size gets an SVG filter whose displacement map is a convex lens
// bezel: inside a band along the rounded edge the backdrop is sampled further
// out along the edge normal, so the wallpaper bends round the rim like thick
// glass. The three colour channels are displaced by slightly different
// amounts (a little chromatic aberration). The centre stays clear: almost no
// blur, as on Apple's Liquid Glass. backdrop-filter: url() only renders in
// Chromium, so other engines keep the frosted fallback of glass.css.

const NS = 'http://www.w3.org/2000/svg'
let defs: SVGDefsElement | null = null
const made = new Set<string>()

export function liquidSupported(): boolean {
  const ua = navigator.userAgent
  return /Chrome\//.test(ua) && !/Firefox\//.test(ua)
}

function ensureDefs(): SVGDefsElement {
  if (defs) return defs
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('width', '0')
  svg.setAttribute('height', '0')
  svg.setAttribute('aria-hidden', 'true')
  svg.style.position = 'absolute'
  svg.style.pointerEvents = 'none'
  defs = document.createElementNS(NS, 'defs')
  svg.appendChild(defs)
  document.body.appendChild(svg)
  return defs
}

// Lateral shift across the bezel, normalised to 0..1, from a physical model
// (after meapri/liquid-glass-web): the rim is a convex quarter-ellipse
// h(t) = sqrt(1 - (1 - t)^2) over the band, a straight-down view ray is
// refracted into glass of index 1.5, and the shift is how far it walks
// sideways through the glass's thickness at that point.
const SHIFT: number[] = (() => {
  const n = 128
  const eta = 1 / 1.5
  const out: number[] = []
  let max = 0
  for (let k = 0; k < n; k++) {
    const t = Math.max(1e-3, k / (n - 1))
    const u = 1 - t
    const h = Math.sqrt(1 - u * u) // glass height at this point (0..1)
    const slope = u / Math.max(1e-3, Math.sqrt(1 - u * u)) // dh/dt
    const th = Math.atan(slope) // surface tilt
    const thr = Math.asin(Math.sin(th) * eta) // refracted angle against the normal
    const shift = Math.tan(th - thr) * h
    out.push(shift)
    max = Math.max(max, shift)
  }
  return out.map((v) => v / (max || 1))
})()

// Displacement map for a w x h rounded rect of radius r with a bezel of b px.
function mapURL(w: number, h: number, r: number, b: number): string {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) return ''
  const img = ctx.createImageData(w, h)
  const d = img.data
  const hx = w / 2
  const hy = h / 2
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hx
      const py = y + 0.5 - hy
      const qx = Math.abs(px) - (hx - r)
      const qy = Math.abs(py) - (hy - r)
      // Signed distance to the rounded edge (negative inside) and the outward normal.
      let sdf: number
      let nx: number
      let ny: number
      if (qx > 0 && qy > 0) {
        const len = Math.hypot(qx, qy)
        sdf = len - r
        nx = (qx / len) * Math.sign(px)
        ny = (qy / len) * Math.sign(py)
      } else if (qx > qy) {
        sdf = qx - r
        nx = Math.sign(px)
        ny = 0
      } else {
        sdf = qy - r
        nx = 0
        ny = Math.sign(py)
      }
      const depth = -sdf
      let m = 0
      if (depth < b && depth > -1) {
        m = SHIFT[Math.min(SHIFT.length - 1, Math.max(0, Math.round((Math.max(0, depth) / b) * (SHIFT.length - 1))))]
      }
      const i = (y * w + x) * 4
      // Sample inward (never outside the tile, where the backdrop is empty).
      d[i] = Math.round(128 - nx * m * 127)
      d[i + 1] = Math.round(128 - ny * m * 127)
      d[i + 2] = 128
      d[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return c.toDataURL()
}

function el(name: string, attrs: Record<string, string>): SVGElement {
  const e = document.createElementNS(NS, name)
  for (const k in attrs) e.setAttribute(k, attrs[k])
  return e
}

function filterFor(w: number, h: number, r: number, blur: number): string {
  const b = Math.max(12, Math.min(30, Math.round(Math.min(w, h) * 0.26)))
  const id = `lg-${w}x${h}r${r}b${blur}`
  if (made.has(id)) return id
  made.add(id)
  const f = el('filter', {
    id, x: '0', y: '0', width: String(w), height: String(h),
    filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB',
  })
  f.appendChild(el('feImage', { href: mapURL(w, h, r, b), x: '0', y: '0', width: String(w), height: String(h), preserveAspectRatio: 'none', result: 'map' }))
  // Blur and saturation live in the filter: Chromium drops CSS functions listed after url().
  f.appendChild(el('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: String(blur), edgeMode: 'duplicate', result: 'bl' }))
  f.appendChild(el('feColorMatrix', { in: 'bl', type: 'saturate', values: '1.7', result: 'src' }))
  const s = Math.round(b * 2.6)
  const chans: Array<[string, number, string]> = [
    ['r', s, '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0'],
    ['g', Math.round(s * 0.95), '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0'],
    ['b', Math.round(s * 0.9), '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0'],
  ]
  for (const [n, sc, mat] of chans) {
    f.appendChild(el('feDisplacementMap', { in: 'src', in2: 'map', scale: String(sc), xChannelSelector: 'R', yChannelSelector: 'G', result: `d${n}` }))
    f.appendChild(el('feColorMatrix', { in: `d${n}`, type: 'matrix', values: mat, result: `c${n}` }))
  }
  f.appendChild(el('feBlend', { in: 'cr', in2: 'cg', mode: 'screen', result: 'rg' }))
  f.appendChild(el('feBlend', { in: 'rg', in2: 'cb', mode: 'screen' }))
  ensureDefs().appendChild(f)
  return id
}

function apply(t: HTMLElement): void {
  const w = Math.round(t.offsetWidth)
  const h = Math.round(t.offsetHeight)
  if (w < 8 || h < 8) return
  const r = Math.round(parseFloat(getComputedStyle(t).borderTopLeftRadius) || 16)
  // Apple's two variants: clear for small controls, regular (frosted centre,
  // same lens rim) for containers that carry text.
  const regular = t.classList.contains('wgt') || w * h > 160 * 160
  t.classList.toggle('lg-regular', regular)
  const id = filterFor(w, h, Math.min(r, Math.floor(Math.min(w, h) / 2)), regular ? 9 : 1)
  const v = `url(#${id})`
  // The lens is its own layer under the tile's content: a backdrop filter on
  // the tile itself would also pick up a widget iframe's out-of-process layer.
  let lens = t.querySelector<HTMLElement>(':scope > .lg-lens')
  if (!lens) {
    lens = document.createElement('i')
    lens.className = 'lg-lens'
    lens.setAttribute('aria-hidden', 'true')
    t.insertBefore(lens, t.firstChild)
  }
  if (lens.dataset.lg !== id) {
    lens.dataset.lg = id
    lens.style.setProperty('backdrop-filter', v)
    lens.style.setProperty('-webkit-backdrop-filter', v)
  }
}

export function installLiquid(): void {
  if (!liquidSupported()) return
  document.documentElement.dataset.liquid = ''
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) apply(e.target as HTMLElement)
  })
  const seen = new WeakSet<Element>()
  const scan = (): void => {
    document.querySelectorAll<HTMLElement>('.board .t, .top .search').forEach((t) => {
      if (seen.has(t)) return
      seen.add(t)
      ro.observe(t)
      apply(t)
    })
  }
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true })
  scan()
}
