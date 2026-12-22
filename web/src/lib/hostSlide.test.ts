import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forAll, gen } from './prop'
import { slideDir, slideDistance, slideFrames } from './hostSlide'

test('slideDir: a tab to the right slides 1, to the left -1, the same tab or nonsense 0', () => {
  forAll('dir', (r) => ({ a: gen.int(-2, 6)(r), b: gen.int(-2, 6)(r) }), ({ a, b }) => {
    const d = slideDir(a, b)
    if (a < 0 || b < 0 || a === b) assert.equal(d, 0)
    else assert.equal(d, Math.sign(b - a))
    if (d !== 0) assert.equal(slideDir(b, a), -d)
  })
  assert.equal(slideDir(Number.NaN, 1), 0)
})

test('slideDistance: bounded and never NaN', () => {
  forAll('dist', (r) => gen.wild()(r), (w) => {
    const d = slideDistance(w)
    assert.ok(Number.isFinite(d))
    if (!(Number.isFinite(w) && w > 0)) assert.equal(d, 0)
    else assert.ok(d >= 48 && d <= 220)
  })
})

const tx = (k: Keyframe): number => Number(/translate3d\((-?[\d.]+)/.exec(String(k.transform))![1])

test('slideFrames: the old board leaves against the move, the new one comes in with it, and both end where they belong', () => {
  forAll('frames', (r) => ({ dir: gen.pick([-1, 1] as const)(r), dist: gen.int(48, 220)(r) }), ({ dir, dist }) => {
    const out = slideFrames(dir, dist, true)
    const inn = slideFrames(dir, dist, false)
    assert.equal(tx(out[0]), 0); assert.equal(out[1].opacity, 0)
    assert.equal(Math.sign(tx(out[1])), -dir)
    assert.equal(Math.sign(tx(inn[0])), dir); assert.equal(inn[0].opacity, 0)
    assert.equal(tx(inn[1]), 0); assert.equal(inn[1].opacity, 1)
    assert.equal(Math.abs(tx(out[1])), dist)
  })
  const still = slideFrames(0, 100, false)
  assert.equal(tx(still[0]), 0)
})

import { glassReady } from './hostSlide'
test('glassReady: waits until every tile has its glass, drawn unless the CSS fallback draws it', () => {
  forAll('glass', (r) => ({ t: gen.int(0, 30)(r), h: gen.int(0, 30)(r), u: gen.int(0, 5)(r), f: gen.bool()(r) }), ({ t, h, u, f }) => {
    const ok = glassReady(t, h, u, f)
    if (t === 0) assert.equal(ok, true)
    else if (h < t) assert.equal(ok, false)
    else assert.equal(ok, f || u === 0)
  })
})
