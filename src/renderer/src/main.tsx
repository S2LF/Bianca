import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import './styles.css'

const root = createRoot(document.getElementById('root')!)
window.bianca.load().then(
  (data) => root.render(<App data={data} />),
  (e) => root.render(<p style={{ padding: 32 }}>Impossible de charger tes idées : {String(e.message)}. Rien n’a été modifié.</p>)
)
