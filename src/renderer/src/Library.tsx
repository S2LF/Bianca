import { useEffect, useMemo, useRef, useState } from 'react'
import { DRUMS, soundOnly } from '../../shared/drums.ts'
import type { Idea } from '../../shared/types.ts'
import { Roll } from './Roll.tsx'

export const MOODS = ['À classer', 'Sombre', 'Triste', 'Rêveur', 'Dansant', 'Étrange', 'Joyeux', 'Tendu']
const FILTERS = ['Tout', 'Favoris', 'Mélodie', 'Accords', 'Batterie'] as const
const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

interface Props { ideas: Idea[]; playing: string | null; play(i: Idea): void; change(id: string, p: Partial<Idea>): void; remove(i: Idea): void; exportMidi(i: Idea): void; loadGrid(i: Idea): void; loops: string[]; loop(i: Idea): void; stopLoops(): void; dragAll(): void; exportAll(): void; drums: boolean; toFl(i: Idea): void; start?: number }

export function Library({ ideas, playing, play, change, remove, exportMidi, loadGrid, loops, loop, stopLoops, dragAll, exportAll, drums, toFl, start }: Props) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('Tout')
  const [q, setQ] = useState('')
  // Une idée qu'on vient de garder doit toujours se voir, même avec un filtre actif.
  const known = useRef(new Set(ideas.map((i) => i.id)))
  useEffect(() => {
    if (ideas.some((i) => !known.current.has(i.id))) { setFilter('Tout'); setQ('') }
    for (const i of ideas) known.current.add(i.id)
  }, [ideas])
  const shown = useMemo(() => {
    const words = plain(q).split(/\s+/).filter(Boolean)
    return ideas.filter((i) => (filter === 'Tout' || (filter === 'Favoris' ? i.fav : i.kind === filter)) && words.every((w) => plain(`${i.name} ${i.mood} ${i.key} ${i.kind} ${i.bpm}`).includes(w)))
  }, [ideas, filter, q])
  return (
    <aside className="library">
      <div className="title"><h2>Mes idées</h2><span className="mute">{shown.length} sur {ideas.length}</span></div>
      <input id="search" type="search" placeholder="Titre, ambiance, gamme, tempo…" aria-label="Chercher une idée" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters">{FILTERS.map((f) => <button key={f} type="button" className="pill" aria-pressed={f === filter} onClick={() => setFilter(f)}>{f}</button>)}</div>
      <div className="list">
        {!ideas.length && <p className="empty">Joue quelque chose, puis clique sur « Garder cette idée ». Elle apparaîtra ici, prête à glisser dans FL Studio.</p>}
        {!!ideas.length && !shown.length && <p className="empty">Aucune idée ne correspond.</p>}
        {shown.map((i) => (
          <article key={i.id}>
            <div className="top">
              <input className="rename" aria-label="Nom de l’idée" defaultValue={i.name} key={i.name} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
                onBlur={(e) => { const name = e.target.value.trim(); if (name && name !== i.name) change(i.id, { name }); else e.target.value = i.name }} />
              <button type="button" className={i.fav ? 'icon fav' : 'icon'} aria-pressed={i.fav} aria-label="Favori" onClick={() => change(i.id, { fav: !i.fav })}>★</button>
            </div>
            <Roll notes={i.notes} grid={i.grid} bpm={i.bpm} start={playing === i.id ? start : undefined} />
            {i.grid && <button type="button" onClick={() => loadGrid(i)}>Ouvrir dans la batterie</button>}
            <div className="meta"><span className="mute">{[i.key, `${i.bpm} BPM`].filter(Boolean).join(', ')}</span>
              <select aria-label="Ambiance" value={i.mood} onChange={(e) => change(i.id, { mood: e.target.value })}>{MOODS.map((m) => <option key={m}>{m}</option>)}</select></div>
            <div className="actions">
              <button type="button" className="icon" aria-label={playing === i.id ? 'Arrêter' : 'Écouter'} onClick={() => play(i)}>{playing === i.id ? '■' : '▶'}</button>
              <button type="button" className="icon loop" aria-pressed={loops.includes(i.id)} aria-label="En boucle" title="Tourne en boucle avec le reste. Entre au début de la mesure suivante." onClick={() => loop(i)}>⟳</button>
              <button type="button" className="drag" draggable title={i.grid ? 'À déposer sur un canal FPC : chaque son tombe sur son pad. Clic : enregistrer le .mid' : 'À déposer sur un canal ou dans le Piano roll. Clic : enregistrer le .mid'} onDragStart={(e) => { e.preventDefault(); window.bianca.dragMidi([i], i.bpm) }} onClick={() => exportMidi(i)}>{i.grid ? 'Kit vers FPC' : 'Piano vers FL'}</button>
                            <button type="button" className="icon" aria-label="Supprimer" onClick={() => remove(i)}>✕</button>
            </div>
            <button type="button" className="main" title={i.grid ? 'Coche les pas dans le pattern en cours, sur tes canaux' : 'Prépare les notes pour le Piano roll du canal choisi dans FL'} onClick={() => toFl(i)}>{i.grid ? 'Remplir le pattern FL' : 'Envoyer au Piano roll'}</button>
            {i.grid && <div className="sounds"><span className="mute">Ou glisse un son sur son canal</span>
              {DRUMS.map((d, k) => i.grid![k].some(Boolean) && <button key={d.name} type="button" draggable title={`À déposer sur ton canal ${d.name}. Notes sur Do5.`} onDragStart={(e) => { e.preventDefault(); window.bianca.dragMidi([soundOnly(i, k)], i.bpm) }} onClick={() => exportMidi(soundOnly(i, k))}>{d.name}</button>)}</div>}
          </article>
        ))}
      </div>
      {loops.length > 0 && <div className="stack">
        <b>En boucle</b>
        <p className="mute">{[...(drums ? ['Batterie en cours'] : []), ...ideas.filter((i) => loops.includes(i.id)).map((i) => i.name)].join(' + ')}</p>
        <div className="actions"><button type="button" className="drag" draggable title="Une piste par idée" onDragStart={(e) => { e.preventDefault(); dragAll() }} onClick={exportAll}>Ensemble vers FL</button><button type="button" onClick={stopLoops}>Arrêter</button></div>
      </div>}
    </aside>
  )
}
