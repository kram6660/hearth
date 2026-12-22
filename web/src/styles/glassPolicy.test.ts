import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forAll, gen, type Rng } from '../lib/prop'
import { CONTROL_MATERIAL, boxKey, restoreClasses, withoutGlassClasses, chooseWall, holdsFocus, movedHosts, optionsFor, sanitize, selectedIndex, type Role } from './glassPolicy'
import { DEFAULT_TUNE, FEELS, LOOKS, matchName, type GlassTune } from './glassTune'

const ROLES: Role[] = ['card', 'icon', 'bar', 'chip', 'panel', 'tabs', 'switch', 'slider']
const RANGES: Record<string, [number, number]> = {
  material: [0, 1], clarity: [0, 1], opacity: [0, 2], frost: [0, 2], shine: [0, 2], thickness: [0, 2], refraction: [0, 2],
  elasticity: [0, 2], stretch: [0, 2], follow: [0.35, 2], release: [0.35, 2], damping: [0.65, 1.5],
}

const anyTune = (r: Rng): GlassTune => ({
  material: gen.float(0, 1)(r), opacity: gen.float(0, 2)(r), clarity: gen.float(0, 1)(r), frost: gen.float(0, 2)(r),
  reflection: gen.pick(['crystal', 'soft', 'subtle'] as const)(r), shine: gen.float(0, 2)(r), thickness: gen.float(0, 2)(r),
  refraction: gen.float(0, 2)(r), elasticity: gen.float(0, 2)(r), stretch: gen.float(0, 2)(r), follow: gen.float(0.35, 2)(r),
  damping: gen.float(0.65, 1.5)(r), release: gen.float(0.35, 2)(r), glint: gen.bool()(r), ambient: gen.bool()(r),
  contentMotion: gen.pick(['auto', 'follow', 'subtle', 'fixed'] as const)(r), quality: gen.pick(['auto', 'high', 'standard'] as const)(r),
  panelFrost: gen.float(0, 1)(r),
})

// Bug (291/293): a host moved by transform kept the wallpaper of its old place.
test('movedHosts: a host resamples exactly when its box changed since the last frame', () => {
  forAll('moved', (r) => gen.array(() => [gen.int(0, 5)(r), gen.int(0, 3)(r)] as [number, number], 1, 60)(r), (frames) => {
    const last = new Map<number, string>()
    const truth = new Map<number, string>()
    for (const [host, pos] of frames) {
      const key = boxKey({ left: pos * 10, top: 0, width: 50, height: 50 })
      const moved = movedHosts(last, [[host, key]])
      const expect = truth.has(host) && truth.get(host) !== key
      assert.equal(moved.includes(host), expect)
      truth.set(host, key)
    }
  })
})

test('boxKey: sub-half-pixel jitter is not a move, a real move always is', () => {
  forAll('jitter', (r) => ({ x: gen.float(-2000, 2000)(r), y: gen.float(-2000, 2000)(r), d: gen.float(0, 0.2)(r), m: gen.float(1, 500)(r) }), ({ x, y, d, m }) => {
    const a = { left: Math.round(x * 2) / 2, top: Math.round(y * 2) / 2, width: 120, height: 80 }
    assert.equal(boxKey(a), boxKey({ ...a, left: a.left + d, top: a.top - d }))
    assert.notEqual(boxKey(a), boxKey({ ...a, left: a.left + m }))
  })
})

// Bug (291): clicking a tile focused it and froze its content-follow motion.
test('holdsFocus: pointer focus on the host never freezes content; a focused field always does', () => {
  forAll('focus', (r) => ({ host: gen.bool()(r), field: gen.bool()(r), keyboardInside: gen.bool()(r) }), (s) => {
    const held = holdsFocus(s)
    if (s.field) assert.equal(held, true)
    if (!s.field && !s.keyboardInside) assert.equal(held, false)
    assert.equal(holdsFocus({ ...s, host: !s.host }), held)
  })
})

test('selectedIndex: the first item whose ARIA state says selected, or -1', () => {
  const state = (r: Rng) => gen.pick([null, 'true', 'false'] as const)(r)
  forAll('selected', (r) => gen.array(() => ({ checked: state(r), pressed: state(r), selected: state(r), current: gen.pick([null, 'false', 'page', 'true'] as const)(r) }), 0, 8)(r), (items) => {
    const i = selectedIndex(items)
    const on = (x: (typeof items)[number]) => x.checked === 'true' || x.pressed === 'true' || x.selected === 'true' || (x.current != null && x.current !== 'false')
    if (i === -1) assert.ok(!items.some(on))
    else {
      assert.ok(on(items[i]))
      assert.ok(!items.slice(0, i).some(on))
    }
  })
})

test('optionsFor: every role stays inside the engine ranges for any tuning', () => {
  forAll('ranges', (r) => ({ t: anyTune(r), role: gen.pick(ROLES)(r) }), ({ t, role }) => {
    const o = optionsFor(role, t)
    for (const [k, [lo, hi]] of Object.entries(RANGES)) {
      if (k in o) {
        const v = o[k] as number
        assert.ok(Number.isFinite(v) && v >= lo && v <= hi, `${k}=${v}`)
      }
    }
  })
})

