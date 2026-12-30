import type { Idea } from './types.ts'

/** Sons de batterie. `note` : note MIDI exportée (norme General MIDI, reconnue par FPC). */
export const DRUMS = [
  { name: 'Kick', note: 36 },
  { name: 'Snare', note: 38 },
  { name: 'Clap', note: 39 },
  { name: 'Charley', note: 42 },
  { name: 'Charley ouverte', note: 46 },
  { name: 'Conga', note: 63 }
] as const

export const STEPS = 16
const row = (s = ''): boolean[] => Array.from({ length: STEPS }, (_, i) => s[i] === 'x')
export const emptyGrid = (): boolean[][] => DRUMS.map(() => row())

/** Les grilles de base du doc « Faire un morceau de A à Z ». */
export const GRIDS: { name: string; bpm: number; grid: boolean[][] }[] = [
  { name: 'Demi-tempo', bpm: 90, grid: [row('x.........x.....'), row('........x.......'), row(), row('x...x...x...x...'), row(), row()] },
  { name: 'Boom bap', bpm: 90, grid: [row('x.........x.....'), row('....x.......x...'), row(), row('x.x.x.x.x.x.x.x.'), row(), row()] },
  { name: 'Synthwave', bpm: 110, grid: [row('x.......x.......'), row('....x.......x...'), row(), row('..x...x...x...x.'), row(), row()] },
  { name: 'House', bpm: 124, grid: [row('x...x...x...x...'), row(), row('....x.......x...'), row(), row('..x...x...x...x.'), row()] }
]

/** Un seul son de la grille, sur Do5 : à déposer sur son canal dans FL (808 Kick, 808 Snare…), où Do5 joue le sample d'origine. */
export function soundOnly(idea: Idea, i: number): Idea {
  const ms = 15_000 / idea.bpm
  return { ...idea, name: DRUMS[i].name, key: '', grid: undefined, notes: idea.grid![i].flatMap((on, k) => (on ? [{ n: 60, v: 100, t: k * ms, d: ms }] : [])) }
}
