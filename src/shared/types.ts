/** Une note : hauteur MIDI, force 1-127, début et durée en ms. */
export interface Note { n: number; v: number; t: number; d: number }

export type Kind = 'Mélodie' | 'Accords' | 'Batterie'

export interface Idea {
  id: string
  name: string
  mood: string
  kind: Kind
  /** Ex. « La (A) phrygien ». Vide pour une batterie. */
  key: string
  bpm: number
  fav: boolean
  createdAt: string
  notes: Note[]
  /** Une ligne de 16 pas par son de batterie. */
  grid?: boolean[][]
}

export interface Settings {
  /** Taille du tampon audio, 0 = automatique. */
  audioBuffer: number
  /** La bande tactile de pitch désaccorde le piano. Coupée par défaut : on l'effleure facilement. */
  bend: boolean
}

export interface Loaded { ideas: Idea[]; settings: Settings; warning?: string }

/** « à-installer » : FL est là, mais le script de Bianca manque ou n'est pas à jour. */
export type FlScript = 'ok' | 'à-installer' | 'sans-fl'

export interface Api {
  load(): Promise<Loaded>
  saveIdeas(ideas: Idea[]): Promise<void>
  saveSettings(settings: Settings): Promise<void>
  /** Une ou plusieurs idées, une piste chacune, au tempo donné. */
  exportMidi(ideas: Idea[], bpm: number): Promise<string | null>
  dragMidi(ideas: Idea[], bpm: number): void
  flStatus(): Promise<FlScript>
  flInstall(): Promise<FlScript>
  /** Écrit les notes dans le script du Piano roll. */
  flPiano(idea: Idea): Promise<FlScript>
  relaunch(): void
}
