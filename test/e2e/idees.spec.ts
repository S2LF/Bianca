import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readMidi } from '../read-midi.ts'
import { expect, test } from './fixtures.ts'

test('garder, renommer, classer, puis tout retrouver après un redémarrage', async ({ b }) => {
  await b.play([57, 60, 64]); await b.button('Garder cette idée').click()
  await b.chord([57, 60, 64]); await b.button('Garder cette idée').click()
  await b.page.getByLabel('Nom de l’idée').first().fill('Nappe du soir'); await b.page.keyboard.press('Enter')
  await b.page.getByLabel('Ambiance').first().selectOption('Sombre')
  await b.page.getByLabel('Favori').first().click()
  await b.restart()
  await expect(b.page.locator('article')).toHaveCount(2)
  const [a, m] = await b.saved()
  expect([a.name, a.kind, a.mood, a.fav]).toEqual(['Nappe du soir', 'Accords', 'Sombre', true])
  expect([m.kind, m.notes.map((x) => x.n)]).toEqual(['Mélodie', [57, 60, 64]])
  await b.page.getByLabel('Chercher une idée').fill('sombre nappe'); await expect(b.page.locator('article')).toHaveCount(1)
  await b.page.getByLabel('Chercher une idée').fill('introuvable'); await expect(b.page.getByText('Aucune idée ne correspond.')).toBeVisible()
})

test('supprimer se rattrape avec Annuler', async ({ b }) => {
  for (const n of [60, 62, 64]) { await b.play([n]); await b.button('Garder cette idée').click() }
  const before = (await b.saved()).map((x) => x.id)
  await b.button('Supprimer').nth(1).click(); await expect(b.page.locator('article')).toHaveCount(2)
  await b.button('Annuler').click(); await expect(b.page.locator('article')).toHaveCount(3)
  await expect.poll(async () => (await b.saved()).map((x) => x.id)).toEqual(before)
})

test('le .mid exporté contient ce qui a été joué', async ({ b }) => {
  const file = join(b.dir, 'export.mid')
  await b.app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, file)
  await b.play([57, 58, 60]); await b.button('Garder cette idée').click()
  await b.button('Piano vers FL').click()
  await expect(b.page.getByText('Enregistré :')).toBeVisible()
  const m = readMidi(await readFile(file))
  expect(Math.round(m.bpm)).toBe(90); expect(m.tracks[0].notes.map((x) => x.n)).toEqual([57, 58, 60])
})

test('une grille de batterie se garde et se rouvre à l’identique', async ({ b }) => {
  await b.button('Batterie').first().click(); await b.button('House').click()
  await b.button('Garder cette grille').click(); await b.button('Vider').click()
  await expect(b.page.locator('.step.on')).toHaveCount(0)
  await b.button('Ouvrir dans la batterie').click()
  await expect(b.page.locator('.step.on')).toHaveCount(10)
  await expect(b.page.getByLabel('Tempo')).toHaveValue('124')
  // Chaque son utilisé se glisse à part ; les autres ne sont pas proposés.
  await expect(b.page.locator('.sounds button')).toHaveText(['Kick', 'Clap', 'Charley ouverte'])
  const file = join(b.dir, 'kick.mid')
  await b.app.evaluate(({ dialog }, filePath) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath }) }, file)
  await b.page.locator('.sounds button').first().click()
  await expect(b.page.getByText('Enregistré :')).toBeVisible()
  expect(readMidi(await readFile(file)).tracks[0].notes.map((x) => x.n)).toEqual([60, 60, 60, 60])
})
