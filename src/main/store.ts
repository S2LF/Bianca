import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Idea, Loaded, Settings } from '../shared/types.ts'

const DEFAULTS: Settings = { audioBuffer: 0, bend: false }
const missing = (e: unknown): boolean => (e as NodeJS.ErrnoException).code === 'ENOENT'

/** Sauvegarde en JSON, avec une copie de la version précédente. */
export class Store {
  private queue: Promise<unknown> = Promise.resolve()
  private readonly dir: string
  constructor(dir: string) { this.dir = dir }
  private path(f: string): string { return join(this.dir, f) }

  async load(): Promise<Loaded> {
    await mkdir(this.dir, { recursive: true })
    const settings = await this.read<Settings>('settings.json').catch(() => null)
    const base = { settings: { ...DEFAULTS, ...settings } }
    try {
      const ideas = await this.read<Idea[]>('ideas.json')
      if (ideas) return { ...base, ideas }
      // Fichier absent alors qu'une copie existe : on la reprend.
      return { ...base, ideas: (await this.read<Idea[]>('ideas.bak.json').catch(() => null)) ?? [] }
    } catch {
      // Fichier illisible : on le met de côté, sans jamais l'écraser.
      const kept = `ideas.illisible-${Date.now()}.json`
      await rename(this.path('ideas.json'), this.path(kept))
      const ideas = await this.read<Idea[]>('ideas.bak.json').catch(() => null)
      return { ...base, ideas: ideas ?? [], warning: `Le fichier des idées était illisible. Il est conservé sous le nom ${kept}${ideas ? ', et la copie précédente a été rechargée' : ''}.` }
    }
  }

  saveIdeas(ideas: Idea[]): Promise<void> {
    if (!Array.isArray(ideas)) return Promise.reject(new Error('Liste d’idées invalide'))
    return this.write('ideas.json', ideas, 'ideas.bak.json')
  }
  saveSettings(s: Settings): Promise<void> { return this.write('settings.json', { audioBuffer: Number(s.audioBuffer) || 0, bend: Boolean(s.bend) }) }
  /** À attendre avant de quitter. */
  idle(): Promise<unknown> { return this.queue }

  private async read<T>(f: string): Promise<T | null> {
    try { return JSON.parse(await readFile(this.path(f), 'utf8')) as T } catch (e) { if (missing(e)) return null; throw e }
  }
  private write(f: string, data: unknown, backup?: string): Promise<void> {
    const job = this.queue.then(async () => {
      await mkdir(this.dir, { recursive: true })
      const tmp = this.path(f + '.tmp')
      await writeFile(tmp, JSON.stringify(data, null, 1))
      if (backup) await copyFile(this.path(f), this.path(backup)).catch((e) => { if (!missing(e)) throw e })
      await rename(tmp, this.path(f))
    })
    this.queue = job.catch(() => {})
    return job
  }
}
