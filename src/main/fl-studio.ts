import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pianoNotes } from '../shared/fl.ts'
import type { FlScript, Idea } from '../shared/types.ts'

/** Installe les scripts de Bianca dans les réglages de FL Studio. */
export class FlStudio {
  private readonly settings: string
  private readonly device: string
  private readonly piano: string
  /** `device` : reçoit les messages MIDI. `piano` : modèle du script du Piano roll. */
  constructor(documents: string, device: string, piano: string) {
    this.settings = join(documents, 'Image-Line', 'FL Studio', 'Settings')
    this.device = device.replace(/\r\n/g, '\n')
    this.piano = piano.replace(/\r\n/g, '\n')
  }
  private get deviceDir(): string { return join(this.settings, 'Hardware', 'Bianca') }
  private get pianoDir(): string { return join(this.settings, 'Piano roll scripts') }

  async status(): Promise<FlScript> {
    if (!(await access(this.settings).then(() => true, () => false))) return 'sans-fl'
    const [device, piano] = await Promise.all([readFile(join(this.deviceDir, 'device_Bianca.py'), 'utf8'), access(join(this.pianoDir, 'Bianca.pyscript'))]).catch(() => ['', ''])
    return device === this.device && piano === undefined ? 'ok' : 'à-installer'
  }
  async install(): Promise<FlScript> {
    if ((await this.status()) === 'sans-fl') return 'sans-fl'
    await mkdir(this.deviceDir, { recursive: true })
    await writeFile(join(this.deviceDir, 'device_Bianca.py'), this.device)
    await this.writePiano('')
    return 'ok'
  }
  /** Les notes sont écrites dans le script lui-même : FL peut refuser à ses scripts de lire un autre fichier. */
  async preparePiano(idea: Idea): Promise<FlScript> {
    const s = await this.status()
    if (s === 'ok') await this.writePiano(pianoNotes(idea).map((n) => `    (${n.join(', ')}),\n`).join(''))
    return s
  }
  private async writePiano(rows: string): Promise<void> {
    await mkdir(this.pianoDir, { recursive: true })
    await writeFile(join(this.pianoDir, 'Bianca.pyscript'), this.piano.replace('NOTES = []', () => (rows ? `NOTES = [\n${rows}]` : 'NOTES = []')))
  }
}
