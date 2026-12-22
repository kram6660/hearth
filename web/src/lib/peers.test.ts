import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forAll, gen, type Rng } from './prop'
import { hostTabs, statusOf, tabTarget, type Peer, type PeerStatus } from './peers'

const HOSTS = ['http://10.126.126.123:7700/', 'http://10.126.126.7:7700/', 'http://10.126.126.5:7700/', 'http://192.168.1.123:7700/']
const peersGen = (r: Rng): Peer[] => {
  const n = gen.int(0, 4)(r)
  return HOSTS.slice(0, n).map((url, i) => ({ name: `H${i}`, url }))
}
const statusGen = (r: Rng): Record<string, PeerStatus> => Object.fromEntries(HOSTS.filter(() => gen.bool()(r)).map((u) => [u, gen.pick(['online', 'offline', 'checking'] as const)(r)]))

test('hostTabs: at most one current tab, which is never disabled; others disabled exactly when offline', () => {
  forAll('tabs', (r) => ({ peers: peersGen(r), self: gen.int(-2, 5)(r), origin: gen.pick([...HOSTS.map((h) => h.slice(0, -1)), 'http://x:1'])(r), status: statusGen(r), active: gen.pick([null, 'H0', 'H2', 'nope'] as const)(r) }), ({ peers, self, origin, status, active }) => {
    const tabs = hostTabs(peers, self, origin, status, active)
    if (peers.length < 2) { assert.equal(tabs.length, 0); return }
    assert.deepEqual(tabs.map((t) => t.url), peers.map((p) => p.url))
    const cur = tabs.filter((t) => t.current)
    assert.ok(cur.length <= 1)
    for (const t of tabs) {
      if (t.current) assert.equal(t.disabled, false)
      else assert.equal(t.disabled, status[t.url] === 'offline')
    }
    const ai = active === null ? -1 : peers.findIndex((p) => p.name === active)
    if (ai >= 0) assert.equal(tabs[ai].current, true)
    else if (self >= 0 && self < peers.length) assert.equal(tabs[self].current, true)
    else {
      const byOrigin = peers.findIndex((p) => p.url.slice(0, -1) === origin)
      assert.equal(cur.length, byOrigin >= 0 ? 1 : 0)
    }
  })
})

test('tabTarget: same path, query and hash on the other host', () => {
  forAll('target', (r) => ({ host: gen.pick(HOSTS)(r), path: gen.pick(['/', '/apps/system/', '/x/y'] as const)(r), search: gen.pick(['', '?a=1'] as const)(r), hash: gen.pick(['', '#h'] as const)(r) }), ({ host, path, search, hash }) => {
    const u = new URL(tabTarget(host, { pathname: path, search, hash }))
    assert.equal(u.origin, new URL(host).origin)
    assert.equal(u.pathname + u.search + u.hash, path + search + hash)
  })
})

test('statusOf: online, offline, or checking when the server said nothing', () => {
  forAll('status', (r) => peersGen(r).map((p) => ({ ...p, online: gen.pick([true, false, undefined] as const)(r) })), (peers) => {
    const s = statusOf(peers)
    for (const p of peers) assert.equal(s[p.url], p.online === undefined ? 'checking' : p.online ? 'online' : 'offline')
  })
})
