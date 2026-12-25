import { BrowserWindow, session as sessions } from 'electron';
import { localAddress } from '../engine/live';
import type { Peek } from '../shared/types';

const FRESH = 60_000, PATIENCE = 9000, MOST = 40;
const SIZE = { width: 1280, height: 800 };
const kept = new Map<string, { at: number; peek: Promise<Peek | null> }>();
/** Addresses inside the person's own network. A page from the web has no business there. */
export const INSIDE = /^(?:localhost|0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|\[(?:::1?|f[cde]|::ffff))|\.(?:local|internal|home|lan)$/i;

const inHand = (title: string, shot: Electron.NativeImage): Peek => ({ title: title.slice(0, 120), picture: `data:image/jpeg;base64,${shot.resize({ width: 760 }).toJPEG(82).toString('base64')}` });

/**
 * A picture of the page behind a link, for the bubble that shows while the person points at it. Pointing is not a click, so their own
 * app is never opened with their sign-in for it: `live` gives the page it shows already, and anything else is what a stranger would see.
 */
export async function peekAt(link: string, live: (link: string) => Promise<{ title: string; shot: Electron.NativeImage } | null>): Promise<Peek | null> {
  const own = localAddress(link);
  if (!own && !/^https:\/\//.test(link)) return null;
  const now = own ? await live(own).catch(() => null) : null;
  if (now && !now.shot.isEmpty()) return inHand(now.title, now.shot);
  const at = kept.get(link);
  if (at && Date.now() - at.at < (own ? 3000 : FRESH)) return at.peek;
  const peek = look(link, !own).catch(() => null);
  kept.delete(link);
  kept.set(link, { at: Date.now(), peek });
  if (kept.size > MOST) kept.delete(kept.keys().next().value!);
  return peek;
}

const guarded = new Set<string>();
/** A place that keeps nothing, where no page can ask for something or leave a file. */
export function guard(partition: string, web: boolean) {
  if (guarded.has(partition)) return;
  guarded.add(partition);
  const s = sessions.fromPartition(partition);
  s.setPermissionRequestHandler((_w, _p, allow) => allow(false));
  s.setPermissionCheckHandler(() => false);
  s.on('will-download', (e) => e.preventDefault());
  if (web) s.webRequest.onBeforeRequest((r, go) => { let host = ''; try { host = new URL(r.url).hostname; } catch { /* no address, no host */ } go({ cancel: !/^(?:https|wss|data|blob):/.test(r.url) || INSIDE.test(host) }); });
}

async function look(link: string, web: boolean): Promise<Peek | null> {
  const partition = web ? 'peek-web' : 'peek-app';
  guard(partition, web);
  const win = new BrowserWindow({ ...SIZE, show: false, webPreferences: { offscreen: true, partition, sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true, webgl: !web } });
  const page = win.webContents;
  page.setAudioMuted(true);
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  // a page of the web stays on the web, and their own app on this computer
  const stay = (e: { preventDefault: () => void; url: string }) => { if (web ? !/^https:/.test(e.url) : !localAddress(e.url)) e.preventDefault(); };
  page.on('will-navigate', stay);
  page.on('will-redirect', stay);
  try {
    const late = new Promise<void>((r) => setTimeout(r, PATIENCE));
    let failed = false;
    await Promise.race([page.loadURL(link).catch(() => { failed = true; }), late]);
    if (failed) return null;
    await new Promise((r) => setTimeout(r, 500));
    const shot = await Promise.race([page.capturePage(), late.then(() => null)]);
    if (!shot || shot.isEmpty()) return null;
    return inHand(page.getTitle(), shot);
  } finally { win.destroy(); }
}
