import { expect, test } from './fixtures.ts'

test('un accord joué au MiniLab est reconnu, puis tout se relâche', async ({ b }) => {
  await b.page.getByLabel('Gamme').selectOption('mineur')
  for (const n of [57, 60, 64]) await b.on(n)
  await expect(b.page.locator('.now strong')).toHaveText('Am')
  await expect(b.page.locator('.piano .on')).toHaveCount(3)
  await b.on(57, 0) // certains claviers relâchent avec une force de 0
  await b.off(60); await b.off(64)
  await expect(b.page.locator('.piano .on')).toHaveCount(0)
})

test('les pads jouent la batterie, jamais le piano', async ({ b }) => {
  for (let i = 1; i <= 6; i++) await b.pad(i)
  await expect(b.page.locator('.piano .on')).toHaveCount(0)
  expect(await b.liveNotes()).toBe(0)
  await b.pad(7); await expect(b.button('Arrêter la boucle')).toBeVisible()
  await b.pad(7); await expect(b.button('Lancer la batterie')).toBeVisible()
  await b.play([60]); await b.pad(8); await expect(b.page.locator('article')).toHaveCount(1)
})

test('le potard 1 règle le tempo par écarts, sans saut', async ({ b }) => {
  const bpm = b.page.getByLabel('Tempo')
  await b.midi(0xb0, 86, 40); await expect(bpm).toHaveValue('90')
  await b.midi(0xb0, 86, 44); await expect(bpm).toHaveValue('94')
  await b.midi(0xb0, 86, 41); await expect(bpm).toHaveValue('91')
})

test('une note tenue s’allonge pendant qu’on appuie', async ({ b }) => {
  const end = async (): Promise<number> => Number(await b.live.getAttribute('data-length'))
  await b.on(69)
  const seen: number[] = []
  for (let i = 0; i < 4; i++) { await b.page.waitForTimeout(200); seen.push(await end()) }
  await b.off(69)
  for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1])
})

test('chaque note sonne juste, bande de pitch coupée ou non', async ({ b }) => {
  await b.page.waitForTimeout(2500) // les échantillons se chargent
  const cents = (n: number): Promise<number> => b.page.evaluate((note) => {
    const an = (window as unknown as { output: AnalyserNode }).output, x = new Float32Array(an.fftSize), sr = an.context.sampleRate, f0 = 440 * 2 ** ((note - 69) / 12)
    an.getFloatTimeDomainData(x)
    let best = 0, at = 999
    for (let c = -150; c <= 150; c++) {
      const w = (2 * Math.PI * f0 * 2 ** (c / 1200)) / sr
      let re = 0, im = 0
      for (let i = 0; i < x.length; i += 2) { const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / x.length); re += x[i] * h * Math.cos(w * i); im += x[i] * h * Math.sin(w * i) }
      if (re * re + im * im > best) { best = re * re + im * im; at = c }
    }
    return at
  }, n)
  await b.midi(0xe0, 0, 90)
  for (const n of [48, 55, 60, 65, 72]) {
    await b.on(n, 100); await b.page.waitForTimeout(850)
    expect(Math.abs(await cents(n)), `note ${n}`).toBeLessThanOrEqual(3)
    await b.off(n); await b.page.waitForTimeout(400)
  }
})

test('métronome et batterie : temps réguliers, arrêts indépendants', async ({ b }) => {
  await b.page.evaluate(() => {
    const log: [number, number][] = [], dots = document.querySelector('.dots')!;
    (window as unknown as { log: unknown }).log = log
    new MutationObserver(() => { const i = [...dots.children].findIndex((x) => x.classList.contains('lit')); if (i >= 0 && log.at(-1)?.[0] !== i) log.push([i, performance.now()]) }).observe(dots, { subtree: true, attributes: true })
  })
  await b.button('Métronome').click()
  await b.page.waitForTimeout(3800)
  const log = await b.page.evaluate(() => (window as unknown as { log: [number, number][] }).log)
  expect(log.map((x) => x[0]).slice(0, 5)).toEqual([0, 1, 2, 3, 0])
  const total = log.at(-1)![1] - log[0][1]
  expect(Math.abs(total / (log.length - 1) - 60_000 / 90)).toBeLessThan(25)
  await b.button('Lancer la batterie').click()
  await b.button('Métronome').click()
  await expect(b.button('Arrêter la boucle')).toBeVisible()
  await b.button('Arrêter la boucle').click()
  await b.page.waitForTimeout(300)
  await expect(b.page.locator('.dots .lit')).toHaveCount(0)
})
