import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readMidi } from '../read-midi.ts'
import { expect, test, type Bianca } from './fixtures.ts'

/** Garde un accord et une grille de batterie, puis passe à 200 BPM pour aller vite. */
async function prepare(b: Bianca): Promise<void> {
  const bpm = b.page.getByLabel('Tempo')
  await bpm.fill('200'); await bpm.press('Enter')
  await b.chord([57, 60, 64], 300); await b.button('Garder cette idée').click()
  await b.page.locator('.pill', { hasText: 'Batterie' }).first().click(); await b.button('House').click()
  await bpm.fill('200'); await bpm.press('Enter')
  await b.button('Garder cette grille').click(); await b.button('Vider').click()
}
const card = (b: Bianca, name: string) => b.page.locator('article', { has: b.page.locator(`input[value="${name}"]`) })

test('un accord et une batterie gardés tournent ensemble, au même instant', async ({ b }) => {
  await prepare(b)
  await b.page.evaluate(() => {
    const w = window as unknown as { chords: number[]; kicks: number[] }
    w.chords = []; w.kicks = []
    const s = AudioBufferSourceNode.prototype.start, o = OscillatorNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...a) { if ((this.buffer?.duration ?? 0) > 1.5) w.chords.push(a[0] ?? 0); return s.apply(this, a as []) }
    OscillatorNode.prototype.start = function (...a) { w.kicks.push(a[0] ?? 0); return o.apply(this, a) }
  })
  await card(b, 'Batterie 1').getByLabel('En boucle').click()
  await b.page.waitForTimeout(500) // l'accord est lancé en plein milieu d'une mesure
  await card(b, 'Accords 1').getByLabel('En boucle').click()
  await b.page.waitForTimeout(4200)
  const { chords, kicks } = await b.page.evaluate(() => { const w = window as unknown as { chords: number[]; kicks: number[] }; return { chords: w.chords, kicks: w.kicks } })
  const first = chords.filter((_, i) => i % 3 === 0)
  expect(first.length).toBeGreaterThanOrEqual(3)
  for (const t of first) expect(Math.min(...kicks.map((k) => Math.abs(k - t))), 'accord sur un kick').toBeLessThan(0.002)
  for (let i = 1; i < first.length; i++) expect(first[i] - first[i - 1], 'une fois par mesure').toBeCloseTo(1.2, 2)
  expect((first[0] - kicks[0]) / 1.2 - Math.round((first[0] - kicks[0]) / 1.2), 'entre sur le temps 1').toBeCloseTo(0, 2)
  await b.button('Arrêter').last().click()
  await expect(b.page.locator('.stack')).toHaveCount(0)
  await expect(b.page.locator('.dots .lit')).toHaveCount(0)
})

test('l’ensemble s’exporte en deux pistes, piano et batterie', async ({ b }) => {
  const file = join(b.dir, 'ensemble.mid')
  await b.app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, file)
  await prepare(b)
  await card(b, 'Accords 1').getByLabel('En boucle').click(); await card(b, 'Batterie 1').getByLabel('En boucle').click()
  await b.button('Ensemble vers FL').click(); await expect(b.page.getByText('Enregistré :')).toBeVisible()
  const m = readMidi(await readFile(file))
  expect(m.tracks.map((t) => [t.name, t.notes[0].ch]).sort()).toEqual([['Batterie - Batterie 1', 10], ['Piano - Accords 1', 1]])
})

test('une seule batterie à la fois, et supprimer une idée l’arrête', async ({ b }) => {
  await prepare(b)
  await b.button('Boom bap').click(); await b.button('Garder cette grille').click()
  await card(b, 'Batterie 1').getByLabel('En boucle').click(); await card(b, 'Batterie 2').getByLabel('En boucle').click()
  await expect(b.page.locator('.loop[aria-pressed=true]')).toHaveCount(1)
  await b.button('Lancer la batterie').click(); await expect(b.page.locator('.loop[aria-pressed=true]')).toHaveCount(0)
  await b.button('Arrêter la boucle').click()
  await card(b, 'Batterie 2').getByLabel('En boucle').click(); await card(b, 'Batterie 2').getByLabel('Supprimer').click()
  await expect(b.page.locator('.dots .lit')).toHaveCount(0); await expect(b.page.locator('.stack')).toHaveCount(0)
})

test('avec le métronome, une mesure d’avance reste visible', async ({ b }) => {
  await b.button('Métronome').click()
  const ahead = async (): Promise<number> => Number(await b.live.getAttribute('data-ahead'))
  await b.page.waitForTimeout(300); expect(await ahead(), 'avant de jouer').toBeGreaterThanOrEqual(3)
  await b.on(60)
  for (let i = 0; i < 12; i++) { await b.page.waitForTimeout(700); expect(await ahead()).toBeGreaterThanOrEqual(1) }
  await b.off(60)
})
