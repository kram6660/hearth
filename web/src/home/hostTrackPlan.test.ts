import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forAll, gen } from '../lib/prop'
import { trackPlan } from './hostTrackPlan'

const peers = [
  { name: 'N3150', url: 'http://a', online: true },
  { name: 'N100', url: 'http://b', online: true },
  { name: 'N6000', url: 'http://c', online: true },
]

test('trackPlan: shown pane at 0, others a width apart in tab order', () => {
  const p = trackPlan(peers, 1, 'N6000')!
  assert.deepEqual(p.panes.map((x) => [x.name, x.offset, x.current, x.self]), [['N3150', -2, false, false], ['N100', -1, false, true], ['N6000', 0, true, false]])
  assert.equal(trackPlan(peers, 1, '')!.panes.find((x) => x.current)!.name, 'N100')
})

test('trackPlan: one host, unknown shown host, or bad self: no track', () => {
  assert.equal(trackPlan(peers.slice(0, 1), 0, ''), null)
  assert.equal(trackPlan(peers, 1, 'gone'), null)
  assert.equal(trackPlan(peers, 5, ''), null)
})

test('trackPlan: offline hosts drop out unless shown or self', () => {
  const off = peers.map((p) => ({ ...p, online: false }))
  assert.deepEqual(trackPlan(off, 1, 'N6000')!.panes.map((x) => x.name), ['N100', 'N6000'])
})

test('trackPlan (property): exactly one current pane, offsets strictly increase, current at 0', () => {
  forAll('track', (r) => { const n = gen.int(2, 6)(r); return { on: Array.from({ length: n }, () => r() < 0.5), s: gen.int(0, 9)(r), c: gen.int(0, 9)(r) } }, ({ on, s, c }) => {
    const ps = on.map((o, i) => ({ name: 'h' + i, url: 'u' + i, online: o }))
    const self = s % ps.length
    const ci = c % ps.length
    const plan = trackPlan(ps, self, ci === self ? '' : ps[ci].name)!
    assert.equal(plan.panes.filter((x) => x.current).length, 1)
    assert.equal(plan.panes.find((x) => x.current)!.offset, 0)
    for (let i = 1; i < plan.panes.length; i++) assert.ok(plan.panes[i].offset > plan.panes[i - 1].offset)
  })
})
