import { EN, FR, inScale, isBlack, noteLabel, octave, pc, type Scale } from './theory.ts'

interface Props { base: number; down: ReadonlySet<number>; tonic: number; scale: Scale; on(n: number, v: number): void; off(n: number): void }

export function Piano({ base, down, tonic, scale, on, off }: Props) {
  const notes = Array.from({ length: 25 }, (_, i) => base + i)
  let whites = 0
  return (
    <div className="piano-wrap">
      <div className="piano">
        {notes.map((n) => {
          const black = isBlack(n), c = pc(n) === 0 ? octave(n) : ''
          const cls = [black ? 'black' : 'white', down.has(n) && 'on', !inScale(n, tonic, scale) && 'out', pc(n - tonic) === 0 && 'tonic'].filter(Boolean).join(' ')
          const style = black ? { left: `calc(${(whites / 15) * 100}% - 2.2%)` } : undefined
          if (!black) whites++
          return (
            <button key={n} type="button" tabIndex={-1} className={cls} style={style} aria-label={noteLabel(n)}
              onPointerDown={(e) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); on(n, 90) }}
              onPointerUp={() => off(n)} onPointerCancel={() => off(n)}>
              <i />
              {!black && <span>{FR[pc(n)]}{c}<small>{EN[pc(n)]}{c}</small></span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
