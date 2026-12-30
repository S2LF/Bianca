import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Capture, guessKind } from '../../src/renderer/src/capture.ts'
import { layout } from '../../src/renderer/src/roll-layout.ts'

const note = (t: number, n: number, d = 300) => ({ n, v: 90, t, d })

test('garde les débuts et les durées, même note encore tenue', () => {
  const c = new Capture()
  c.on(60, 90, 1000, null, 90); c.off(60, 1400); c.on(62, 90, 1500, null, 90)
  assert.deepEqual(c.snapshot(1800), [note(0, 60, 400), note(500, 62, 300)])
})
test('un silence de plus de 5 s commence une nouvelle phrase, une note tenue non', () => {
  const c = new Capture()
  c.on(60, 90, 0, null, 90); c.off(60, 500); c.on(62, 90, 5400, null, 90); assert.equal(c.notes.length, 2)
  c.on(64, 90, 20_000, null, 90); assert.equal(c.notes.length, 3, 'le Ré est toujours tenu')
  c.off(62, 20_100); c.off(64, 20_100); c.on(65, 90, 26_000, null, 90); assert.equal(c.notes.length, 1)
})
test('avec le métronome, la phrase est calée sur la mesure', () => {
  const c = new Capture()
  c.on(60, 90, 1000 + 2000 + 500, 1000, 120)
  assert.equal(c.notes[0].t, 500)
  const early = new Capture()
  early.on(60, 90, 1000 + 2000 - 30, 1000, 120)
  assert.equal(early.notes[0].t, 0, 'jouée juste avant le temps 1, elle compte pour le temps 1')
})
test('effacer vide tout, même touches enfoncées', () => {
  const c = new Capture()
  for (const n of [57, 60, 64]) c.on(n, 90, 0, null, 90)
  c.clear()
  for (const n of [57, 60, 64]) c.off(n, 500)
  assert.equal(c.notes.length, 0); assert.equal(c.alive(600), false); assert.deepEqual(c.snapshot(600), [])
})
test('une phrase remplacée ou effacée se retrouve, une phrase gardée non', () => {
  const c = new Capture(), play = (n: number, t: number) => { c.on(n, 90, t, null, 90); c.off(n, t + 100) }
  play(60, 0); play(62, 10_000); c.clear(); play(64, 20_000)
  const seen = [0, 1, 2, 3].map(() => { c.previous(); return c.notes[0].n })
  assert.deepEqual(seen, [62, 60, 64, 62], 'on fait le tour sans rien perdre')
  const k = new Capture()
  k.on(60, 90, 0, null, 90); k.off(60, 100); k.clear(true)
  assert.equal(k.hasPrevious, false)
})
test('après une phrase terminée, la note suivante en commence une autre', () => {
  const c = new Capture()
  c.on(60, 90, 0, null, 90); c.close(500)
  assert.equal(c.alive(600), false); assert.equal(c.notes[0].d, 500)
  c.on(62, 90, 700, null, 90); assert.deepEqual(c.notes.map((x) => [x.n, x.t]), [[62, 0]])
})
test('changer de tempo : au métronome la note reste sur son temps, sans métronome elle ne bouge pas', () => {
  const beat3 = (loop: number | null) => { const c = new Capture(); c.on(60, 90, 0, loop, 120); c.off(60, 400); c.on(64, 90, 1000, loop, 120); c.off(64, 1500); c.retime(120, 60, 2000); return c.notes[1] }
  assert.deepEqual([beat3(0).t, beat3(0).d], [2000, 1000])
  assert.deepEqual([beat3(null).t, beat3(null).d], [1000, 500])
})
test('ôter la dernière puis relâcher ne casse rien', () => {
  const c = new Capture()
  c.on(60, 90, 0, null, 90); c.on(62, 90, 100, null, 90); c.removeLast(); c.off(62, 300); c.off(60, 400)
  assert.deepEqual(c.snapshot(500), [note(0, 60, 400)])
})
test('distingue accords et mélodie', () => {
  assert.equal(guessKind([note(0, 57), note(5, 60), note(9, 64)]), 'Accords')
  assert.equal(guessKind([note(0, 57), note(300, 60), note(600, 64)]), 'Mélodie')
})
test('pendant le jeu, il reste toujours au moins une mesure devant', () => {
  const bar = 2000 // 120 BPM
  for (let t = 0; t < 40 * bar; t += 137) {
    const l = layout([note(0, 60), note(Math.max(0, t - 500), 72, 500), note(100, 90, 90_000)], 120, t)
    assert.equal(l.count, 4)
    assert.ok((1 - l.head!) * l.count >= 1, `à ${t} ms`)
    for (const b of l.bars) assert.ok(b.x >= 0 && b.x + b.w <= 1.004 && b.y >= 0 && b.y <= 1, JSON.stringify(b))
  }
})
test('phrase finie : on la voit en entier, sans trait de lecture', () => {
  const l = layout([note(0, 60), note(11_000, 62, 900)], 120, null)
  assert.deepEqual([l.from, l.count, l.head, l.bars.length], [0, 6, null, 2])
  assert.deepEqual([layout([note(0, 60)], 120, null).count, layout([], 90, null).bars.length], [4, 0])
})
