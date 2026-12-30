import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Store } from '../../src/main/store.ts'
import { GRIDS, soundOnly } from '../../src/shared/drums.ts'
import { barsOf, loopNotes } from '../../src/shared/loop.ts'
import { toMidi } from '../../src/shared/midi-file.ts'
import type { Idea } from '../../src/shared/types.ts'
import { readMidi } from '../read-midi.ts'

const idea = (p: Partial<Idea> = {}): Idea => ({ id: '1', name: 'Été', mood: '', kind: 'Mélodie', key: '', bpm: 120, fav: false, createdAt: '', notes: [], ...p })

const n = (n: number, t: number, d: number, v = 90) => ({ n, v, t, d })
const house = GRIDS.find((g) => g.name === 'House')!

test('un .mid relu redonne les mêmes notes, le tempo et le nom', () => {
  const m = readMidi(toMidi([idea({ bpm: 90, notes: [n(60, 0, 500, 100), n(64, 667, 1333, 70)] })]))
  assert.equal(Math.round(m.bpm), 90); assert.equal(m.tracks[0].name, 'Piano - Été')
  assert.deepEqual(m.tracks[0].notes.map((x) => [x.n, x.v, Math.round(x.beat * 100) / 100, Math.round(x.length * 100) / 100]), [[60, 100, 0, 0.75], [64, 70, 1, 2]])
})
test('une note répétée sans pause reste en deux notes', () => {
  assert.equal(readMidi(toMidi([idea({ notes: [n(60, 0, 500), n(60, 500, 500)] })])).tracks[0].notes.length, 2)
})
test('le fichier annonce piano ou batterie', () => {
  const piano = readMidi(toMidi([idea({ notes: [n(60, 0, 500)] })])).tracks[0], drums = readMidi(toMidi([idea({ kind: 'Batterie', grid: house.grid })])).tracks[0]
  assert.deepEqual([piano.program, piano.notes[0].ch], [{ 1: 0 }, 1])
  assert.deepEqual([drums.program, drums.name], [{ 10: 0 }, 'Batterie - Été'])
  assert.ok(drums.notes.every((x) => x.ch === 10))
  assert.deepEqual(drums.notes.filter((x) => x.n === 36).map((x) => x.beat), [0, 1, 2, 3])
})
test('un son seul sort sur Do5, sans les autres', () => {
  const t = readMidi(toMidi([soundOnly(idea({ kind: 'Batterie', bpm: 124, grid: house.grid }), 0)])).tracks[0]
  assert.deepEqual([t.name, t.program], ['Batterie - Kick', {}])
  assert.deepEqual(t.notes.map((x) => [x.n, x.ch, x.beat, x.length]), [0, 1, 2, 3].map((k) => [60, 1, k, 0.25]))
})
test('un ensemble donne une piste par idée, la batterie couvrant toute la longueur', () => {
  const chords = idea({ bpm: 120, notes: [n(57, 0, 1900), n(53, 2000, 1900), n(55, 4000, 1900)] })
  const m = readMidi(toMidi([chords, idea({ kind: 'Batterie', bpm: 124, grid: house.grid })], 100))
  assert.equal(Math.round(m.bpm), 100); assert.equal(m.tracks.length, 2)
  assert.deepEqual(m.tracks[0].notes.map((x) => x.beat), [0, 4, 8])
  assert.deepEqual(m.tracks[1].notes.filter((x) => x.n === 36).map((x) => x.beat), Array.from({ length: 12 }, (_, i) => i))
})
test('la longueur en mesures ignore un petit dépassement', () => {
  assert.equal(barsOf(idea({ notes: [n(60, 0, 2100)] })), 1)
  assert.equal(barsOf(idea({ notes: [n(60, 0, 2500)] })), 2)
  assert.equal(barsOf(idea({ notes: [n(60, 1990, 20)] })), 1)
  assert.equal(barsOf(idea({ notes: [n(60, 2000, 20)] })), 2)
  assert.deepEqual(loopNotes(idea({ notes: [n(60, 562.5, 250)] })).notes[0], { step: 4, frac: 0.5, length: 2, n: 60, v: 90 })
})
test('un fichier d’idées illisible est conservé et la copie rechargée', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bianca-')), s = new Store(dir)
  assert.deepEqual((await s.load()).ideas, [])
  await s.saveIdeas([idea()]); await s.saveIdeas([idea(), idea({ id: '2' })])
  await writeFile(join(dir, 'ideas.json'), '{cassé')
  const r = await s.load()
  assert.equal(r.ideas.length, 1); assert.ok(r.warning)
  const kept = (await readdir(dir)).find((f) => f.startsWith('ideas.illisible-'))
  assert.equal(await readFile(join(dir, kept!), 'utf8'), '{cassé')
})
test('des sauvegardes lancées ensemble gardent la dernière', async () => {
  const s = new Store(await mkdtemp(join(tmpdir(), 'bianca-')))
  await Promise.all(Array.from({ length: 20 }, (_, i) => s.saveIdeas(Array.from({ length: i + 1 }, (_, k) => idea({ id: String(k) })))))
  assert.equal((await s.load()).ideas.length, 20)
})
test('tous les échantillons du piano sont présents', async () => {
  const files = new Set(await readdir(new URL('../../src/renderer/src/piano', import.meta.url)))
  for (let n = 30; n <= 99; n += 3) assert.ok(files.has(`${n}.ogg`), `${n}.ogg`)
})
