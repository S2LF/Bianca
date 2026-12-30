import type { Kind, Note } from '../../shared/types.ts'

const GAP = 5000, MAX = 120_000, HISTORY = 20
interface Phrase { notes: Note[]; clocked: boolean }

/** Capture permanente. Après 5 s de silence, la note suivante commence une nouvelle phrase ; l'ancienne reste récupérable. */
export class Capture {
  notes: Note[] = []
  /** Vrai si la phrase a été jouée avec le métronome ou une boucle. */
  private clocked = false
  private open = new Map<number, Note>()
  private origin = 0
  private lastEnd = -Infinity
  private past: Phrase[] = []

  on(n: number, v: number, now: number, loopStart: number | null, bpm: number): void {
    this.off(n, now)
    if (!this.alive(now)) {
      this.archive()
      // Boucle en marche : l'origine est le début de la mesure, pour garder le calage à l'export.
      const bar = 240_000 / bpm
      this.clocked = loopStart != null
      this.origin = loopStart != null ? loopStart + Math.floor((now - loopStart + bar / 32) / bar) * bar : now
    }
    const note: Note = { n, v, t: Math.max(0, now - this.origin), d: 0 }
    this.notes.push(note); this.open.set(n, note); this.lastEnd = now
    while (this.notes[0].t < note.t - MAX) this.notes.shift()
  }
  off(n: number, now: number): void {
    const x = this.open.get(n)
    if (x) { x.d = Math.max(20, now - this.origin - x.t); this.open.delete(n); this.lastEnd = now }
  }
  /** Termine la phrase tout de suite : la prochaine note en commencera une autre. */
  close(now: number): void { for (const n of [...this.open.keys()]) this.off(n, now); this.lastEnd = -Infinity }
  removeLast(): void { const x = this.notes.pop(); if (x && this.open.get(x.n) === x) this.open.delete(x.n) }
  /** Vide la zone. Sauf si elle vient d'être gardée, la phrase va dans l'historique. */
  clear(kept = false): void { if (kept) { this.notes = []; this.open.clear() } else this.archive() }
  private archive(): void {
    if (this.notes.length) { this.past.push({ notes: this.notes.map((x) => ({ ...x, d: x.d || 200 })), clocked: this.clocked }); if (this.past.length > HISTORY) this.past.shift() }
    this.notes = []; this.open.clear(); this.lastEnd = -Infinity
  }
  get hasPrevious(): boolean { return this.past.length > 0 }
  /** Reprend la phrase précédente. L'actuelle passe au bout de l'historique : on peut faire le tour sans rien perdre. */
  previous(): void {
    const back = this.past.pop()
    if (!back) return
    const older = this.past
    this.past = []
    this.archive()
    this.past = [...this.past, ...older]
    this.notes = back.notes; this.clocked = back.clocked
  }
  /** Changement de tempo : une phrase jouée au métronome reste sur ses temps ; une phrase libre garde sa vitesse. */
  retime(from: number, to: number, now: number): void {
    if (!this.notes.length || from === to) return
    this.close(now)
    if (this.clocked) this.notes = this.notes.map((x) => ({ ...x, t: (x.t * from) / to, d: (x.d * from) / to }))
  }
  /** Temps écoulé depuis le début de la phrase. */
  elapsed(now: number): number { return now - this.origin }
  /** Vrai tant qu'une nouvelle note s'ajouterait à cette phrase. */
  alive(now: number): boolean { return this.notes.length > 0 && (this.open.size > 0 || now - this.lastEnd <= GAP) }
  /** Copie prête à garder. Les notes encore tenues s'arrêtent maintenant. */
  snapshot(now: number): Note[] {
    return this.notes.map((x) => ({ n: x.n, v: x.v, t: Math.round(x.t), d: Math.round(x.d || Math.max(20, now - this.origin - x.t)) }))
  }
}

/** Accords si au moins la moitié des notes sont jouées à trois ou plus en même temps. */
export function guessKind(notes: Note[]): Kind {
  const together = notes.filter((a) => notes.filter((b) => Math.abs(a.t - b.t) < 50).length >= 3).length
  return together * 2 >= notes.length && notes.length > 2 ? 'Accords' : 'Mélodie'
}
