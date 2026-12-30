import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { FlScript } from '../shared/types.ts'

/** Installe le script de Bianca dans les réglages de FL Studio. */
export class FlStudio {
  private readonly settings: string
  private readonly script: string
  constructor(documents: string, script: string) {
    this.settings = join(documents, 'Image-Line', 'FL Studio', 'Settings')
    this.script = script.replace(/\r\n/g, '\n')
  }
  private get dir(): string { return join(this.settings, 'Hardware', 'Bianca') }
  private get file(): string { return join(this.dir, 'device_Bianca.py') }

  async status(): Promise<FlScript> {
    if (!(await access(this.settings).then(() => true, () => false))) return 'sans-fl'
    return (await readFile(this.file, 'utf8').catch(() => '')) === this.script ? 'ok' : 'à-installer'
  }
  async install(): Promise<FlScript> {
    if ((await this.status()) === 'sans-fl') return 'sans-fl'
    await mkdir(this.dir, { recursive: true })
    await writeFile(this.file, this.script)
    return 'ok'
  }
}
