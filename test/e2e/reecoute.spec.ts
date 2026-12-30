import type { Bianca } from './fixtures.ts'
import { expect, test } from './fixtures.ts'

const mode = (b: Bianca) => b.live.getAttribute('data-mode')
const notes = (b: Bianca) => b.liveNotes()

test('réécouter arrête la saisie et avance au bon tempo, puis s’arrête seul', async ({ b }) => {
  await b.play([57, 60, 64], 300)
  expect(await mode(b)).toBe('jeu')
  await b.button('Réécouter').click()
  await b.page.waitForTimeout(150); expect(await mode(b)).toBe('réécoute')
  // Le trait doit parcourir une mesure en 60 / 90 × 4 = 2,67 s.
  const at = () => b.page.evaluate(() => [performance.now(), Number(document.querySelector<HTMLElement>('canvas.live')!.dataset.played)])
  const [t1, p1] = await at(); await b.page.waitForTimeout(450); const [t2, p2] = await at()
  expect((p2 - p1) / ((t2 - t1) / (240_000 / 90))).toBeGreaterThan(0.9)
  expect((p2 - p1) / ((t2 - t1) / (240_000 / 90))).toBeLessThan(1.1)
  await expect.poll(() => mode(b)).toBe('repos')
  await expect(b.button('Réécouter')).toBeVisible()
  await b.play([72]); expect(await notes(b), 'une nouvelle phrase commence').toBe(1)
})

test('réécouter respecte le silence du début et attend la mesure du métronome', async ({ b }) => {
  await b.page.evaluate(() => {
    const w = window as unknown as { piano: number[]; clicks: [number, number][] }; w.piano = []; w.clicks = []
    const s = AudioBufferSourceNode.prototype.start, o = OscillatorNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...a) { if ((this.buffer?.duration ?? 0) > 1.5 && a[0]) w.piano.push(a[0]); return s.apply(this, a as []) }
    OscillatorNode.prototype.start = function (...a) { w.clicks.push([a[0] ?? 0, this.frequency.value]); return o.apply(this, a) }
  })
  await b.button('Métronome').click()
  await b.page.waitForTimeout(1500) // on entre vers le temps 3
  await b.play([60], 200)
  await b.button('Réécouter').click(); await b.page.waitForTimeout(3500)
  const { piano, clicks } = await b.page.evaluate(() => { const w = window as unknown as { piano: number[]; clicks: [number, number][] }; return { piano: w.piano, clicks: w.clicks } })
  const ones = clicks.filter((c) => c[1] > 1500).map((c) => c[0]), first = Math.max(...ones.filter((t) => t <= piano[0]))
  const beats = (piano[0] - first) / (60 / 90)
  expect(beats).toBeGreaterThan(1.8); expect(beats).toBeLessThan(2.8)
})

test('jouer, effacer, ôter ou garder arrêtent la réécoute', async ({ b }) => {
  for (const act of [() => b.play([72], 30), () => b.button('Effacer').click(), () => b.button('Ôter la dernière').click(), () => b.button('Garder cette idée').click()]) {
    await b.play([57, 60, 64, 67], 250)
    await b.button('Réécouter').click(); await expect.poll(() => mode(b)).toBe('réécoute')
    await act()
    await expect.poll(() => mode(b)).not.toBe('réécoute')
    await expect(b.page.locator('.capture').getByRole('button', { name: 'Arrêter' })).toHaveCount(0)
    if (await b.button('Effacer').isEnabled()) await b.button('Effacer').click()
  }
})

test('lancer le métronome termine la phrase libre', async ({ b }) => {
  await b.play([60, 62]); await b.button('Métronome').click(); await b.play([64])
  expect(await notes(b)).toBe(1)
  await b.button('Précédente').click(); expect(await notes(b)).toBe(2)
})

test('recliquer vite sur un accord ne le coupe pas', async ({ b }) => {
  const am = b.page.locator('.chord-row button').first()
  await am.click(); await b.page.waitForTimeout(500); await am.click()
  await b.page.waitForTimeout(400) // l'ancien minuteur (700 ms) est passé
  await expect(b.page.locator('.piano .on')).toHaveCount(3)
  await expect(b.page.locator('.piano .on')).toHaveCount(0)
})

test('une idée gardée se voit même avec un filtre actif', async ({ b }) => {
  await b.page.getByLabel('Chercher une idée').fill('xyz')
  await b.page.locator('.now').click(); await b.play([60]); await b.button('Garder cette idée').click()
  await expect(b.page.locator('article')).toHaveCount(1); await expect(b.page.getByLabel('Chercher une idée')).toHaveValue('')
})

test('ouvrir une grille ne change pas le tempo pendant qu’autre chose tourne, et s’annule', async ({ b }) => {
  await b.page.locator('.pill', { hasText: 'Batterie' }).first().click(); await b.button('House').click()
  await expect(b.page.getByLabel('Tempo')).toHaveValue('124')
  await b.button('Métronome').click(); await b.button('Boom bap').click()
  await expect(b.page.getByLabel('Tempo')).toHaveValue('124')
  const steps = await b.page.locator('.step.on').count()
  await b.button('Vider').click(); await expect(b.page.locator('.step.on')).toHaveCount(0)
  await b.button('Annuler').click(); await expect(b.page.locator('.step.on')).toHaveCount(steps)
})

test('dans une fenêtre ouverte, Espace et les lettres ne jouent rien', async ({ b }) => {
  await b.button('Relier FL Studio').click()
  await b.page.keyboard.press('KeyA'); expect(await notes(b)).toBe(0)
  await b.page.getByRole('dialog').getByRole('button', { name: 'Fermer' }).focus(); await b.page.keyboard.press('Space')
  await expect(b.page.getByRole('dialog')).toHaveCount(0); await expect(b.button('Lancer la batterie')).toBeVisible()
})
