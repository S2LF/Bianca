import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/types.ts'

const api: Api = {
  load: () => ipcRenderer.invoke('load'),
  saveIdeas: (ideas) => ipcRenderer.invoke('ideas:save', ideas),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  exportMidi: (ideas, bpm) => ipcRenderer.invoke('midi:export', ideas, bpm),
  dragMidi: (ideas, bpm) => ipcRenderer.send('midi:drag', ideas, bpm),
  flInstall: () => ipcRenderer.invoke('fl:install'),
  flPiano: (idea) => ipcRenderer.invoke('fl:piano', idea),
  flStatus: () => ipcRenderer.invoke('fl:status'),
  relaunch: () => ipcRenderer.send('relaunch')
}
contextBridge.exposeInMainWorld('bianca', api)
