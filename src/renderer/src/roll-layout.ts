import type { Note } from '../../shared/types.ts'

export interface Layout { /** Première mesure visible, avec décimales pendant le défilement. */ from: number; /** Nombre de mesures visibles. */ count: number; /** Positions de 0 à 1. */ bars: { x: number; w: number; y: number }[]; head: number | null }

/** Hauteur de 0 (aigu) à 1 (grave), dans une plage d'au moins une octave. */
export function vertical(notes: Pick<Note, 'n'>[]): (n: number) => number {
  const lo = Math.min(...notes.map((x) => x.n)), hi = Math.max(...notes.map((x) => x.n)), mid = (lo + hi) / 2, span = Math.max(12, hi - lo)
  return (n) => 0.5 - (n - mid) / span
}

/** Mesures visibles pendant le jeu, et place du trait de lecture : il reste toujours au moins une mesure devant. */
export const VIEW = 4
const AHEAD = 1.5

/** Pendant le jeu (`head` en ms), 4 mesures qui défilent en douceur. Phrase finie (`head` null), tout est montré, jusqu'à 16 mesures. */
export function layout(notes: Note[], bpm: number, head: number | null): Layout {
  const bar = 240_000 / bpm, end = Math.max(0, ...notes.map((x) => x.t + x.d)) / bar, y = vertical(notes)
  const total = Math.max(VIEW, Math.ceil(end - 0.02)), count = head == null ? Math.min(16, total) : VIEW
  const from = head == null ? total - count : Math.max(0, head / bar - (VIEW - AHEAD))
  const at = (ms: number): number => (ms / bar - from) / count
  const bars = notes.flatMap((k) => {
    const a = Math.max(0, at(k.t)), b = Math.min(1, at(k.t + k.d))
    return b > 0 && a < 1 ? [{ x: a, w: Math.max(0.003, b - a), y: y(k.n) }] : []
  })
  return { from, count, bars, head: head == null ? null : at(Math.max(0, head)) }
}
