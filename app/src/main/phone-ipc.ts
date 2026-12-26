import { join } from 'node:path';
import { app, shell } from 'electron';
import { folderOf } from '../engine/changes';
import { onPath } from '../engine/computer';
import { findExpo } from '../engine/expo';
import { Gate, guardedBy } from '../engine/letin';
import { lanAddress } from '../engine/phone';
import { qrOf } from '../engine/qr';
import type { Session } from '../engine/session';
import type { LetInTo } from '../shared/letin';
import type { Play } from '../shared/played';
import type { Pointed } from '../shared/types';
import type { LiveApp, PointedAt } from './live';
import { routesOf, type Phone } from './phone';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
export type ExpoAt = { folder: string; whole: boolean; root: string };

interface Needs {
  phone: Phone;
  notes: string;
  demo: boolean;
  copy: boolean;
  live: () => LiveApp | null;
  wanted: () => string | null;
  sessionOf: (id: string) => Session;
  solve: (id: string, found: PointedAt | null, words: string) => Promise<Pointed | null>;
}

/** "On your phone", Expo detection, and Windows firewall gate IPC endpoints. */
export function handlePhone(handle: Handle, { phone, notes, demo, copy, live, wanted, sessionOf, solve }: Needs): { gate: Gate | null; expoOf: (id: string) => Promise<ExpoAt | null> } {
  const expoOf = async (id: string): Promise<ExpoAt | null> => {
    const s = sessionOf(id), root = s.info.beside?.folder || (s.topic && await folderOf(s.info.project, s.topic).catch(() => null)) || s.info.project;
    const found = await findExpo(root);
    return found ? { ...found, root } : null;
  };
  /** A try-out with a real phone: then practice is reached over the real network, and Windows has to let that phone in. */
  const own = demo && process.env.CAIRVIO_PHONE_ADDRESS === 'own';
  // Practice looks at nothing real and changes nothing. A live copy opens no door, so it has nothing to let in.
  const gate = (demo && !own) || copy ? null : new Gate({ folder: join(app.getPath('userData'), 'letin'), program: process.execPath, address: lanAddress });
  if (gate) guardedBy(gate);

  handle('phone-expo', async (id: string) => Boolean(await expoOf(id)));
  handle('phone-open', async (id: string) => {
    // the page of a live copy can be reached without its window, and nothing but a press there may open a port
    if (copy) return { ok: false, why: 'failed', detail: 'This is a live copy of Cairvio, and it stays on this computer.' };
    const s = sessionOf(id), address = demo && !own ? process.env.CAIRVIO_PHONE_ADDRESS : undefined;
    const { turn } = phone, expo = await expoOf(id);
    if (turn !== phone.turn) return { ok: false, why: 'failed' };
    // a project can have a site and an Expo app side by side: then what is open here goes to the phone
    const at = wanted() === id ? live()?.at ?? null : null;
    const opened = expo && (expo.whole || !at) ? await phone.openExpo(expo.folder, address) : await phone.open(at, s.info.project, s.topic ?? null, address);
    return opened.ok ? { ...opened, state: { ...opened.state, qr: qrOf(opened.state.url) } } : opened;
  });
  handle('letin-look', (to: LetInTo) => gate?.look(to === 'expo' ? onPath('node') : undefined) ?? { why: 'unsure' });
  handle('letin-open', () => { if (!gate) throw Error('Practice changes nothing on your computer.'); return gate.open(); });
  handle('letin-keep', (on: boolean) => { if (!gate) throw Error('Practice changes nothing on your computer.'); return gate.keep(on === true); });
  handle('letin-settings', (which: 'network' | 'firewall') => shell.openExternal(which === 'network' ? 'ms-settings:network-status' : 'windowsdefender://network/'));
  handle('phone-stop', () => phone.close());
  handle('phone-clear', () => phone.clear());
  handle('phone-play', (id: string, what: Play) => phone.play(what, sessionOf(id).info.project));
  handle('phone-routes', (id: string) => routesOf(sessionOf(id).info.project));
  handle('phone-solve', async (id: string, event: string) => solve(id, await phone.note(String(event), join(notes, id)), 'Something went wrong in the app on my phone. Find out why, and fix it.'));
  return { gate, expoOf };
}
