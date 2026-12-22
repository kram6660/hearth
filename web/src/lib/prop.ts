// Fork: a tiny property-test helper for node:test (no npm dependency). Each
// property runs `runs` times with values from a seeded generator; a failure
// reports the seed and the input so it can be replayed exactly.

export type Rng = () => number

export function rng(seed: number): Rng {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const gen = {
  float: (lo: number, hi: number) => (r: Rng): number => lo + (hi - lo) * r(),
  int: (lo: number, hi: number) => (r: Rng): number => Math.floor(lo + (hi + 1 - lo) * r()),
  bool: () => (r: Rng): boolean => r() < 0.5,
  pick: <T>(xs: readonly T[]) => (r: Rng): T => xs[Math.floor(r() * xs.length)],
  array: <T>(g: (r: Rng) => T, lo: number, hi: number) => (r: Rng): T[] => Array.from({ length: gen.int(lo, hi)(r) }, () => g(r)),
  /** Any number at all, including the ones code tends to forget. */
  wild: () => (r: Rng): number => {
    const x = r()
    if (x < 0.05) return Number.NaN
    if (x < 0.1) return Number.POSITIVE_INFINITY
    if (x < 0.15) return Number.NEGATIVE_INFINITY
    if (x < 0.2) return 0
    return (r() - 0.5) * 10 ** Math.floor(r() * 6)
  },
}

export function forAll<T>(name: string, g: (r: Rng) => T, check: (v: T) => void, runs = 500, seed = 20261222): void {
  for (let i = 0; i < runs; i++) {
    const s = seed + i
    const v = g(rng(s))
    try {
      check(v)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      throw new Error(`property "${name}" failed (seed ${s}) for ${JSON.stringify(v)}: ${msg}`)
    }
  }
}
