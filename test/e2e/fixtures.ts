import { _electron, expect, test as base, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Idea } from '../../src/shared/types.ts'

/** Bianca dans une vraie fenêtre, son coupé, avec un faux MiniLab et ses propres données : tes idées ne risquent rien. */
export class Bianca {
  app!: ElectronApplication
  page!: Page
  errors: string[] = []
  readonly dir: string
  constructor(dir: string) { this.dir = dir }

  async open(): Promise<void> {
    const root = process.getuid?.() === 0 || process.env.CI ? ['--no-sandbox'] : []
    this.app = await _electron.launch({ args: [...root, '.'], env: { ...process.env as Record<string, string>, BIANCA_DATA: this.dir, BIANCA_DOCUMENTS: join(this.dir, 'Documents') } })
    this.page = await this.app.firstWindow()
    this.page.on('pageerror', (e) => this.errors.push(e.message))
    await this.page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>
      const port = (name: string) => ({ id: name, name, type: 'input', state: 'connected', connection: 'closed', onmidimessage: null as ((e: unknown) => void) | null, async open() { this.connection = 'open' }, async close() { this.connection = 'closed' } })
      const ports = ['Minilab3 DIN THRU', 'Minilab3 MIDI', 'Minilab3 MCU/HUI', 'Minilab3 ALV'].map(port)
      w.sendMidi = (...d: number[]) => ports[1].onmidimessage!({ data: new Uint8Array(d) })
      navigator.requestMIDIAccess = async () => ({ inputs: new Map(ports.map((p) => [p.id, p])), get outputs() { return new Map(((w.flOut ?? []) as { id: string }[]).map((p) => [p.id, p])) } }) as unknown as MIDIAccess
      // Écoute la sortie finale pour mesurer ce qui sort vraiment.
      const connect = AudioNode.prototype.connect as (...a: unknown[]) => AudioNode
      AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
        if (a[0] instanceof AudioDestinationNode) { const an = new AnalyserNode(this.context, { fftSize: 32768 }); w.output = an; connect.call(this, an) }
        return connect.apply(this, a)
      } as typeof AudioNode.prototype.connect
    })
    await this.app.evaluate(({ BrowserWindow }) => { const c = BrowserWindow.getAllWindows()[0].webContents; c.setAudioMuted(true); c.reload() })
    await this.page.locator('.device.ok').waitFor()
    this.page.on('console', (m) => { if (m.type() === 'error') this.errors.push(m.text()) })
  }
  async close(): Promise<void> { await this.app.close() }
  async restart(): Promise<void> { await this.close(); await this.open() }
  midi(...d: number[]): Promise<void> { return this.page.evaluate((x) => (window as unknown as { sendMidi(...d: number[]): void }).sendMidi(...x), d) }
  on(n: number, v = 90): Promise<void> { return this.midi(0x90, n, v) }
  off(n: number): Promise<void> { return this.midi(0x80, n, 0) }
  pad(i: number): Promise<void> { return this.midi(0x99, 35 + i, 100) }
  async play(notes: number[], ms = 150): Promise<void> { for (const n of notes) { await this.on(n); await this.page.waitForTimeout(ms); await this.off(n) } }
  async chord(notes: number[], ms = 150): Promise<void> { for (const n of notes) await this.on(n); await this.page.waitForTimeout(ms); for (const n of notes) await this.off(n) }
  button(name: string | RegExp) { return this.page.getByRole('button', { name }) }
  get live() { return this.page.locator('canvas.live') }
  async liveNotes(): Promise<number> { return Number(await this.live.getAttribute('data-notes')) }
  async saved(): Promise<Idea[]> { return JSON.parse(await readFile(join(this.dir, 'ideas.json'), 'utf8')) as Idea[] }
}

export const test = base.extend<{ b: Bianca }>({
  b: async ({}, use, info) => {
    const dir = await mkdtemp(join(tmpdir(), 'bianca-e2e-')), b = new Bianca(dir)
    await b.open()
    await use(b)
    if (info.status !== info.expectedStatus) await b.page.screenshot({ path: info.outputPath('echec.png') }).catch(() => {})
    await b.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {})
    expect(b.errors, 'erreurs dans la console').toEqual([])
  }
})
export { expect }
