import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { APP_NAME } from '../../shared/app.ts'
import { DRUMS, emptyGrid } from '../../shared/drums.ts'
import { flOpenPiano, flPattern } from '../../shared/fl.ts'
import type { Idea, Loaded, Note } from '../../shared/types.ts'
import { engine } from './audio.ts'
import { Capture, guessKind } from './capture.ts'
import { Drums } from './Drums.tsx'
import { Library } from './Library.tsx'
import { listenMidi, type Status } from './minilab.ts'
import { Piano } from './Piano.tsx'
import { sendToFl } from './fl-port.ts'
import { FlSetup } from './FlSetup.tsx'
import { LiveRoll } from './Roll.tsx'
import { both, chordName, EN, FR, keyName, NEXT, noteLabel, pc, scaleChords, SCALES } from './theory.ts'

const PC_KEYS = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon']
const ARPS = ['Aucun', 'Montant', 'Descendant', 'Aléatoire']
const clampBpm = (n: number): number => Math.min(220, Math.max(40, Math.round(n)))
const capture = new Capture()
const clock = (): number | null => engine.loopStart
const STATUS: Record<Status['state'], string> = { cherche: 'Recherche du clavier…', absent: 'Aucun clavier branché', occupé: 'Occupé : ferme FL Studio ou Analog Lab', refusé: 'Accès MIDI refusé', indisponible: 'Le MIDI ne répond pas sur cet ordinateur', prêt: 'Connecté, prêt à jouer' }

