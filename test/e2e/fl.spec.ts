import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from './fixtures.ts'

test('relier FL Studio, puis envoyer une batterie par MIDI', async ({ b }) => {
  const dialog = b.page.getByRole('dialog'), sent = () => b.page.evaluate(() => ((window as unknown as { sent?: number[][] }).sent ?? []).map((m) => JSON.parse(String.fromCharCode(...m.slice(4, -1)))))
  await b.page.locator('.pill', { hasText: 'Batterie' }).first().click(); await b.button('Boom bap').click(); await b.button('Garder cette grille').click()
  await b.button('Remplir le pattern FL').click(); await expect(dialog).toBeVisible()
  await b.button('Installer le script').click(); await expect(dialog.getByText('introuvable')).toBeVisible()
  await mkdir(join(b.dir, 'Documents', 'Image-Line', 'FL Studio', 'Settings'), { recursive: true })
  await b.button('Installer le script').click(); await expect(dialog.getByText('Installé et à jour')).toBeVisible()
  await expect(b.button('Tester le lien')).toBeDisabled()
  // Le port apparaît pendant que la fenêtre est ouverte, comme quand on le crée dans loopMIDI.
  await b.page.evaluate(() => { const w = window as unknown as { flOut: unknown; sent: number[][] }; w.sent = []; w.flOut = [{ id: 'x', name: 'Bianca', state: 'connected', async open() {}, send: (m: number[]) => w.sent.push([...m]) }] })
  await expect(dialog.getByText('trouvé')).toBeVisible()
  await b.button('Tester le lien').click(); expect(await sent()).toEqual([{ ping: true }])
  await dialog.getByRole('button', { name: 'Fermer' }).click()
  await b.button('Remplir le pattern FL').click(); await expect(b.page.getByText('Envoyé dans le pattern')).toBeVisible()
  const p = (await sent())[1]
  expect([p.bpm, p.rows.Kick, p.rows.Charley]).toEqual([90, 'x.........x.....', 'x.x.x.x.x.x.x.x.'])
  await expect(b.page.locator('.device')).toContainText('Minilab3 MIDI')
  // Un accord : les notes vont dans le script du Piano roll, et FL est prié de l'ouvrir.
  await b.chord([57, 60, 64]); await b.button('Garder cette idée').click()
  await b.button('Envoyer au Piano roll').click(); await expect(b.page.getByText('Prêt : fais Ctrl+Alt+Y')).toBeVisible()
  expect((await sent())[2]).toEqual({ piano: true, bpm: 90 })
  expect(await readFile(join(b.dir, 'Documents', 'Image-Line', 'FL Studio', 'Settings', 'Piano roll scripts', 'Bianca.pyscript'), 'utf8')).toMatch(/\(57, 0, .*\n.*\(60, .*\n.*\(64, /)
})
