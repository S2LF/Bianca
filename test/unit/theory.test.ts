import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chordName, inScale, noteLabel, scaleChords, SCALES } from '../../src/renderer/src/theory.ts'

const scale = (id: string) => SCALES.find((s) => s.id === id)!
const names = (tonic: number, id: string) => scaleChords(tonic, scale(id)).map((c) => c.name)

test('les octaves suivent FL Studio : MIDI 60 est Do5', () => assert.equal(noteLabel(60), 'Do5 (C5)'))
test('accords de Do majeur, La mineur et La phrygien', () => {
  assert.deepEqual(names(0, 'majeur'), ['C', 'Dm', 'Em', 'F', 'G', 'Am', 'Bdim'])
  assert.deepEqual(names(9, 'mineur'), ['Am', 'Bdim', 'C', 'Dm', 'Em', 'F', 'G'])
  assert.deepEqual(names(9, 'phrygien'), ['Am', 'A♯', 'C', 'Dm', 'Edim', 'F', 'Gm'])
})
test('chaque gamme, dans chaque tonalité, donne 7 accords nommés', () => {
  for (const s of SCALES) for (let t = 0; t < 12; t++) assert.ok(scaleChords(t, s).every((c) => c.name && c.notes.length === 3), `${s.name} ${t}`)
})
test('en Do majeur, seules les touches blanches sont dans la gamme', () => {
  assert.deepEqual(Array.from({ length: 12 }, (_, n) => n).filter((n) => inScale(n, 0, scale('majeur'))), [0, 2, 4, 5, 7, 9, 11])
})
test('reconnaît les accords, renversés ou doublés', () => {
  for (const [notes, name] of [[[57, 60, 64], 'Am'], [[60, 64, 69], 'Am/C'], [[48, 60, 64, 67], 'C'], [[55, 59, 62, 65], 'G7'], [[60, 67], 'C5']] as [number[], string][]) assert.equal(chordName(notes)?.name, name)
  assert.equal(chordName([60]), null)
  assert.equal(chordName([60, 61, 62]), null)
})
