export const FR = ['Do', 'Do♯', 'Ré', 'Ré♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si']
export const EN = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const pc = (n: number): number => ((n % 12) + 12) % 12
export const isBlack = (n: number): boolean => EN[pc(n)].length > 1
/** Octaves comme dans FL Studio : la note MIDI 60 est Do5. */
export const octave = (n: number): number => Math.floor(n / 12)
export const both = (n: number): string => `${FR[pc(n)]} (${EN[pc(n)]})`
export const noteLabel = (n: number): string => `${FR[pc(n)]}${octave(n)} (${EN[pc(n)]}${octave(n)})`

export interface Scale { id: string; name: string; mood: string; notes: number[]; /** Gamme à 7 notes d'où viennent les accords d'une pentatonique. */ chordsFrom?: number[] }
const MAJ = [0, 2, 4, 5, 7, 9, 11], MIN = [0, 2, 3, 5, 7, 8, 10]
export const SCALES: Scale[] = [
  { id: 'majeur', name: 'Majeur', mood: 'joyeux', notes: MAJ },
  { id: 'mineur', name: 'Mineur', mood: 'triste', notes: MIN },
  { id: 'dorien', name: 'Dorien', mood: 'groovy', notes: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygien', name: 'Phrygien', mood: 'sombre', notes: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lydien', name: 'Lydien', mood: 'rêveur', notes: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydien', name: 'Mixolydien', mood: 'bluesy', notes: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'harmonique', name: 'Mineur harmonique', mood: 'mystère', notes: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'locrien', name: 'Locrien', mood: 'instable', notes: [0, 1, 3, 5, 6, 8, 10] },
  { id: 'penta-maj', name: 'Pentatonique majeure', mood: 'simple', notes: [0, 2, 4, 7, 9], chordsFrom: MAJ },
  { id: 'penta-min', name: 'Pentatonique mineure', mood: 'blues', notes: [0, 3, 5, 7, 10], chordsFrom: MIN }
]
export const inScale = (n: number, tonic: number, s: Scale): boolean => s.notes.includes(pc(n - tonic))
export const keyName = (tonic: number, s: Scale): string => `${both(tonic)} ${s.name.toLowerCase()}`

export interface Chord { notes: number[]; name: string; fr: string }
export function scaleChords(tonic: number, s: Scale): Chord[] {
  const iv = s.chordsFrom ?? s.notes
  return iv.map((_, d) => {
    const at = (x: number): number => iv[x % 7] + (x >= 7 ? 12 : 0)
    const root = 48 + pc(tonic + iv[d]), notes = [root, root + at(d + 2) - iv[d], root + at(d + 4) - iv[d]]
    return { notes, ...chordName(notes)! }
  })
}
/** Suites courantes depuis chaque degré. */
export const NEXT = [[3, 4, 5], [4, 6], [5, 3], [4, 0, 1], [0, 5], [3, 1, 4], [0, 2]]

const SHAPES: [number[], string, string][] = [
  [[0, 4, 7], '', 'majeur'], [[0, 3, 7], 'm', 'mineur'], [[0, 3, 6], 'dim', 'diminué'], [[0, 4, 8], 'aug', 'augmenté'],
  [[0, 2, 7], 'sus2', 'sus2'], [[0, 5, 7], 'sus4', 'sus4'], [[0, 7], '5', 'quinte'],
  [[0, 4, 7, 11], 'maj7', 'majeur 7'], [[0, 4, 7, 10], '7', '7'], [[0, 3, 7, 10], 'm7', 'mineur 7'], [[0, 3, 7, 11], 'm(maj7)', 'mineur majeur 7'], [[0, 3, 6, 10], 'm7♭5', 'mineur 7 quinte diminuée'], [[0, 3, 6, 9], 'dim7', 'diminué 7'],
  [[0, 2, 4, 7], 'add9', 'add9'], [[0, 2, 3, 7], 'm(add9)', 'mineur add9'], [[0, 4, 7, 9], '6', '6'], [[0, 3, 7, 9], 'm6', 'mineur 6']
]
/** Reconnaît un accord, renversements compris. La basse est essayée comme fondamentale en premier. */
export function chordName(held: number[]): { name: string; fr: string } | null {
  const set = [...new Set([...held].sort((a, b) => a - b).map(pc))]
  if (set.length < 2) return null
  for (const root of set) {
    const shape = set.map((n) => pc(n - root)).sort((a, b) => a - b).join()
    const hit = SHAPES.find(([s]) => s.join() === shape)
    if (hit) {
      const bass = root === set[0] ? '' : `/${EN[set[0]]}`
      return { name: EN[root] + hit[1] + bass, fr: `${FR[root]} ${hit[2]}${bass ? `, basse ${FR[set[0]]}` : ''}` }
    }
  }
  return null
}
