import { useEffect, useRef } from 'react'
import { DRUMS, GRIDS } from '../../shared/drums.ts'

interface Props { grid: boolean[][]; step: number; toggle(r: number, c: number): void; load(g: boolean[][], bpm: number): void; clear(): void; hit(i: number): void; keep(): void }

export function Drums({ grid, step, toggle, load, clear, hit, keep }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  // La tête de lecture est déplacée sans redessiner les 96 cases.
  useEffect(() => { ref.current?.style.setProperty('--step', String(step)); ref.current?.classList.toggle('playing', step >= 0) }, [step])
  return (
    <section className="drums">
      <div className="bar">
        <span className="mute">Partir d’une grille</span>
        {GRIDS.map((g) => <button key={g.name} type="button" className="pill" onClick={() => load(g.grid, g.bpm)}>{g.name}</button>)}
        <span className="grow" />
        <button type="button" onClick={clear}>Vider</button>
        <button type="button" className="main" onClick={keep} disabled={!grid.some((r) => r.some(Boolean))}>Garder cette grille</button>
      </div>
      <div className="steps-wrap"><div className="steps" ref={ref}>
        <div className="head" />
        {DRUMS.map((d, r) => (
          <div className="line" key={d.name}>
            <button type="button" className="name" onClick={() => hit(r)}>{d.name}</button>
            {grid[r].map((on, c) => <button key={c} type="button" className={(on ? 'step on' : 'step') + (c % 8 > 3 ? ' alt' : '')} aria-pressed={on} aria-label={`${d.name}, pas ${c + 1}`} onClick={() => toggle(r, c)} />)}
          </div>
        ))}
      </div></div>
    </section>
  )
}
