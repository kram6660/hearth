import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forAll, gen, type Rng } from './prop'
import { rehostUrl, selfNetOf, type PageAt, type SelfNet } from './selfnet'

const OWN = ['192.168.1.123', 'pve']
const OTHER_PAGE = ['10.126.126.123', '100.88.1.2', 'pve.example.net', '172.16.0.5']
const FOREIGN = ['192.168.1.1', '192.168.1.50', 'example.com', '10.0.0.9']
const self: SelfNet = { hosts: OWN, port: '7700' }

const link = (r: Rng, host: string): string => {
  const scheme = gen.pick(['http', 'https'] as const)(r)
  const port = gen.pick(['', ':8081', ':5244', ':8006', ':80'] as const)(r)
  const path = gen.pick(['/', '/a/b', '/x?y=1', '/p#h', '/q?z=%20#f'] as const)(r)
  return `${scheme}://${host}${port}${path}`
}

test('rehostUrl: a link to this machine follows the address the page came in on', () => {
  forAll('follow', (r) => ({ page: gen.pick(OTHER_PAGE)(r), url: link(r, gen.pick(OWN)(r)) }), ({ page, url }) => {
    const out = new URL(rehostUrl(url, { hostname: page, port: '7700', protocol: 'http:' }, self))
    const was = new URL(url)
    assert.equal(out.hostname, page)
    assert.equal(out.protocol, was.protocol)
    assert.equal(out.port, was.port)
    assert.equal(out.pathname + out.search + out.hash, was.pathname + was.search + was.hash)
  })
})

test('rehostUrl: everything else is left exactly as it was', () => {
  forAll('keep', (r) => {
    const kind = gen.int(0, 4)(r)
    const pageHost = kind === 0 ? gen.pick(OWN)(r) : kind === 1 ? gen.pick(['localhost', '127.0.0.1'] as const)(r) : gen.pick(OTHER_PAGE)(r)
    const port = kind === 2 ? gen.pick(['', '8443', '80'] as const)(r) : '7700'
    const url = kind === 3 ? link(r, gen.pick(FOREIGN)(r)) : kind === 4 ? gen.pick(['not a url', '/w/app/x', 'ftp://192.168.1.123/'] as const)(r) : link(r, gen.pick(OWN)(r))
    const page: PageAt = { hostname: pageHost, port, protocol: 'http:' }
    return { url, page, self: gen.bool()(r) ? self : null, kind }
  }, ({ url, page, self: s, kind }) => {
    if (s === null || kind <= 4) assert.equal(rehostUrl(url, page, s), url)
  })
})

test('rehostUrl: idempotent', () => {
  forAll('idem', (r) => ({ page: gen.pick([...OTHER_PAGE, ...OWN])(r), url: link(r, gen.pick([...OWN, ...FOREIGN])(r)) }), ({ page, url }) => {
    const p: PageAt = { hostname: page, port: '7700', protocol: 'http:' }
    const once = rehostUrl(url, p, self)
    assert.equal(rehostUrl(once, p, self), once)
  })
})

test('selfNetOf: hosts and port from Hearth LAN addresses', () => {
  assert.deepEqual(selfNetOf(['http://192.168.1.123:7700/', 'http://pve:7700/'], '[::]:7700'), { hosts: ['192.168.1.123', 'pve'], port: '7700' })
  assert.equal(selfNetOf([], '[::]:7700'), null)
  forAll('selfnet', (r) => gen.array(() => gen.pick(['http://192.168.1.123:7700/', 'http://pve:7700/', 'garbage', 'http://[fe80::1]:7700/'] as const)(r), 0, 5)(r), (addrs) => {
    const s = selfNetOf(addrs, '0.0.0.0:7700')
    if (!addrs.some((a) => a.startsWith('http'))) assert.equal(s, null)
    else { assert.equal(s?.port, '7700'); assert.ok(s?.hosts.every((h) => h === h.toLowerCase() && !h.startsWith('['))) }
  })
})
