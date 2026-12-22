import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forAll, gen } from '../lib/prop'
import { keepSame } from './store'

test('keepSame: an equal reload keeps the old object, any difference takes the new one', () => {
  const val = (r: () => number) => ({ a: gen.int(0, 2)(r), b: gen.pick(['x', 'y'])(r), c: [gen.int(0, 1)(r)] })
  forAll('keepSame', (r) => ({ p: val(r), n: val(r) }), ({ p, n }) => {
    const out = keepSame(p, n)
    if (JSON.stringify(p) === JSON.stringify(n)) assert.equal(out, p)
    else assert.equal(out, n)
  })
  assert.equal(keepSame(null, 1 as unknown as null), 1)
  const o = { z: 1 }
  assert.equal(keepSame(o, null as unknown as typeof o), null)
})
