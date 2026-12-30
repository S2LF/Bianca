import { DRUMS } from './drums.ts'
import type { Idea } from './types.ts'

/** Nom du port MIDI virtuel, à créer dans loopMIDI. */
export const FL_PORT = 'Bianca'

/** Message MIDI (SysEx) lu par le script de FL. Que de l'ASCII : un SysEx n'accepte que des valeurs jusqu'à 127. */
function message(data: object): number[] {
  const text = JSON.stringify(data).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
  return [0xf0, 0x7d, 0x42, 0x49, ...[...text].map((c) => c.charCodeAt(0)), 0xf7]
}
export const flPing = (): number[] => message({ ping: true })
export const flPattern = (idea: Idea): number[] => message({
  name: idea.name, bpm: idea.bpm,
  rows: Object.fromEntries((idea.grid ?? []).flatMap((r, i) => (r.some(Boolean) && DRUMS[i] ? [[DRUMS[i].name, r.map((on) => (on ? 'x' : '.')).join('')]] : [])))
})
/** Demande à FL d'ouvrir le Piano roll du canal choisi. */
export const flOpenPiano = (idea: Idea): number[] => message({ piano: true, bpm: idea.bpm })
/** Notes pour le script du Piano roll : hauteur, début et durée en temps, force de 0 à 1. */
export function pianoNotes(idea: Idea): [number, number, number, number][] {
  const beat = 60_000 / idea.bpm, r = (x: number): number => Math.round(x * 10_000) / 10_000
  return idea.notes.map((x) => [x.n, r(x.t / beat), r(x.d / beat), r(x.v / 127)])
}
