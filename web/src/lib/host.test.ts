import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forAll, gen } from './prop'
import { apiPathFor, hostBase, pageAtFor, type HostRef } from './host'

const HOSTS: (HostRef | null)[] = [null, { name: 'N100', url: 'http://10.126.126.7:7700/' }, { name: 'N 6000/x', url: 'http://10.126.126.5:7700/' }, { name: 'v6', url: 'http://[fd00::5]:7700/' }]
const PATHS = ['/api/ui/apps', '/api/events', '/api/layouts/desktop?x=1', '/w/system/overview', '/apps/system/', '/', '/apix', '/api']
const LOC = { hostname: '10.126.126.123', port: '7700', protocol: 'http:', origin: 'http://10.126.126.123:7700' }

test('apiPathFor: only /api/ paths move, under the host prefix, and the rest of the path is kept', () => {
  forAll('api', (r) => ({ h: gen.pick(HOSTS)(r), p: gen.pick(PATHS)(r) }), ({ h, p }) => {
    const out = apiPathFor(h, p)
    if (!h || !p.startsWith('/api/')) { assert.equal(out, p); return }
    assert.equal(out, hostBase(h) + p)
    assert.ok(out.startsWith('/h/'))
    const name = decodeURIComponent(out.slice(3, out.indexOf('/', 3)))
    assert.equal(name, h.name)
  })
})

test('pageAtFor: the page itself with no host, else that host\'s own address', () => {
  forAll('pageAt', (r) => gen.pick(HOSTS)(r), (h) => {
    const p = pageAtFor(h, LOC)
    if (!h) { assert.deepEqual(p, { ...LOC, secure: false }); return }
    const u = new URL(h.url)
    assert.equal(p.origin, u.origin)
    assert.equal(p.port, u.port)
    assert.ok(!p.hostname.includes('['))
    assert.equal(p.secure, false)
  })
})
