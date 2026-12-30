import { app, BrowserWindow, dialog, ipcMain, nativeImage, session, shell } from 'electron'
import { readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { APP_NAME, DATA_DIR } from '../shared/app.ts'
import { toMidi } from '../shared/midi-file.ts'
import type { Idea, Settings } from '../shared/types.ts'
import { FlStudio } from './fl-studio.ts'
import flPianoScript from './fl/Bianca.pyscript?raw'
import flScript from './fl/device_Bianca.py?raw'
import { Store } from './store.ts'
import iconUrl from '../../build/icon.png?inline'

app.setName(APP_NAME)
const dataDir = process.env.BIANCA_DATA || join(app.getPath('appData'), DATA_DIR)
app.setPath('userData', dataDir)
const store = new Store(dataDir)
const icon = nativeImage.createFromDataURL(iconUrl)

// Le tampon audio se règle avant le démarrage de Chromium.
try {
  const buffer = Number((JSON.parse(readFileSync(join(dataDir, 'settings.json'), 'utf8')) as Settings).audioBuffer)
  if (buffer >= 64) app.commandLine.appendSwitch('audio-buffer-size', String(buffer))
} catch { /* pas encore de réglages */ }

const fileName = (ideas: Idea[], bpm: number): string =>
  (`${ideas.map((i) => `${i.kind === 'Batterie' ? 'Batterie' : 'Piano'} - ${i.name}${i.key ? ` ${i.key}` : ''}`).join(' + ')} ${bpm}`.replace(/♯/g, '#').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'idee') + '.mid'

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1400, height: 940, minWidth: 760, minHeight: 600, show: false,
    title: APP_NAME, icon, backgroundColor: '#1a161d', autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false }
  })
  win.once('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) void shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e) => { if (e.url !== win.webContents.getURL()) e.preventDefault() })
  const dev = process.env.ELECTRON_RENDERER_URL
  if (dev) void win.loadURL(dev)
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus() } })
  void app.whenReady().then(() => {
    // Seul le MIDI est autorisé : ni micro, ni caméra, ni notifications.
    // Chromium demande « midiSysex » même pour un accès MIDI simple.
    const allowed = (p: string): boolean => p === 'midi' || p === 'midiSysex'
    session.defaultSession.setPermissionRequestHandler((_w, p, done) => done(allowed(p)))
    session.defaultSession.setPermissionCheckHandler((_w, p) => allowed(p))

    ipcMain.handle('load', () => store.load())
    ipcMain.handle('ideas:save', (_e, ideas: Idea[]) => store.saveIdeas(ideas))
    ipcMain.handle('settings:save', (_e, s: Settings) => store.saveSettings(s))
    ipcMain.handle('midi:export', async (e, ideas: Idea[], bpm: number) => {
      const win = BrowserWindow.fromWebContents(e.sender)!
      const r = await dialog.showSaveDialog(win, { defaultPath: join(app.getPath('music'), fileName(ideas, bpm)), filters: [{ name: 'MIDI', extensions: ['mid'] }] })
      if (r.canceled || !r.filePath) return null
      await writeFile(r.filePath, toMidi(ideas, bpm))
      return r.filePath
    })
    // Glisser une idée vers FL Studio : on écrit le .mid, puis Windows prend le relais.
    ipcMain.on('midi:drag', async (e, ideas: Idea[], bpm: number) => {
      const dir = join(app.getPath('temp'), DATA_DIR)
      await mkdir(dir, { recursive: true })
      const file = join(dir, fileName(ideas, bpm))
      await writeFile(file, toMidi(ideas, bpm))
      e.sender.startDrag({ file, icon: icon.resize({ width: 48 }) })
    })
    const fl = new FlStudio(process.env.BIANCA_DOCUMENTS || app.getPath('documents'), flScript, flPianoScript)
    ipcMain.handle('fl:install', () => fl.install())
    ipcMain.handle('fl:piano', (_e, idea: Idea) => fl.preparePiano(idea))
    ipcMain.handle('fl:status', () => fl.status())
    ipcMain.on('relaunch', () => { void store.idle().then(() => { app.relaunch(); app.quit() }) })
    createWindow()
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow() })
  })
  // On ne quitte qu'une fois la dernière sauvegarde écrite.
  app.on('will-quit', (e) => { e.preventDefault(); void store.idle().then(() => app.exit(0)) })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
}
