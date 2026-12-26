import { contextBridge, ipcRenderer } from 'electron';
import type { BarApi } from '../shared/types';

const on = <T>(name: string) => (cb: (value: T) => void) => { const run = (_e: unknown, value: T) => cb(value); ipcRenderer.on(name, run); return () => { ipcRenderer.off(name, run); }; };

/** All that the bar on top of Godot can do. It can't reach the rest of the program. */
const api: BarApi = {
  tall: (px) => ipcRenderer.send('bar-tall', px), back: () => ipcRenderer.send('bar-back'),
  draw: () => ipcRenderer.send('bar-draw'), undraw: () => ipcRenderer.send('bar-undraw'), unmark: () => ipcRenderer.send('bar-unmark'),
  drawn: (line) => ipcRenderer.send('bar-drawn', line), picture: (full, thumb) => ipcRenderer.send('bar-picture', full, thumb),
  say: (words) => ipcRenderer.send('bar-say', words), stop: () => ipcRenderer.send('bar-stop'), undo: () => ipcRenderer.send('bar-undo'),
  job: (what) => ipcRenderer.send('bar-job', what), card: (what) => ipcRenderer.send('bar-card', what),
  whoFold: (folded) => ipcRenderer.send('who-fold', folded), whoCall: (role) => ipcRenderer.send('who-call', role),
  whoSession: (id) => ipcRenderer.send('who-session', id), whoTall: (px) => ipcRenderer.send('who-tall', px), onWho: on('who'),
  onCard: on('card'), onWhich: on('which'), onJob: on('job'), onNow: on('now'), onDrawing: on('drawing'), onMoving: on('moving'), onBusy: on('busy'), onPicture: on('picture'), onSaid: on('said'),
};
contextBridge.exposeInMainWorld('bar', api);
