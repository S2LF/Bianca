import { useEffect, useRef } from 'react'
import type { Idea } from '../../shared/types.ts'
import type { Capture } from './capture.ts'
import { layout, vertical } from './roll-layout.ts'

/** Aperçu d'une idée gardée. */
export function Roll({ notes, grid, bpm, start }: Pick<Idea, 'notes' | 'grid' | 'bpm'> & { /** Début de la réécoute, si elle est en cours. */ start?: number }) {
  const bar = 240_000 / bpm, count = grid ? 1 : Math.max(1, Math.ceil(Math.max(...notes.map((x) => x.t + x.d)) / bar - 0.02)), y = vertical(notes)
  return (
    <div className="roll" aria-hidden="true">
      {Array.from({ length: count * 4 }, (_, i) => (i % 4 === 0 || count <= 8) && <i key={i} className={i % 4 ? 'beat' : 'beat bar-line'} style={{ left: `${(i / (count * 4)) * 100}%` }} />)}
      <div className="lane">
        {grid
          ? grid.flatMap((r, i) => r.map((on, k) => on && <span key={`${i}-${k}`} style={{ left: `${(k / 16) * 100}%`, width: '4.5%', top: `${(1 - i / (grid.length - 1)) * 100}%` }} />))
          : notes.map((x, i) => <span key={i} style={{ left: `${(x.t / bar / count) * 100}%`, width: `${Math.max(0.6, (x.d / bar / count) * 100)}%`, top: `${y(x.n) * 100}%` }} />)}
      </div>
      {start != null && <b key={start} className="sweep" style={{ animationDuration: `${bar * count}ms`, animationDelay: `${start - performance.now()}ms`, animationIterationCount: grid ? 2 : 1 }} />}
    </div>
  )
}

const TOP = 26, PAD = 6

interface LiveProps { capture: Capture; bpm: number; version: unknown; /** Début de la boucle ou du métronome, s'ils tournent. */ clock: () => number | null; running: boolean; /** Début de la réécoute de cette phrase, sinon null. */ replay: number | null }

/** La phrase en cours. Dessinée sur un canvas repeint en entier à chaque image : rien ne peut rester affiché après un effacement. */
export function LiveRoll({ capture, bpm, version, clock, running, replay }: LiveProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current!, g = el.getContext('2d')!, css = getComputedStyle(el), color = (n: string): string => css.getPropertyValue(n)
    const [bg, ink, soft, coral, sky] = ['--bg', '--ink', '--soft', '--coral', '--sky'].map(color)
    let id = 0
    const draw = (): void => {
      const now = performance.now(), alive = capture.alive(now), dpr = devicePixelRatio, w = el.clientWidth, h = el.clientHeight
      const W = Math.round(w * dpr), H = Math.round(h * dpr), start = clock(), bar = 240_000 / bpm
      if (el.width !== W || el.height !== H) { el.width = W; el.height = H }
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      g.globalAlpha = 1
      g.fillStyle = bg; g.fillRect(0, 0, w, h)
      // Rien de joué mais le temps tourne : le trait parcourt la mesure 1, là où se placera ta première note.
      const head = replay != null ? null : alive ? capture.elapsed(now) : start != null ? Math.max(0, now - start) % bar : null
      const l = layout(capture.snapshot(now), bpm, head), X = (x: number): number => PAD + x * (w - PAD * 2), fine = l.count <= 4 ? 16 : 4
      g.font = `13px ${css.fontFamily}`; g.textBaseline = 'top'
      for (let i = Math.ceil(l.from * fine); i <= (l.from + l.count) * fine; i++) {
        const x = Math.round(X((i / fine - l.from) / l.count)) + 0.5, isBar = i % fine === 0, isBeat = i % (fine / 4) === 0
        g.fillStyle = isBar ? '#ffffff48' : isBeat ? '#ffffff20' : '#ffffff0b'
        if (i) g.fillRect(x, isBeat ? 0 : TOP, 1, h)
        if (x > w - 20 || !(isBar || (isBeat && l.count <= 4))) continue
        g.fillStyle = isBar ? ink : soft; g.fillText(isBar ? `Mes. ${i / fine + 1}` : String((i / (fine / 4)) % 4 + 1), x + (i ? 6 : 2), 6)
      }
      g.fillStyle = coral; g.globalAlpha = !alive && start != null && replay == null ? 0.35 : 1
      for (const b of l.bars) { g.beginPath(); g.roundRect(X(b.x), TOP + 12 + b.y * (h - TOP - 34), Math.max(2, b.w * (w - PAD * 2) - 1), 9, 3); g.fill() }
      g.globalAlpha = 1
      const played = replay == null ? null : ((now - replay) / bar - l.from) / l.count
      if (played != null && played >= 0 && played <= 1) { g.fillStyle = sky; g.fillRect(X(played), TOP, 2, h - TOP) }
      if (l.head != null) { g.fillStyle = sky; g.fillRect(X(l.head), TOP, 2, h - TOP) }
      el.dataset.notes = String(capture.notes.length)
      el.dataset.length = String(Math.max(0, ...l.bars.map((b) => b.w)) * l.count)
      el.dataset.ahead = l.head == null ? '' : String((1 - l.head) * l.count)
      el.dataset.mode = replay != null ? 'réécoute' : alive ? 'jeu' : start != null ? 'attente' : 'repos'
      el.dataset.played = played == null ? '' : String(played * l.count)
      if (alive || start != null || replay != null) id = requestAnimationFrame(draw)
    }
    const redraw = (): void => { cancelAnimationFrame(id); draw() }
    const size = new ResizeObserver(redraw)
    size.observe(el)
    redraw()
    return () => { size.disconnect(); cancelAnimationFrame(id) }
  }, [capture, bpm, version, clock, running, replay])
  return <canvas ref={ref} className="live" role="img" aria-label="Phrase en cours" />
}
