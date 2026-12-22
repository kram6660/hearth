import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forAll, gen } from './prop'
import { apiPathFor, hostBase, pageAtFor, pageLevel, type HostRef } from './host'

const HOSTS: (HostRef | null)[] = [null, { name: 'N100', url: 'http://10.126.126.7:7700/' }, { name: 'N 6000/x', url: 'http://10.126.126.5:7700/' }, { name: 'v6', url: 'http://[fd00::5]:7700/' }]
const PATHS = ['/api/theme', '/api/palettes/x', '/api/wallpaper/source', '/api/themes', '/api/ui/apps', '/api/events', '/api/layouts/desktop?x=1', '/w/system/overview', '/apps/system/', '/', '/apix', '/api']
const LOC = { hostname: '10.126.126.123', port: '7700', protocol: 'http:', origin: 'http://10.126.126.123:7700' }

test('apiPathFor: only /api/ paths move, under the host prefix, and the rest of the path is kept', () => {
  forAll('api', (r) => ({ h: gen.pick(HOSTS)(r), p: gen.pick(PATHS)(r) }), ({ h, p }) => {
    const out = apiPathFor(h, p)
    if (!h || !p.startsWith('/api/') || pageLevel(p)) { assert.equal(out, p); return }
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

test('pageLevel: the page\'s look stays on the page\'s host, everything else of /api/ follows the shown host', () => {
  for (const p of ['/api/theme', '/api/theme?x=1', '/api/palettes/abc', '/api/wallpaper', '/api/wallpaper/source']) assert.equal(pageLevel(p), true, p)
  for (const p of ['/api/themes', '/api/ui/apps', '/api/layouts/desktop-vertical', '/api/settings', '/api/events', '/api/themex/1']) assert.equal(pageLevel(p), false, p)
  forAll('pageLevel', (r) => ({ h: gen.pick(HOSTS)(r), p: gen.pick(['/api/theme', '/api/palettes/q', '/api/wallpaper'])(r) }), ({ h, p }) => {
    assert.equal(apiPathFor(h, p), p)
  })
})
