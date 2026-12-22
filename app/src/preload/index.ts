import { contextBridge, ipcRenderer } from 'electron';
import type { Api } from '../shared/types';

const on = <T>(name: string) => (cb: (value: T) => void) => {
  const run = (_e: unknown, value: T) => cb(value);
  ipcRenderer.on(name, run);
  return () => { ipcRenderer.off(name, run); };
};

const api: Api = {
  projects: () => ipcRenderer.invoke('projects'),
  addProject: () => ipcRenderer.invoke('add-project'),
  cards: (project) => ipcRenderer.invoke('cards', project),
  sessions: () => ipcRenderer.invoke('sessions'),
  open: (id) => ipcRenderer.invoke('open', id),
  begin: (what) => ipcRenderer.invoke('begin', what),
  say: (id, text) => ipcRenderer.invoke('say', id, text),
  answer: (id, question, keys) => ipcRenderer.invoke('answer', id, question, keys),
  stop: (id) => ipcRenderer.invoke('stop', id),
  terminal: (id) => ipcRenderer.invoke('terminal', id),
  patch: (id, tree, path) => ipcRenderer.invoke('patch', id, tree, path),
  picture: (id, picture) => ipcRenderer.invoke('picture', id, picture),
  onView: on('view'),
  onSessions: on('sessions'),
};
contextBridge.exposeInMainWorld('cairvio', api);
