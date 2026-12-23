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
  agents: () => ipcRenderer.invoke('agents'),
  pickAgent: (agent) => ipcRenderer.invoke('pick-agent', agent),
  cards: (project) => ipcRenderer.invoke('cards', project),
  advice: (project) => ipcRenderer.invoke('advice', project),
  review: {
    next: (project) => ipcRenderer.invoke('review-next', project),
    start: (project, id) => ipcRenderer.invoke('review-start', project, id),
    later: (project, id) => ipcRenderer.invoke('review-later', project, id),
  },
  linked: {
    list: (project) => ipcRenderer.invoke('linked', project),
    open: (project, repo) => ipcRenderer.invoke('linked-open', project, repo),
    update: (project, repo) => ipcRenderer.invoke('linked-update', project, repo),
  },
  whole: (project) => ipcRenderer.invoke('whole', project),
  docs: {
    list: (project) => ipcRenderer.invoke('docs', project),
    read: (project, path) => ipcRenderer.invoke('doc', project, path),
    compare: (project, path) => ipcRenderer.invoke('doc-compare', project, path),
    settle: (project, path, points) => ipcRenderer.invoke('doc-settle', project, path, points),
  },
  made: { list: (project) => ipcRenderer.invoke('made', project), open: (session, id) => ipcRenderer.invoke('made-open', session, id) },
  studio: {
    list: (project) => ipcRenderer.invoke('studio', project),
    make: (project, shape, words) => ipcRenderer.invoke('studio-make', project, shape, words),
    again: (id, version, words, three) => ipcRenderer.invoke('studio-again', id, version, words, three),
    stop: (id) => ipcRenderer.invoke('studio-stop', id),
    drop: (id) => ipcRenderer.invoke('studio-drop', id),
    note: (id, note) => ipcRenderer.invoke('studio-note', id, note),
    unnote: (id, note) => ipcRenderer.invoke('studio-unnote', id, note),
    edit: (id, version, html) => ipcRenderer.invoke('studio-edit', id, version, html),
    undo: (id, version) => ipcRenderer.invoke('studio-undo', id, version),
    save: (id, version, how) => ipcRenderer.invoke('studio-save', id, version, how),
    build: (id, version) => ipcRenderer.invoke('studio-build', id, version),
    onChange: on('drawing'),
  },
  starting: {
    list: () => ipcRenderer.invoke('starting'),
    begin: (words) => ipcRenderer.invoke('starting-begin', words),
    answer: (id, q, answer) => ipcRenderer.invoke('starting-answer', id, q, answer),
    where: (pick) => ipcRenderer.invoke('starting-where', pick),
    make: (id, name) => ipcRenderer.invoke('starting-make', id, name),
    looks: (id) => ipcRenderer.invoke('starting-looks', id),
    pick: (id, version) => ipcRenderer.invoke('starting-pick', id, version),
    agree: (id) => ipcRenderer.invoke('starting-agree', id),
    build: (id, card) => ipcRenderer.invoke('starting-build', id, card),
    drop: (id) => ipcRenderer.invoke('starting-drop', id),
    onChange: on('starting'),
  },
  settings: {
    read: (project) => ipcRenderer.invoke('settings', project),
    save: (project, rules, stamp) => ipcRenderer.invoke('settings-save', project, rules, stamp),
    before: (project, phase) => ipcRenderer.invoke('settings-before', project, phase),
    who: (project) => ipcRenderer.invoke('settings-who', project),
    askings: () => ipcRenderer.invoke('askings'),
    ask: (project, id) => ipcRenderer.invoke('ask', project, id),
    commands: () => ipcRenderer.invoke('commands'),
  },
  sessions: () => ipcRenderer.invoke('sessions'),
  open: (id) => ipcRenderer.invoke('open', id),
  begin: (what) => ipcRenderer.invoke('begin', what),
  say: (id, text, pointed) => ipcRenderer.invoke('say', id, text, pointed ?? []),
  answer: (id, question, keys) => ipcRenderer.invoke('answer', id, question, keys),
  stop: (id) => ipcRenderer.invoke('stop', id),
  terminal: (id) => ipcRenderer.invoke('terminal', id),
  patch: (id, tree, path) => ipcRenderer.invoke('patch', id, tree, path),
  picture: (id, picture) => ipcRenderer.invoke('picture', id, picture),
  app: {
    open: (id, at) => ipcRenderer.invoke('app-open', id, at),
    start: (id, at) => ipcRenderer.invoke('app-start', id, at),
    close: () => ipcRenderer.invoke('app-close'),
    put: (place) => ipcRenderer.invoke('app-put', place),
    cover: (on) => ipcRenderer.invoke('app-cover', on),
    back: () => ipcRenderer.invoke('app-back'),
    reload: () => ipcRenderer.invoke('app-reload'),
    point: () => ipcRenderer.invoke('app-point'),
    faults: () => ipcRenderer.invoke('app-faults'),
    onState: on('app'),
  },
  onView: on('view'),
  onSessions: on('sessions'),
  onShow: on('show'),
};
contextBridge.exposeInMainWorld('cairvio', api);
