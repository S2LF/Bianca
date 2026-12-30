/** Petit lecteur de .mid, écrit à part de l'export pour pouvoir le contredire. */
export interface MidiNote { n: number; v: number; ch: number; beat: number; length: number }
export interface MidiFile { bpm: number; tracks: { name: string; program: Record<number, number>; notes: MidiNote[] }[] }
export function readMidi(b: Uint8Array): MidiFile {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), ppq = v.getUint16(12), out: MidiFile = { bpm: 0, tracks: [] }
  let i = 14
  const vlq = (): number => { let n = 0, x; do { x = b[i++]; n = (n << 7) | (x & 127) } while (x & 128); return n }
  for (let t = 0; t < v.getUint16(10); t++) {
    const end = i + 8 + v.getUint32(i + 4), track = { name: '', program: {} as Record<number, number>, notes: [] as MidiNote[] }, open = new Map<number, MidiNote>()
    let tick = 0
    i += 8
    while (i < end) {
      tick += vlq()
      const st = b[i++], ch = (st & 15) + 1
      if (st === 0xff) {
        const type = b[i++], len = vlq(), data = b.slice(i, i + len); i += len
        if (type === 3) track.name = new TextDecoder().decode(data)
        if (type === 0x51) out.bpm = 60_000_000 / ((data[0] << 16) | (data[1] << 8) | data[2])
        continue
      }
      if ((st & 0xf0) === 0xc0) { track.program[ch] = b[i++]; continue }
      const n = b[i++], vel = b[i++], beat = tick / ppq
      if ((st & 0xf0) === 0x90 && vel) { const x = { n, v: vel, ch, beat, length: -1 }; track.notes.push(x); open.set(n, x) }
      else { const x = open.get(n); if (x) { x.length = beat - x.beat; open.delete(n) } }
    }
    if (open.size) throw new Error('Note jamais relâchée')
    if (i !== end) throw new Error('Longueur de piste fausse')
    out.tracks.push(track)
  }
  if (i !== b.length) throw new Error('Données en trop')
  return out
}
