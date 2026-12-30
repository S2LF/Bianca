import { STEPS } from './drums.ts'
import type { Idea } from './types.ts'

/** Longueur d'une idée en mesures entières. Une note qui dépasse à peine ne rajoute pas une mesure. */
export function barsOf(idea: Pick<Idea, 'notes' | 'grid' | 'bpm'>): number {
  if (idea.grid || !idea.notes.length) return 1
  const bar = 240_000 / idea.bpm, start = Math.max(...idea.notes.map((x) => x.t)), end = Math.max(...idea.notes.map((x) => x.t + x.d))
  return Math.max(1, Math.floor(start / bar) + 1, Math.ceil(end / bar - 0.15))
}

/** Une note placée en pas (16 par mesure) : elle suit donc le tempo de la boucle, pas celui de l'enregistrement. */
export interface LoopNote { step: number; frac: number; length: number; n: number; v: number }
export function loopNotes(idea: Pick<Idea, 'notes' | 'grid' | 'bpm'>): { steps: number; notes: LoopNote[] } {
  const ms = 15_000 / idea.bpm, steps = barsOf(idea) * STEPS
  const notes = idea.notes.map((x) => { const at = x.t / ms, step = Math.min(steps - 1, Math.floor(at)); return { step, frac: Math.min(0.999, at - step), length: x.d / ms, n: x.n, v: x.v } })
  return { steps, notes }
}
