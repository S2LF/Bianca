import type { Bianca } from './fixtures.ts'
import { expect, test } from './fixtures.ts'

/** Photo de la zone de capture, marges comprises : un reste collé au bord serait vu. */
async function photo(b: Bianca): Promise<string> {
  const r = (await b.live.boundingBox())!
  await b.page.mouse.move(5, 5)
  await b.page.waitForTimeout(250)
  return (await b.page.screenshot({ clip: { x: r.x - 12, y: r.y - 6, width: r.width + 24, height: r.height + 12 } })).toString('base64')
}
const clear = (b: Bianca) => b.button('Effacer').click()

test('effacer rend la zone exactement comme au départ', async ({ b }) => {
  const empty = await photo(b)
  const cases: [string, () => Promise<void>][] = [
    ['accord sur le temps 1', () => b.chord([57, 60, 64], 400)],
    ['mélodie', () => b.play([48, 55, 60, 67, 72], 120)],
    ['une seule note brève', () => b.play([60], 20)]
  ]
  for (const [name, play] of cases) {
    await play()
    expect(await photo(b) !== empty, `${name} : les notes s’affichent`).toBe(true)
    await clear(b)
    expect(await b.liveNotes()).toBe(0)
    expect(await photo(b) === empty, `${name} : il reste quelque chose à l’écran`).toBe(true)
  }
  for (const n of [57, 60, 64]) await b.on(n)
  await b.page.waitForTimeout(200); await clear(b)
  for (const n of [57, 60, 64]) await b.off(n)
  expect(await photo(b) === empty, 'effacé touches enfoncées').toBe(true)
})

test('garder une idée vide aussi la zone', async ({ b }) => {
  const empty = await photo(b)
  await b.chord([57, 60, 64]); await b.button('Garder cette idée').click(); await b.button('Fermer').click()
  expect(await photo(b) === empty).toBe(true)
})

test('les boutons de la phrase tiennent sur une ligne', async ({ b }) => {
  await b.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1400, 940))
  await b.play([60]); await clear(b); await b.play([62])
  const tops = await b.page.locator('.capture .bar button').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)))
  expect(tops).toHaveLength(5); expect(new Set(tops).size).toBe(1)
})

for (const [w, h] of [[1400, 940], [1150, 760], [1920, 1040], [820, 700]]) {
  test(`rien ne déborde en ${w} × ${h}`, async ({ b }) => {
    await b.app.evaluate(({ BrowserWindow }, [x, y]) => BrowserWindow.getAllWindows()[0].setContentSize(x, y), [w, h])
    await b.page.waitForTimeout(400)
    await b.play([57, 60, 64], 60); await b.button('Garder cette idée').click()
    for (const view of ['Piano', 'Batterie']) {
      await b.page.locator('.pill', { hasText: view }).first().click()
      if (view === 'Batterie') { await b.button('House').click(); if (!(await b.page.getByText('Ouvrir dans la batterie').count())) await b.button('Garder cette grille').click() }
      const issues = await b.page.evaluate(() => {
        const out: string[] = [], name = (e: Element): string => `${e.tagName.toLowerCase()}.${e.className} « ${(e.textContent ?? '').trim().slice(0, 30)} »`
        if (document.documentElement.scrollWidth > innerWidth) out.push('la page défile en largeur')
        const buttons = [...document.querySelectorAll('button')].filter((e) => e.offsetParent && !e.closest('.piano, .steps'))
        for (const e of buttons) if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) out.push('texte coupé : ' + name(e))
        for (const box of document.querySelectorAll('.bar, header, .keep div, .actions, .chord-row, .top, .meta, .filters')) {
          const kids = [...box.children].map((e) => ({ e, r: e.getBoundingClientRect() })).filter((k) => k.r.width && k.r.height)
          kids.forEach((a, i) => kids.slice(i + 1).forEach((c) => { if (Math.min(a.r.right, c.r.right) - Math.max(a.r.left, c.r.left) > 1 && Math.min(a.r.bottom, c.r.bottom) - Math.max(a.r.top, c.r.top) > 1) out.push(`${name(a.e)} recouvre ${name(c.e)}`) }))
        }
        return out
      })
      expect(issues, view).toEqual([])
    }
  })
}
