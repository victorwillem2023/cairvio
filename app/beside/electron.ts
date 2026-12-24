/// <reference types="vite/client" />
import { pack, unpack } from '../src/shared/pack';

/**
 * Stands in for Electron in the page of a live copy, so src/preload/index.ts works there as it is. What the page asks goes over the
 * line that also brings the changes.
 */
const hot = import.meta.hot!;
type Heard = (e: unknown, value: unknown) => void;
const heard = new Map<string, Set<Heard>>();
const waiting = new Map<number, { done: (v: unknown) => void; fail: (e: Error) => void; name: string }>();
// the window that shows this page counts what goes wrong by what the page reports
hot.on('vite:error', (e) => console.error(e.err.message));
let last = Math.floor(Math.random() * 1e6) * 1000;

hot.on('cairvio:out', (text: string) => {
  const m = unpack(text) as { id?: number; value?: unknown; error?: string; name?: string };
  if (m.name) {
    if (m.name === 'app') appNews(m.value as { url: string });
    for (const cb of heard.get(m.name) ?? []) cb(null, m.value);
    return;
  }
  const w = waiting.get(m.id ?? -1);
  if (!w) return;
  waiting.delete(m.id!);
  if (m.error === undefined) w.done(m.value); else w.fail(Error(`Error invoking remote method '${w.name}': Error: ${m.error}`));
});

/** The app inside the copy: the real window lays a page of its own over the room for it, and here a frame does that. */
let frame: HTMLIFrameElement | null = null;
let url = '';
let place: { x: number; y: number; width: number; height: number; phone: boolean } | null = null;
let covered = false;
function lay() {
  if (!place || !url || covered) { frame?.style.setProperty('display', 'none'); return; }
  if (!frame) { frame = document.createElement('iframe'); frame.title = 'The practice app'; document.body.append(frame); }
  if (frame.dataset.url !== url) { frame.dataset.url = url; frame.src = url; }
  const zoom = Math.max(0.25, Math.min(1, place.width / (place.phone ? 390 : 1280)));
  frame.style.cssText = `position:fixed;border:0;background:#fff;transform-origin:0 0;left:${place.x}px;top:${place.y}px;width:${place.width / zoom}px;height:${place.height / zoom}px;transform:scale(${zoom});border-radius:${place.phone ? 18 / zoom : 0}px`;
}
function appNews(s: { url: string }) { url = s.url; lay(); }

const HERE: Record<string, (value: never) => unknown> = {
  'app-put': (p: typeof place) => { place = p; lay(); },
  'app-cover': (on: boolean) => { covered = on; lay(); },
  'app-reload': () => { if (frame) frame.src = url; },
  // pointing at the app inside the app: the page it would happen in is out of sight
  'app-point': () => null,
};

export const ipcRenderer = {
  invoke: (name: string, ...args: unknown[]) => new Promise((done, fail) => {
    if (HERE[name]) { done(HERE[name](args[0] as never)); return; }
    if (name === 'app-close') { url = ''; place = null; lay(); }
    // JSON makes a null of what was left out
    while (args.length && args.at(-1) === undefined) args.pop();
    const id = ++last;
    waiting.set(id, { done, fail, name });
    hot.send('cairvio:in', pack({ id, name, args }));
  }),
  on: (name: string, cb: Heard) => { heard.set(name, (heard.get(name) ?? new Set()).add(cb)); },
  off: (name: string, cb: Heard) => { heard.get(name)?.delete(cb); },
};
export const contextBridge = { exposeInMainWorld: (name: string, api: unknown) => { (window as unknown as Record<string, unknown>)[name] = api; } };
/** A page never hears where a file of the person is, so every file here is one without a place. */
export const webUtils = { getPathForFile: (_file: File) => '' };