export function App({ data }: { data: Loaded }) {
  const [ideas, setIdeas] = useState(data.ideas)
  const [tonic, setTonic] = useState(9)
  const [scaleId, setScaleId] = useState('phrygien')
  const [arp, setArp] = useState('Aucun')
  const [bpm, setBpmState] = useState(90)
  const [bpmText, setBpmText] = useState('90')
  const [view, setView] = useState<'piano' | 'drums'>('piano')
  const [down, setDown] = useState<ReadonlySet<number>>(new Set())
  const [shown, setShown] = useState<number[]>([])
  const [degree, setDegree] = useState(0)
  const [phrase, setPhrase] = useState<Note[]>([])
  const [base, setBase] = useState(48)
  const [grid, setGrid] = useState(emptyGrid)
  const [step, setStep] = useState(-1)
  const [looping, setLooping] = useState(false)
  const [metro, setMetro] = useState(false)
  const [flSetup, setFlSetup] = useState(false)
  const [loops, setLoops] = useState<string[]>([])
  const [midi, setMidi] = useState<Status>({ state: 'cherche' })
  const [playing, setPlaying] = useState<{ id: string; start: number } | null>(null)
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(data.warning ? { text: data.warning } : null)
  const [buffer, setBuffer] = useState(data.settings.audioBuffer)
  const [latency, setLatency] = useState(0)
  const [bendOn, setBendOn] = useState(data.settings.bend)
  const [bend, setBend] = useState(0)

  const scale = SCALES.find((s) => s.id === scaleId)!
  const chords = useMemo(() => scaleChords(tonic, scale), [tonic, scale])
  const live = useRef({ bpm, grid, ideas, tonic, scale, bendOn, playing: null as string | null })
  live.current = { bpm, grid, ideas, tonic, scale, bendOn, playing: playing?.id ?? null }
  const downRef = useRef(new Set<number>())
  const playTimer = useRef(0)
  const say = useCallback((text: string, undo?: () => void) => setToast({ text, undo }), [])
  useEffect(() => { if (!toast || toast.text === data.warning) return; const t = setTimeout(() => setToast(null), toast.undo || toast.text.length > 60 ? 9000 : 4000); return () => clearTimeout(t) }, [toast, data.warning])

  /* ---------- Idées ---------- */
  const commit = useCallback((next: Idea[]) => {
    live.current.ideas = next
    setIdeas(next)
    window.bianca.saveIdeas(next).catch((e: Error) => say('Sauvegarde impossible : ' + e.message))
  }, [say])
  const addIdea = useCallback((p: Pick<Idea, 'kind' | 'key' | 'notes' | 'grid'>) => {
    const { ideas: list, bpm: tempo } = live.current
    let n = 1
    while (list.some((i) => i.name === `${p.kind} ${n}`)) n++
    commit([{ id: crypto.randomUUID(), name: `${p.kind} ${n}`, mood: 'À classer', bpm: tempo, fav: false, createdAt: new Date().toISOString(), ...p }, ...list])
    say(`« ${p.kind} ${n} » est gardée.`)
  }, [commit, say])
  const stopPlaying = useCallback(() => { clearTimeout(playTimer.current); engine.stopPlayback(); setPlaying(null) }, [])
  /** À appeler dès que la phrase affichée change : la réécouter n'aurait plus de sens. */
  const stopTake = useCallback(() => { if (live.current.playing === 'take') stopPlaying() }, [stopPlaying])
  const refresh = useCallback(() => setPhrase([...capture.notes]), [])
  const keep = useCallback(() => {
    stopTake()
    const notes = capture.snapshot(performance.now())
    if (!notes.length) return say('Joue d’abord quelques notes.')
    addIdea({ kind: guessKind(notes), key: keyName(live.current.tonic, live.current.scale), notes })
    capture.clear(true); refresh()
  }, [addIdea, say, stopTake, refresh])
  const keepGrid = useCallback(() => addIdea({ kind: 'Batterie', key: '', notes: [], grid: live.current.grid.map((r) => [...r]) }), [addIdea])

  /* ---------- Jeu ---------- */
  const on = useCallback((n: number, v: number) => {
    stopTake()
    engine.noteOn(n, v)
    capture.on(n, v, performance.now(), engine.loopStart, live.current.bpm)
    downRef.current.add(n)
    const held = [...downRef.current].sort((a, b) => a - b)
    setDown(new Set(held)); setShown(held); setPhrase([...capture.notes])
    setBase((b) => { while (n < b && b > 0) b -= 12; while (n > b + 24 && b < 96) b += 12; return b })
  }, [stopTake])
  const off = useCallback((n: number) => {
    if (!downRef.current.delete(n)) return
    engine.noteOff(n); capture.off(n, performance.now())
    setDown(new Set(downRef.current)); setPhrase([...capture.notes])
  }, [])
  // Accords à la souris : un nouveau clic relâche l'accord d'avant, au lieu de laisser ses minuteries couper le nouveau.
  const chordTimers = useRef<number[]>([]), chordHeld = useRef(new Set<number>())
  const playChord = (d: number): void => {
    chordTimers.current.forEach(clearTimeout); chordTimers.current = []
    for (const n of chordHeld.current) off(n)
    chordHeld.current.clear()
    const later = (f: () => void, ms: number): void => { chordTimers.current.push(window.setTimeout(f, ms)) }
    let notes = [...chords[d].notes]
    if (arp === 'Descendant') notes.reverse()
    if (arp === 'Aléatoire') notes = notes.map((n) => [Math.random(), n]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
    const gap = arp === 'Aucun' ? 0 : 30000 / bpm
    setDegree(d)
    notes.forEach((n, i) => { const go = (): void => { on(n, 88); chordHeld.current.add(n); later(() => { chordHeld.current.delete(n); off(n) }, gap ? gap * 0.9 : 700) }; if (gap && i) later(go, i * gap); else go() })
  }

  const setBpm = useCallback((v: number) => { const n = clampBpm(v); if (n === live.current.bpm) return setBpmText(String(n)); stopTake(); capture.retime(live.current.bpm, n, performance.now()); refresh(); live.current.bpm = n; setBpmState(n); setBpmText(String(n)); engine.setLoopBpm(n) }, [stopTake, refresh])
  const transport = useCallback((p: { drums?: boolean; metro?: boolean }) => {
    // Le temps démarre : la prochaine note doit se caler dessus, pas prolonger une phrase libre.
    if (!engine.running) capture.close(performance.now())
    engine.setTransport(p, () => live.current.grid, live.current.bpm, setStep)
    setLooping(engine.drumsOn); setMetro(engine.metroOn); setLoops(engine.layerIds)
    if (!engine.running) setStep(-1)
  }, [])
  const loop = (i: Idea): void => {
    // La première idée lancée donne le tempo ; les suivantes s'y adaptent.
    if (!engine.running) setBpm(i.bpm)
    engine.toggleLayer(i); transport({})
  }
  const stopLoops = (): void => { for (const id of engine.layerIds) engine.dropLayer(id); transport({ drums: false }) }
  /** Ce qui tourne en ce moment, batterie en cours comprise. */
  const stack = (): Idea[] => [
    ...ideas.filter((i) => loops.includes(i.id)),
    ...(looping && grid.some((r) => r.some(Boolean)) ? [{ id: '', name: 'En cours', mood: '', kind: 'Batterie' as const, key: '', bpm, fav: false, createdAt: '', notes: [], grid }] : [])
  ]
  const saveMidi = (list: Idea[], tempo: number): void => { window.bianca.exportMidi(list, tempo).then((f) => { if (f) say('Enregistré : ' + f) }, (e: Error) => say('Export impossible : ' + e.message)) }
  const toggleLoop = useCallback(() => transport({ drums: !engine.drumsOn }), [transport])
  const toggleMetro = useCallback(() => transport({ metro: !engine.metroOn }), [transport])

  useEffect(() => {
    engine.start()
    const wake = (): void => { void engine.ctx.resume() }
    addEventListener('pointerdown', wake); addEventListener('keydown', wake)
    const t = setInterval(() => setLatency(engine.latency), 2000)
    const stop = listenMidi({
      noteOn: (n, v) => { wake(); on(n, v) }, noteOff: off,
      pad: (i, v) => { wake(); if (i < DRUMS.length) engine.hit(i, v); else if (i === 6) toggleLoop(); else if (i === 7) keep() },
      fader: (i, v) => { if (i === 0) engine.setVolume('piano', v); if (i === 1) engine.setVolume('drums', v); if (i === 2) engine.setVolume('metro', v) },
      knob: (i, delta) => { if (i === 0) setBpm(live.current.bpm + delta) },
      bend: (v) => { const x = live.current.bendOn && Math.abs(v) > 0.03 ? v : 0; engine.setBend(x); setBend(x) }, sustain: (s) => engine.setSustain(s),
      status: (s) => { setMidi(s); if (s.state !== 'prêt') for (const n of [...downRef.current]) off(n) }
    })
    return () => { stop(); clearInterval(t); engine.stopLoop(); removeEventListener('pointerdown', wake); removeEventListener('keydown', wake) }
  }, [on, off, keep, toggleLoop, setBpm])

  useEffect(() => {
    const typing = (e: Event): boolean => e.target instanceof HTMLElement && e.target.matches('input, select, textarea')
    const played = new Map<string, number>()
    const kd = (e: KeyboardEvent): void => {
      if (typing(e) || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return
      const i = PC_KEYS.indexOf(e.code)
      if (i >= 0) { e.preventDefault(); if (!e.repeat) { played.set(e.code, 60 + i); on(60 + i, 90) } }
      else if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) toggleLoop() }
      else if (e.code === 'KeyN') { if (!e.repeat) toggleMetro() }
      else if (e.code === 'Enter' && !(e.target as HTMLElement).matches('button')) keep()
    }
    const ku = (e: KeyboardEvent): void => { const n = played.get(e.code); if (n != null) { played.delete(e.code); off(n) } else if (e.code === 'Space' && !typing(e) && !document.querySelector('dialog[open]')) e.preventDefault() }
    const blur = (): void => { for (const n of played.values()) off(n); played.clear() }
    addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('blur', blur)
    return () => { removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('blur', blur) }
  }, [on, off, keep, toggleLoop, toggleMetro])

  const listen = (id: string, idea: Pick<Idea, 'notes' | 'grid' | 'bpm'>): void => {
    const again = playing?.id === id
    stopPlaying()
    if (again) return
    if (id === 'take') { capture.close(performance.now()); refresh() }
    const { start, end } = engine.play(idea)
    setPlaying({ id, start }); playTimer.current = window.setTimeout(stopPlaying, end - performance.now() + 250)
  }
  const swapGrid = (next: boolean[][], text: string): void => {
    const old = grid
    setGrid(next)
    if (old.some((r) => r.some(Boolean)) && JSON.stringify(old) !== JSON.stringify(next)) say(text, () => { setGrid(old); setToast(null) })
  }
  /** Le tempo de la grille n'est repris que si rien d'autre ne tourne : sinon il changerait sous tes doigts. */
  const openGrid = (g: boolean[][], t: number): void => { swapGrid(g.map((r) => [...r]), 'Grille remplacée.'); if (!metro && !loops.length) setBpm(t) }
  const toFl = async (i: Idea): Promise<void> => {
    try {
      const ready = await (i.grid ? window.bianca.flStatus() : window.bianca.flPiano(i))
      if (ready !== 'ok' || !(await sendToFl(i.grid ? flPattern(i) : flOpenPiano(i)))) return setFlSetup(true)
      say(i.grid ? 'Envoyé dans le pattern choisi dans FL. S’il contient déjà de la batterie, choisis-en un vide et renvoie.'
        : 'Prêt : fais Ctrl+Alt+Y dans le Piano roll de FL. La première fois après l’ouverture de FL, lance plutôt « Bianca » dans le menu des scripts du Piano roll.')
    } catch (e) { say('Envoi impossible : ' + (e as Error).message) }
  }
  const remove = (i: Idea): void => {
    if (loops.includes(i.id)) loop(i)
    if (playing?.id === i.id) stopPlaying()
    const at = live.current.ideas.findIndex((x) => x.id === i.id)
    commit(live.current.ideas.filter((x) => x.id !== i.id))
    say(`« ${i.name} » est supprimée.`, () => { const l = [...live.current.ideas]; l.splice(Math.min(at, l.length), 0, i); commit(l); setToast(null) })
  }

  const chord = shown.length > 1 ? chordName(shown) : null
  return (
    <div className="app">
      <div className="side">
        <strong className="brand">{APP_NAME}</strong>
        <nav aria-label="Espaces">
          <button type="button" aria-current="page">Expérience</button>
          {['Projets', 'Mastering', 'Apprendre'].map((n) => <button key={n} type="button" disabled>{n}<small>Bientôt</small></button>)}
        </nav>
        <div className="status">
          <div className={'device ' + (midi.state === 'prêt' ? 'ok' : '')}><strong>{midi.state === 'prêt' ? midi.name : 'MiniLab 3'}</strong><span>{STATUS[midi.state]}</span></div>
          <details><summary>Raccourcis</summary>
            <p><b>Pads 1 à 6</b> batterie<br /><b>Pad 7</b> lancer la boucle<br /><b>Pad 8</b> garder l’idée<br /><b>Potard 1</b> tempo<br /><b>Fader 1</b> volume piano<br /><b>Fader 2</b> volume batterie<br /><b>Fader 3</b> volume métronome</p>
            <p><b>Q S D F…</b> piano<br /><b>Espace</b> boucle<br /><b>N</b> métronome<br /><b>Entrée</b> garder l’idée</p>
          </details>
          <button type="button" onClick={() => setFlSetup(true)}>Relier FL Studio</button>
          <details><summary>Son : {latency ? `${latency} ms` : 'réglages'}</summary>
            <label>Tampon audio
              <select value={buffer} onChange={(e) => { const v = +e.target.value; setBuffer(v); void window.bianca.saveSettings({ audioBuffer: v, bend: bendOn }); say('Appliqué au prochain démarrage.', () => window.bianca.relaunch()) }}>
                <option value={0}>Automatique</option><option value={512}>512</option><option value={256}>256</option><option value={128}>128</option>
              </select></label>
            <label className="check"><input type="checkbox" checked={bendOn} onChange={(e) => { const v = e.target.checked; setBendOn(v); engine.setBend(0); setBend(0); void window.bianca.saveSettings({ audioBuffer: buffer, bend: v }) }} />Bande de pitch active</label>
            <p>Tampon plus petit : plus réactif. Si le son craque, remonte d’un cran.</p>
          </details>
        </div>
      </div>

      <main>
        <header>
          <h1>Expérience</h1>
          <label>Tonique<select value={tonic} onChange={(e) => setTonic(+e.target.value)}>{FR.map((_, i) => <option key={i} value={i}>{both(i)}</option>)}</select></label>
          <label>Gamme<select value={scaleId} onChange={(e) => setScaleId(e.target.value)}>{SCALES.map((s) => <option key={s.id} value={s.id}>{s.name}, {s.mood}</option>)}</select></label>
          <label>Arpège<select value={arp} onChange={(e) => setArp(e.target.value)}>{ARPS.map((a) => <option key={a}>{a}</option>)}</select></label>
          <div className="tempo"><label htmlFor="bpm">Tempo</label><div>
            <button type="button" aria-label="Ralentir" onClick={() => setBpm(bpm - 1)}>−</button>
            <input id="bpm" inputMode="numeric" value={bpmText} onChange={(e) => setBpmText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} onBlur={() => setBpm(Number(bpmText) || bpm)} />
            <button type="button" aria-label="Accélérer" onClick={() => setBpm(bpm + 1)}>+</button></div></div>
        </header>

        <div className="bar">
          <button type="button" className="pill" aria-pressed={view === 'piano'} onClick={() => setView('piano')}>Piano</button>
          <button type="button" className="pill" aria-pressed={view === 'drums'} onClick={() => setView('drums')}>Batterie</button>
          <span className="grow" />
          <span className="dots" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} className={step >= 0 && Math.floor(step / 4) === i ? 'lit' : ''} />)}</span>
          <button type="button" aria-pressed={metro} onClick={toggleMetro}>{metro ? '■ Métronome' : '▶ Métronome'}</button>
          <button type="button" aria-pressed={looping} onClick={toggleLoop}>{looping ? '■ Arrêter la boucle' : '▶ Lancer la batterie'}</button>
        </div>

        {view === 'piano' ? <>
          <section className="harmony">
            <div className="now"><strong>{chord?.name ?? (shown.length ? EN[pc(shown[0])] : '–')}</strong>
              <span>{shown.length > 1 ? `${chord ? chord.fr + ' : ' : ''}${[...new Set(shown.map(both))].join(', ')}` : shown.length ? noteLabel(shown[0]) : 'Joue une touche ou un accord'}</span>{bend !== 0 && <span className="blue">Pitch {bend > 0 ? '+' : '−'}{Math.abs(bend * 2).toFixed(1).replace('.', ',')} demi-ton</span>}</div>
            <div className="chords"><div className="title"><b>Accords de la gamme</b><span className="blue">Contour bleu : bonne suite possible</span></div>
              <div className="chord-row">{chords.map((c, i) => { const active = c.notes.join() === shown.join(); return (
                <button key={i} type="button" className={active ? 'on' : NEXT[degree].includes(i) ? 'next' : ''} onClick={() => playChord(i)}><b>{c.name}</b><small>{c.fr.replace(' majeur', '').replace('mineur', 'm').replace('diminué', 'dim').replace('augmenté', 'aug')}</small></button>) })}</div></div>
          </section>
          <Piano base={base} down={down} tonic={tonic} scale={scale} on={on} off={off} />
        </> : <Drums grid={grid} step={looping ? step : -1} hit={(i) => engine.hit(i)} keep={keepGrid} clear={() => swapGrid(emptyGrid(), 'Grille vidée.')}
          toggle={(r, c) => { if (!grid[r][c] && !looping) engine.hit(r); setGrid((g) => g.map((x, i) => (i === r ? x.map((v, j) => (j === c ? !v : v)) : x))) }}
          load={(g, t) => openGrid(g, t)} />}

        <section className="capture">
          <div className="bar"><b>Ta phrase</b><span className="grow" />
            <button type="button" disabled={!phrase.length} onClick={() => listen('take', { notes: capture.snapshot(performance.now()), bpm })}>{playing?.id === 'take' ? 'Arrêter' : 'Réécouter'}</button>
            <button type="button" disabled={!capture.hasPrevious} title="Reprendre une phrase d’avant, même effacée" onClick={() => { stopTake(); capture.previous(); refresh() }}>Précédente</button>
            <button type="button" disabled={!phrase.length} onClick={() => { stopTake(); capture.removeLast(); refresh() }}>Ôter la dernière</button>
            <button type="button" disabled={!phrase.length} onClick={() => { stopTake(); capture.clear(); refresh() }}>Effacer</button>
            <button type="button" className="main" onClick={keep}>Garder cette idée</button></div>
          <LiveRoll capture={capture} bpm={bpm} version={phrase} clock={clock} running={metro || looping || loops.length > 0} replay={playing?.id === 'take' ? playing.start : null} />
          <p className="mute">{phrase.length ? phrase.slice(-12).map((x) => noteLabel(x.n)).join('  ') : metro || looping || loops.length ? 'Joue : la phrase se cale sur la mesure en cours.' : 'Sans métronome, ta première note donne le temps 1.'}</p>
        </section>
      </main>

      <Library ideas={ideas} playing={playing?.id ?? null} start={playing?.start} play={(i) => listen(i.id, i)} remove={remove}
        change={(id, p) => commit(live.current.ideas.map((i) => (i.id === id ? { ...i, ...p } : i)))}
        exportMidi={(i) => saveMidi([i], i.bpm)} loops={loops} loop={loop} stopLoops={stopLoops} drums={looping} toFl={toFl}
        dragAll={() => window.bianca.dragMidi(stack(), bpm)} exportAll={() => saveMidi(stack(), bpm)}
        loadGrid={(i) => { openGrid(i.grid!, i.bpm); setView('drums') }} />

      {flSetup && <FlSetup close={() => setFlSetup(false)} />}
      {toast && <div className="toast" role="status"><span>{toast.text}</span>{toast.undo && <button type="button" onClick={toast.undo}>{toast.text.startsWith('Appliqué') ? 'Redémarrer' : 'Annuler'}</button>}<button type="button" className="icon" aria-label="Fermer" onClick={() => setToast(null)}>✕</button></div>}
    </div>
  )
}
