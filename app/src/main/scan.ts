import { createHash } from 'node:crypto';
import { createReadStream, rmSync } from 'node:fs';
import { rm, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { Readable } from 'node:stream';
import { nativeImage } from 'electron';
import { PICTURES } from '../engine/scan';
import { ScanDesk, type Into } from '../engine/scandesk';
import type { PhoneWay, ScanInto } from '../shared/types';
import type { PointedAt } from './live';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With {
  /** Where scans wait until they are sent along. No agent may read here. */
  folder: string;
  /** The name of what this is for; it throws when the window may not use it. */
  session: (id: string) => string;
  project: (path: string) => string;
  /** The link with the phone. It lets phones in, and gives what they ask to the desk. */
  way: (desk: ScanDesk) => Promise<PhoneWay>;
  /** The code is out of sight. */
  left: () => void;
  forWindow: (p: PointedAt) => { id: string; label: string; picture?: string };
  tell: () => void;
}

export function handleScans(handle: Handle, w: With) {
  const desk = new ScanDesk(w.folder, () => w.tell());
  const place = (into: ScanInto): Into => ('session' in into
    ? { key: into.session, name: w.session(into.session) }
    : { key: `new-${createHash('sha256').update(into.project).digest('hex').slice(0, 16)}`, name: w.project(into.project) });
  handle('scan-open', async (into: ScanInto) => { const at = place(into); const way = await w.way(desk); desk.open(at); return way; });
  handle('scan-close', () => w.left());
  // a file on this computer comes as its place, something pasted as what is in it
  handle('scan-add', async (into: ScanInto, name: string, from: string | Uint8Array) => {
    const at = place(into);
    if (typeof from !== 'string') return desk.put(at, String(name), Readable.from([Buffer.from(from)]));
    if (!(await stat(from)).isFile()) throw Error('This is a folder. Add the files in it.');
    return desk.put(at, basename(from), createReadStream(from));
  });
  const shown = new Map<string, PointedAt>();
  handle('scan-list', (into: ScanInto) => desk.list(place(into).key).map((k) => {
    const shot = !shown.has(k.id) && PICTURES.includes(k.ext) ? nativeImage.createFromPath(k.files.at(-1)!) : null;
    const p = shown.get(k.id) ?? { id: k.id, label: k.label, files: k.files, scan: true as const, ...(shot && !shot.isEmpty() ? { picture: shot.resize({ width: 360 }).toDataURL() } : {}) };
    shown.set(k.id, p);
    return w.forWindow(p);
  }));
  // left out by the person: it can be private, so it doesn't stay behind
  handle('scan-drop', async (id: string) => { shown.delete(id); await Promise.all((desk.gone(id)?.files ?? []).map((f) => rm(f, { force: true }))); });
  return {
    /** What nobody sent before the program closed can be private, so it doesn't stay behind. Only for the one program that runs: a second start would throw away what waits in the first. */
    clear: () => { try { rmSync(w.folder, { recursive: true, force: true, maxRetries: 3 }); } catch { /* a file that is held stays until the next start: the program opens anyway */ } },
    sent: (id: string) => { shown.delete(id); desk.gone(id); },
  };
}
