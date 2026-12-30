import { DRUMS, STEPS } from '../../shared/drums.ts'
import { loopNotes, type LoopNote } from '../../shared/loop.ts'
import type { Idea } from '../../shared/types.ts'
import { FIRST, LAST, OFF_TUNE, sampleUrl } from './piano-samples.ts'

const TAU = Math.PI * 2
/** Une idée gardée qui tourne avec la boucle. `start` : pas où elle est entrée, toujours un début de mesure. */
interface Layer { idea: Idea; steps: number; notes: LoopNote[]; start: number | null; voices: Set<Voice> }
interface Voice { src: AudioBufferSourceNode; gain: GainNode; cents: number }

/** Tout le son de l'app. Hors de React : une note ne doit jamais attendre l'affichage. */
class Engine {
  ctx!: AudioContext
  private piano!: GainNode
  private drums!: GainNode
  private metro!: GainNode
  private noise!: AudioBuffer
  private bank = new Map<number, { buf: AudioBuffer; cents: number }>()
  private voices = new Map<number, Voice>()
  private held = new Set<number>()
  private sustain = false
  private bend = 0
  private playback = new Set<AudioScheduledSourceNode>()
  private recording = false
  private layers = new Map<string, Layer>()
  private timer = 0
  private loop: { grid: () => boolean[][]; bpm: number; count: number; next: number; onStep: (s: number) => void } | null = null
  /** Début de la boucle, sur l'horloge de performance.now(). */
  loopStart: number | null = null

  start(): void {
    if (this.ctx) return
    this.ctx = new AudioContext({ latencyHint: 'interactive' })
    const out = this.ctx.createDynamicsCompressor()
    out.threshold.value = -10
    out.connect(this.ctx.destination)
    this.piano = this.ctx.createGain(); this.piano.gain.value = 0.5; this.piano.connect(out)
    this.drums = this.ctx.createGain(); this.drums.gain.value = 0.7; this.drums.connect(out)
    this.metro = this.ctx.createGain(); this.metro.gain.value = 0.7; this.metro.connect(out)
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    for (let n = FIRST; n <= LAST; n += 3) this.bank.set(n, { buf: this.render(n), cents: 0 })
    void this.loadPiano()
  }
  /** Remplace le piano de secours par les vrais échantillons, note après note, en partant du milieu. */
  private async loadPiano(): Promise<void> {
    const notes = [...this.bank.keys()].sort((a, b) => Math.abs(a - 60) - Math.abs(b - 60))
    await Promise.all(notes.map(async (n) => {
      try {
        const data = await (await fetch(sampleUrl(n)!)).arrayBuffer()
        this.bank.set(n, { buf: await this.ctx.decodeAudioData(data), cents: -OFF_TUNE[n] })
        this.sampled++
      } catch (e) { console.error(`Échantillon ${n} illisible`, e) }
    }))
  }
  /** Nombre d'échantillons réels chargés. */
  sampled = 0
  get latency(): number { return this.ctx ? Math.round((this.ctx.baseLatency + this.ctx.outputLatency) * 1000) : 0 }
  setVolume(which: 'piano' | 'drums' | 'metro', v: number): void { this[which].gain.setTargetAtTime(v * v * 1.4, this.ctx.currentTime, 0.01) }

