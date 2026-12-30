import { DRUMS, STEPS } from './drums.ts'
import { barsOf } from './loop.ts'
import type { Idea } from './types.ts'

const PPQ = 480
type Event = { tick: number; order: number; bytes: number[] }

const vlq = (n: number): number[] => {
  const out = [n & 0x7f]
  while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80)
  return out
}
const u16 = (n: number): number[] => [(n >> 8) & 255, n & 255]
const u32 = (n: number): number[] => [...u16(n >>> 16), ...u16(n)]
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(n)))
const text = (type: number, s: string): number[] => { const b = [...new TextEncoder().encode(s)]; return [0, 0xff, type, ...vlq(b.length), ...b] }

function track(idea: Idea, repeat: number, head: number[]): number[] {
  const drums = !!idea.grid, ch = drums ? 9 : 0, ev: Event[] = []
  const add = (n: number, v: number, start: number, end: number): void => {
    ev.push({ tick: start, order: 1, bytes: [0x90 | ch, clamp(n, 0, 127), clamp(v, 1, 127)] })
    ev.push({ tick: Math.max(end, start + 1), order: 0, bytes: [0x80 | ch, clamp(n, 0, 127), 0] })
  }
  const length = barsOf(idea) * PPQ * 4
  for (let k = 0; k < repeat; k++) {
    const at = k * length
    if (idea.grid) {
      const step = PPQ / 4
      idea.grid.forEach((r, i) => r.slice(0, STEPS).forEach((on, s) => { if (on && DRUMS[i]) add(DRUMS[i].note, 100, at + s * step, at + (s + 1) * step) }))
    } else {
      const tick = (ms: number): number => Math.max(0, Math.round((ms / 60000) * idea.bpm * PPQ))
      for (const x of idea.notes) add(x.n, x.v, at + tick(x.t), at + tick(x.t + x.d))
    }
  }
  // Au même instant, les fins de notes passent avant les débuts : sinon une note répétée serait coupée.
  ev.sort((a, b) => a.tick - b.tick || a.order - b.order)

  // Nom, instrument et programme General MIDI : c'est ce qui permet à FL de distinguer piano et batterie.
  const kind = idea.kind === 'Batterie' ? 'Batterie' : 'Piano'
  const out = [...text(3, `${kind} - ${idea.name}`), ...text(4, kind), ...head, ...(drums || kind === 'Piano' ? [0, 0xc0 | ch, 0] : [])]
  let last = 0
  for (const e of ev) { out.push(...vlq(e.tick - last), ...e.bytes); last = e.tick }
  return [...out, ...vlq(drums ? Math.max(0, repeat * length - last) : 0), 0xff, 0x2f, 0]
}

/** Écrit un fichier MIDI : une piste par idée. À plusieurs, les plus courtes sont répétées pour couvrir la plus longue. */
export function toMidi(ideas: Idea[], bpm = ideas[0].bpm): Uint8Array {
  const us = Math.round(60_000_000 / bpm), longest = Math.max(...ideas.map(barsOf))
  const head = [0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8]
  const tracks = ideas.map((x, i) => track(x, Math.ceil(longest / barsOf(x)), i ? [] : head))
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, ...u32(6), ...u16(ideas.length > 1 ? 1 : 0), ...u16(ideas.length), ...u16(PPQ), ...tracks.flatMap((t) => [0x4d, 0x54, 0x72, 0x6b, ...u32(t.length), ...t])])
}
