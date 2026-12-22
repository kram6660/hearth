import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forAll, gen } from './prop'
import { etLatencyTone, etRoute, etSummary, type EtPeer, type EtState } from './easytier'

test('etLatencyTone: monotone in latency, none for anything not a latency', () => {
  const order = { good: 0, fair: 1, poor: 2 } as const
  forAll('tone', (r) => ({ a: gen.wild()(r), b: gen.wild()(r) }), ({ a, b }) => {
    const ta = etLatencyTone(a), tb = etLatencyTone(b)
    if (!Number.isFinite(a) || a < 0) assert.equal(ta, 'none')
    if (ta !== 'none' && tb !== 'none' && a <= b) assert.ok(order[ta] <= order[tb])
  })
  assert.equal(etLatencyTone(null), 'none')
})

test('etRoute: local, P2P, or relay with its hop count and next hop', () => {
  assert.equal(etRoute({ local: true, cost: 'Local' }), '本机')
  assert.equal(etRoute({ local: false, cost: 'p2p' }), 'P2P')
  assert.equal(etRoute({ local: false, cost: 'relay(2)', next_hop: 'jdc-router' }), '中继 · 2 跳 · 经 jdc-router')
  forAll('route', (r) => ({ n: gen.int(1, 9)(r), hop: gen.pick(['', 'x', 'pve'])(r) }), ({ n, hop }) => {
    const s = etRoute({ local: false, cost: `relay(${n})`, next_hop: hop || undefined })
    assert.ok(s.startsWith('中继') && s.includes(`${n} 跳`))
    assert.equal(s.includes('经'), hop !== '')
  })
})

test('etSummary: counts every device but this one', () => {
  forAll('sum', (r) => gen.array(gen.bool(), 0, 12)(r), (locals) => {
    const peers = locals.map((l, i) => ({ id: String(i), hostname: 'h' + i, local: l, cost: l ? 'Local' : 'p2p' }) as EtPeer)
    const st: EtState = { available: true, peers, at: 0 }
    assert.equal(etSummary(st).online, locals.filter((l) => !l).length)
  })
  assert.equal(etSummary(null).state, 'loading')
  assert.equal(etSummary({ available: false, peers: [], at: 0, error: 'x' }).state, 'down')
})
