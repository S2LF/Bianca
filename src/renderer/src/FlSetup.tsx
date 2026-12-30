import { useEffect, useRef, useState } from 'react'
import { FL_PORT, flPing } from '../../shared/fl.ts'
import type { FlScript } from '../../shared/types.ts'
import { flPort, sendToFl } from './fl-port.ts'

/** Mise en place du lien avec FL Studio, une seule fois. Chaque étape se vérifie toute seule quand c'est possible. */
export function FlSetup({ close }: { close(): void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [script, setScript] = useState<FlScript | null>(null)
  const [port, setPort] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => {
    ref.current?.showModal()
    const look = (): void => { void window.bianca.flStatus().then(setScript); void flPort().then((p) => setPort(!!p)) }
    look()
    const t = setInterval(look, 1500)
    return () => clearInterval(t)
  }, [])
  const install = (): void => {
    window.bianca.flInstall().then((r) => { setScript(r); setNote(r === 'ok' ? '' : 'Dossier de FL Studio introuvable dans Documents\\Image-Line.') }, (e: Error) => setNote('Installation impossible : ' + e.message))
  }
  const ping = (): void => { void sendToFl(flPing()).then((ok) => setNote(ok ? 'Message envoyé. FL doit afficher « Bianca : lien actif, tout est pret. » en haut à gauche.' : 'Le port Bianca n’existe pas encore.'), (e: Error) => setNote('Envoi impossible : ' + e.message)) }
  return (
    <dialog ref={ref} onClose={close} aria-labelledby="fl-title">
      <h2 id="fl-title">Relier Bianca à FL Studio</h2>
      <p>À faire une seule fois. Ensuite, un clic coche ta batterie dans le pattern, et tes accords ou mélodies n’attendent plus qu’un raccourci dans le Piano roll.</p>
      <ol>
        <li><b>Le script.</b> {script === 'ok' ? <span className="blue">Installé et à jour ✓</span> : <button type="button" className="main" onClick={install}>Installer le script</button>}</li>
        <li><b>Le câble virtuel.</b> {port ? <span className="blue">Port « {FL_PORT} » trouvé ✓</span> : <>Installe loopMIDI, ouvre-le, écris <b>{FL_PORT}</b> dans « New port-name », puis clique sur <b>+</b>. <button type="button" onClick={() => window.open('https://www.tobias-erichsen.de/software/loopmidi.html')}>Page de loopMIDI</button></>}</li>
        <li><b>Dans FL,</b> Options puis MIDI Settings : clique sur <b>Update MIDI scripts</b>, puis <b>Refresh device list</b>. Dans <b>Input</b>, choisis la ligne <b>{FL_PORT}</b>, allume <b>Enable</b> et règle <b>Controller type</b> sur <b>Bianca</b>.</li>
        <li><b>Essai.</b> <button type="button" onClick={ping} disabled={!port}>Tester le lien</button></li>
        <li><b>Pour le piano,</b> une fois par ouverture de FL : dans le Piano roll, lance <b>Bianca</b> depuis le menu des scripts. Ensuite, <b>Ctrl+Alt+Y</b> suffit.</li>
      </ol>
      {note && <p role="status">{note}</p>}
      <p className="mute">Tes canaux sont reconnus à leur nom : kick, snare, clap, hat, open hat, conga.</p>
      <div className="bar"><span className="grow" /><button type="button" onClick={() => ref.current?.close()}>Fermer</button></div>
    </dialog>
  )
}