test('optionsFor: controls keep GlassStudio materials, surfaces follow the tuning', () => {
  forAll('materials', anyTune, (t) => {
    for (const role of ['chip', 'tabs', 'switch', 'slider'] as const) assert.equal(optionsFor(role, t).material, CONTROL_MATERIAL[role])
    for (const role of ['card', 'icon', 'bar'] as const) assert.equal(optionsFor(role, t).material, t.material)
    assert.ok((optionsFor('panel', t).material as number) >= t.material - 1e-9)
  })
})

test('optionsFor: content motion auto picks the role default, anything else is kept', () => {
  forAll('motion', anyTune, (t) => {
    const icon = optionsFor('icon', t).contentMotion
    const card = optionsFor('card', t).contentMotion
    if (t.contentMotion === 'auto') { assert.equal(icon, 'follow'); assert.equal(card, 'subtle') }
    else { assert.equal(icon, t.contentMotion); assert.equal(card, t.contentMotion) }
  })
})

test('sanitize: wild numbers become finite and in range; other keys are untouched', () => {
  forAll('sanitize', (r) => Object.fromEntries([...Object.keys(RANGES).map((k) => [k, gen.wild()(r)]), ['label', 'x']]), (o) => {
    const s = sanitize(o)
    for (const [k, [lo, hi]] of Object.entries(RANGES)) {
      const v = s[k] as number
      assert.ok(Number.isFinite(v) && v >= lo && v <= hi)
    }
    assert.equal(s.label, 'x')
  })
})

test('chooseWall: readable source wins, a visible one is still shown, else the server', () => {
  forAll('wall', (r) => [gen.bool()(r), gen.bool()(r), gen.bool()(r)] as const, ([has, readable, visible]) => {
    const w = chooseWall(has, readable, visible)
    if (!has) assert.equal(w, 'server')
    else if (readable) assert.equal(w, 'source-readable')
    else assert.equal(w, visible ? 'source-visible' : 'server')
  })
})

test('presets: applying a look or a feel makes it the matched one', () => {
  for (const [name, v] of LOOKS) assert.equal(matchName({ ...DEFAULT_TUNE, ...v }, LOOKS), name)
  for (const [name, v] of FEELS) assert.equal(matchName({ ...DEFAULT_TUNE, ...v }, FEELS), name)
})

const ENGINE = ['qg-host', 'qg-surface', 'qg-button', 'qg-tabs', 'qg-relative', 'qg-paused', 'qg-rendered', 'qg-lite', 'qg-pressed', 'qg-lifted', 'qg-bare'] as const
const OWN = ['t', 'icon', 'wgt', 'sel', 'on', 'off', 'pn-seg'] as const

// Bug (296→297): the class keeper restored qg-paused, so a host mounted off
// screen (a segmented control lower in a settings page) never resumed and
// fell back to the flat "layered" look with no selection pill.
test('restoreClasses: engine toggles of state classes are never undone', () => {
  forAll('engine-toggle', (r) => ({ own: gen.array(gen.pick(OWN), 0, 4)(r), eng: gen.array(gen.pick(ENGINE), 0, 6)(r), flip: gen.pick(ENGINE.filter((c) => c !== 'qg-host'))(r) }), ({ own, eng, flip }) => {
    const before = [...new Set([...own, 'qg-host', ...eng])]
    const after = before.includes(flip) ? before.filter((c) => c !== flip) : [...before, flip]
    assert.deepEqual(restoreClasses(before.join(' '), after.join(' ')), [])
  })
})

test('restoreClasses: a React className rewrite gets exactly the lost qg classes back', () => {
  forAll('react-rewrite', (r) => ({ own: gen.array(gen.pick(OWN), 0, 4)(r), eng: gen.array(gen.pick(ENGINE), 0, 6)(r), next: gen.array(gen.pick(OWN), 0, 4)(r) }), ({ own, eng, next }) => {
    const before = [...new Set([...own, 'qg-host', ...eng])]
    const back = restoreClasses(before.join(' '), next.join(' '))
    assert.deepEqual(new Set(back), new Set(before.filter((c) => c.startsWith('qg-'))))
  })
  assert.deepEqual(restoreClasses(null, 't icon'), [])
})

// Bug: the drag ghost was a clone that still carried the engine's classes and
// dead lens layers, so only the glyph floated, with no glass.
test('withoutGlassClasses: drops every qg class, keeps the rest in order, idempotent', () => {
  forAll('strip', (r) => gen.array((rr: Rng) => (gen.bool()(rr) ? gen.pick(ENGINE)(rr) : gen.pick(OWN)(rr)), 0, 10)(r), (cls) => {
    const out = withoutGlassClasses(cls.join('  '))
    assert.ok(!out.split(' ').some((c) => c.startsWith('qg-')))
    assert.deepEqual(out.split(' ').filter(Boolean), cls.filter((c) => !c.startsWith('qg-')))
    assert.equal(withoutGlassClasses(out), out)
  })
})