  /* ---------- Piano ---------- */
  private render(n: number): AudioBuffer {
    const sr = this.ctx.sampleRate, len = Math.floor(sr * 3.2), buf = this.ctx.createBuffer(1, len, sr), d = buf.getChannelData(0)
    const f0 = 440 * 2 ** ((n - 69) / 12)
    for (let k = 1; k <= 14; k++) {
      const f = f0 * k
      if (f > sr * 0.45) break
      const w = (TAU * f) / sr, c = 2 * Math.cos(w), decay = Math.exp((-(0.9 + 0.55 * k) * (f0 / 262) ** 0.45) / sr)
      let a = 0, b = Math.sin(w), g = (k === 7 ? 0.2 : 1) / k ** 1.35
      for (let i = 0; i < len; i++) { d[i] += a * g; g *= decay; const t = c * b - a; a = b; b = t }
    }
    let max = 0
    for (let i = 0; i < len; i++) { if (i < 60) d[i] *= i / 60; if (i > len - 2000) d[i] *= (len - i) / 2000; max = Math.max(max, Math.abs(d[i])) }
    for (let i = 0; i < len; i++) d[i] *= 0.35 / max
    return buf
  }
  private sample(n: number): { buf: AudioBuffer; cents: number } {
    const k = Math.min(LAST, Math.max(FIRST, Math.round(n / 3) * 3)), s = this.bank.get(k)!
    return { buf: s.buf, cents: (n - k) * 100 + s.cents }
  }
  private voice(n: number, v: number, at: number): Voice {
    const { buf, cents } = this.sample(n), src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), gain = this.ctx.createGain(), force = v / 127
    src.buffer = buf; src.detune.value = cents
    f.type = 'lowpass'; f.frequency.value = 1500 + 15000 * force ** 1.5
    gain.gain.value = 0.15 + 2.2 * force ** 1.5
    src.connect(f).connect(gain).connect(this.piano)
    src.start(at)
    return { src, gain, cents }
  }
  private release(x: Voice, at = this.ctx.currentTime): void { x.gain.gain.setTargetAtTime(0, at, 0.06); x.src.stop(at + 0.5) }

  noteOn(n: number, v: number): void {
    const old = this.voices.get(n)
    if (old) this.release(old)
    const x = this.voice(n, v, 0)
    x.src.detune.value += this.bend * 200
    this.voices.set(n, x); this.held.add(n)
  }
  noteOff(n: number): void {
    this.held.delete(n)
    const x = this.voices.get(n)
    if (x && !this.sustain) { this.release(x); this.voices.delete(n) }
  }
  setSustain(on: boolean): void {
    this.sustain = on
    if (!on) for (const [n, x] of this.voices) if (!this.held.has(n)) { this.release(x); this.voices.delete(n) }
  }
  setBend(b: number): void { this.bend = b; for (const x of this.voices.values()) x.src.detune.value = x.cents + b * 200 }

  /* ---------- Batterie ---------- */
  hit(i: number, v = 100, at = this.ctx.currentTime): void {
    const c = this.ctx, g = c.createGain(), name = DRUMS[i]?.name, vol = (v / 127) ** 1.3
    if (!name) return
    g.connect(this.drums)
    const env = (peak: number, len: number, t = at): void => { g.gain.setValueAtTime(peak * vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len) }
    const tone = (from: number, to: number, len: number): void => { const o = c.createOscillator(); o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + len * 0.6); o.connect(g); this.track(o, at, len) }
    const hiss = (type: BiquadFilterType, freq: number, len: number, q = 0.7): void => { const s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = this.noise; f.type = type; f.frequency.value = freq; f.Q.value = q; s.connect(f).connect(g); this.track(s, at, len, Math.random() * 0.4) }
    if (name === 'Kick') { env(1, 0.34); tone(150, 45, 0.34) }
    else if (name === 'Snare') { env(0.5, 0.18); tone(230, 170, 0.12); hiss('highpass', 1500, 0.18) }
    else if (name === 'Clap') { for (const t of [0, 0.011, 0.022]) env(t === 0.022 ? 0.8 : 0.5, t === 0.022 ? 0.18 : 0.01, at + t); hiss('bandpass', 1300, 0.21, 1.2) }
    else if (name === 'Charley') { env(0.28, 0.05); hiss('highpass', 7500, 0.05) }
    else if (name === 'Charley ouverte') { env(0.26, 0.32); hiss('highpass', 7000, 0.32) }
    else { env(0.7, 0.22); tone(330, 215, 0.22) }
  }
  private track(s: OscillatorNode | AudioBufferSourceNode, at: number, len: number, offset?: number): void {
    if (offset != null) (s as AudioBufferSourceNode).start(at, offset); else s.start(at)
    s.stop(at + len + 0.02)
    if (this.recording) { this.playback.add(s); s.onended = () => this.playback.delete(s) }
  }

  /* ---------- Batterie en boucle et métronome : une seule horloge, donc toujours ensemble ---------- */
  drumsOn = false
  metroOn = false
  /** Le tempo et la grille sont lus en direct. */
  setTransport(p: { drums?: boolean; metro?: boolean }, grid: () => boolean[][], bpm: number, onStep: (s: number) => void): void {
    this.drumsOn = p.drums ?? this.drumsOn
    this.metroOn = p.metro ?? this.metroOn
    // Une seule batterie à la fois.
    if (p.drums) for (const [id, l] of this.layers) if (l.idea.grid) this.dropLayer(id)
    if (!this.drumsOn && !this.metroOn && !this.layers.size) return this.stopLoop()
    if (this.loop) return
    this.loop = { grid, bpm, count: 0, next: this.ctx.currentTime + 0.06, onStep }
    this.loopStart = performance.now() + 60
    this.timer = window.setInterval(() => this.tick(), 25)
    this.tick()
  }
  /** Ajoute ou retire une idée de la boucle. Elle entre au début de la mesure suivante. */
  toggleLayer(idea: Idea): void {
    if (this.layers.has(idea.id)) return this.dropLayer(idea.id)
    if (idea.grid) { this.drumsOn = false; for (const [id, l] of this.layers) if (l.idea.grid) this.dropLayer(id) }
    this.layers.set(idea.id, { idea, ...loopNotes(idea), start: null, voices: new Set() })
  }
  dropLayer(id: string): void {
    for (const v of this.layers.get(id)?.voices ?? []) { v.gain.gain.cancelScheduledValues(this.ctx.currentTime); this.release(v) }
    this.layers.delete(id)
  }
  get layerIds(): string[] { return [...this.layers.keys()] }
  get running(): boolean { return !!this.loop }
  private click(accent: boolean, at: number): void {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain()
    o.frequency.value = accent ? 1760 : 1175
    g.gain.setValueAtTime(accent ? 0.5 : 0.32, at); g.gain.exponentialRampToValueAtTime(0.0008, at + 0.05)
    o.connect(g).connect(this.metro)
    this.track(o, at, 0.05)
  }
  /** Programme les pas un peu à l'avance sur l'horloge audio : le tempo reste stable même si l'affichage rame. */
  private tick(): void {
    const l = this.loop
    if (!l) return
    const now = this.ctx.currentTime
    // Après une mise en veille, on repart d'ici au lieu de rejouer tout le retard.
    if (l.next < now - 0.5) { l.next = now + 0.05; l.count = 0; this.loopStart = performance.now() + 50; for (const x of this.layers.values()) x.start = null }
    while (l.next < now + 0.12) {
      const s = l.count % STEPS, dur = 15 / l.bpm
      if (this.drumsOn) l.grid().forEach((r, i) => { if (r[s]) this.hit(i, 100, l.next) })
      if (this.metroOn && s % 4 === 0) this.click(s === 0, l.next)
      for (const x of this.layers.values()) {
        if (x.start == null) { if (s) continue; x.start = l.count }
        const pos = (l.count - x.start) % x.steps
        x.idea.grid?.forEach((r, i) => { if (r[s]) this.hit(i, 100, l.next) })
        for (const k of x.notes) if (k.step === pos) {
          const at = l.next + k.frac * dur, v = this.voice(k.n, k.v, at)
          this.release(v, at + Math.max(0.05, k.length * dur))
          x.voices.add(v); v.src.onended = () => x.voices.delete(v)
        }
      }
      window.setTimeout(() => { if (this.loop === l) l.onStep(s) }, Math.max(0, (l.next - now) * 1000))
      l.next += dur
      l.count++
    }
  }
  setLoopBpm(bpm: number): void {
    if (!this.loop || this.loop.bpm === bpm) return
    this.loop.bpm = bpm
    // Recale le début de mesure pour que les idées restent alignées après un changement de tempo.
    this.loopStart = performance.now() + (this.loop.next - this.ctx.currentTime) * 1000 - (this.loop.count % STEPS) * (15000 / bpm)
  }
  stopLoop(): void { window.clearInterval(this.timer); this.loop = null; this.loopStart = null; this.drumsOn = this.metroOn = false; for (const id of this.layerIds) this.dropLayer(id) }

  /* ---------- Réécoute ---------- */
  /** Réécoute en cours, sur l'horloge de performance.now(). `start` peut être dans le futur. */
  replay: { start: number; end: number } | null = null
  /** Rejoue depuis le début de la mesure 1, silences compris. Si une boucle ou le métronome tourne, attend la mesure suivante. */
  play(idea: Pick<Idea, 'notes' | 'grid' | 'bpm'>): { start: number; end: number } {
    this.stopPlayback()
    const now = this.ctx.currentTime, l = this.loop
    let t0 = now + 0.05
    if (l) {
      const dur = 15 / l.bpm
      t0 = l.next + ((STEPS - (l.count % STEPS)) % STEPS) * dur
      if (t0 < now + 0.02) t0 += STEPS * dur
    }
    let length = 0
    if (idea.grid) {
      const step = 15 / idea.bpm
      this.recording = true
      for (let bar = 0; bar < 2; bar++) idea.grid.forEach((r, i) => r.forEach((on, k) => { if (on) this.hit(i, 100, t0 + (bar * STEPS + k) * step) }))
      this.recording = false
      length = 2 * STEPS * step * 1000
    } else for (const x of idea.notes) {
      const at = t0 + x.t / 1000, v = this.voice(x.n, x.v, at)
      this.release(v, at + Math.max(0.05, x.d / 1000))
      this.playback.add(v.src); v.src.onended = () => this.playback.delete(v.src)
      length = Math.max(length, x.t + x.d)
    }
    const start = performance.now() + (t0 - now) * 1000
    return (this.replay = { start, end: start + length })
  }
  stopPlayback(): void { for (const s of this.playback) { try { s.stop() } catch { /* déjà fini */ } } this.playback.clear(); this.replay = null }
}
export const engine = new Engine()
