import { ipcRenderer } from 'electron';
import type { EverywhereApi } from '../shared/everywhere';

/** The person's projects on all their computers. */
export const everywhere = (on: <T>(name: string) => (cb: (value: T) => void) => () => void): EverywhereApi => ({
  online: () => ipcRenderer.invoke('online'), connect: () => ipcRenderer.invoke('online-connect'), get: () => ipcRenderer.invoke('online-get'), stop: () => ipcRenderer.invoke('online-stop'),
  bring: (address) => ipcRenderer.invoke('online-bring', address), keys: (path) => ipcRenderer.invoke('online-keys', path), onlyHere: () => ipcRenderer.invoke('only-here'), put: (path) => ipcRenderer.invoke('online-put', path),
  now: () => ipcRenderer.invoke('everywhere'), together: (to) => ipcRenderer.invoke('everywhere-together', to), sync: () => ipcRenderer.invoke('everywhere-sync'), cards: (path, mine) => ipcRenderer.invoke('everywhere-cards', path, mine),
  send: (session) => ipcRenderer.invoke('everywhere-send', session), goOn: (path, topic) => ipcRenderer.invoke('everywhere-go-on', path, topic),
  onDoing: on('everywhere-doing'), onChange: on('everywhere'),
});
