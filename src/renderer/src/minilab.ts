/** Carte du MiniLab 3, relevée sur un vrai clavier (port « Minilab3 MIDI »). */
export const MINILAB = {
  padChannel: 10,
  firstPad: 36,
  knobs: [86, 87, 89, 90, 110, 111, 116, 117],
  faders: [14, 15, 30, 31]
}
export interface Handlers {
  noteOn(n: number, v: number): void
  noteOff(n: number): void
  pad(i: number, v: number): void
  /** Position absolue, 0 à 1. */
  fader(i: number, v: number): void
  /** Déplacement en crans : les potards gardent leur propre position, seul l'écart est fiable. */
  knob(i: number, delta: number): void
  bend(v: number): void
  sustain(on: boolean): void
  status(s: Status): void
}
export interface Status { state: 'cherche' | 'absent' | 'occupé' | 'refusé' | 'indisponible' | 'prêt'; name?: string }

export function listenMidi(h: Handlers): () => void {
  let access: MIDIAccess | null = null, input: MIDIInput | null = null, timer = 0, dead = false
  const last = new Map<number, number>()

  const message = (e: MIDIMessageEvent): void => {
    if (!e.data || e.data[0] >= 0xf0) return
    const [st, a, b = 0] = e.data, type = st & 0xf0, ch = (st & 15) + 1
    if (ch === MINILAB.padChannel && (type === 0x90 || type === 0x80)) { if (type === 0x90 && b) h.pad(a - MINILAB.firstPad, b) }
    else if (type === 0x90 && b) h.noteOn(a, b)
    else if (type === 0x80 || type === 0x90) h.noteOff(a)
    else if (type === 0xe0) h.bend((((b << 7) | a) - 8192) / 8192)
    else if (type === 0xb0) {
      const f = MINILAB.faders.indexOf(a), k = MINILAB.knobs.indexOf(a)
      if (f >= 0) h.fader(f, b / 127)
      else if (k >= 0) {
        const from = last.get(a)
        last.set(a, b)
        // Premier message : le sens n'est sûr qu'aux butées.
        const delta = from == null ? (b === 127 ? 1 : b === 0 ? -1 : 0) : b === from ? (b === 127 ? 1 : b === 0 ? -1 : 0) : b - from
        if (delta) h.knob(k, delta)
      } else if (a === 64) h.sustain(b >= 64)
    }
  }
  const connect = async (): Promise<void> => {
    if (!access || dead) return
    const all = [...access.inputs.values()].filter((p) => p.state === 'connected' && !/bianca|loopmidi/i.test(p.name ?? '')) // pas le câble vers FL
    const best = all.find((p) => /minilab/i.test(p.name ?? '') && !/din|mcu|hui|alv/i.test(p.name ?? '')) ?? all.find((p) => !/minilab/i.test(p.name ?? ''))
    if (!best) { input = null; h.status({ state: 'absent' }); return }
    if (input === best && input.connection === 'open') return
    if (input) input.onmidimessage = null
    input = best
    last.clear()
    try { await best.open(); if (dead || input !== best) return; best.onmidimessage = message; h.status({ state: 'prêt', name: best.name ?? 'Clavier MIDI' }) }
    catch { if (input === best) input = null; h.status({ state: 'occupé', name: best.name ?? '' }) }
  }
  const retry = window.setInterval(() => { if (!input) void connect() }, 3000)
  h.status({ state: 'cherche' })
  navigator.requestMIDIAccess().then((a) => {
    if (dead) return
    access = a
    a.onstatechange = () => { window.clearTimeout(timer); timer = window.setTimeout(() => void connect(), 200) }
    void connect()
  }, (e: Error) => h.status({ state: e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'refusé' : 'indisponible' }))
  return () => { dead = true; window.clearInterval(retry); window.clearTimeout(timer); if (access) access.onstatechange = null; if (input) { input.onmidimessage = null; void input.close() } }
}
