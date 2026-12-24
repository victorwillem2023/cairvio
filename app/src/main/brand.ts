import { BrowserWindow } from 'electron';
import type { BrandShelf, Designer } from '../engine/brand';
import { USE } from '../engine/brand';
import { coloursOf, svgOf, type Brand, type Checked, type Logo, type NameIdea } from '../shared/brand';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
const GONE = 'This was made again meanwhile. Open it again.', STEPS = 20;
const said = (v: unknown, most = 1000) => String(v ?? '').trim().slice(0, most);

/** The name, the logo and the way a project talks: made by an agent, chosen by the person, and only put in the app by a session. */
export function handleBrand(handle: Handle, { shelf, designer, check, known, letters, start }: {
  shelf: BrandShelf; designer: Designer; check: (name: string) => Promise<Checked>; known: (project: string) => string;
  letters: (project: string, family: string) => Promise<string | null>; start: (project: string, words: string, title: string, about: unknown) => string;
}) {
  /** Going on also when the person looks at something else meanwhile. */
  const busy = new Map<string, { what: NonNullable<Brand['busy']>; done: Promise<void> }>();
  const once = (project: string, what: NonNullable<Brand['busy']>, run: () => Promise<void>) => {
    const now = busy.get(project);
    if (now) { if (now.what === what && what !== 'part') return now.done; throw Error('An agent is still busy with this brand.'); }
    const done = run().finally(() => busy.delete(project));
    busy.set(project, { what, done });
    return done;
  };
  const view = (project: string): Brand => { const now = busy.get(project); return { ...shelf.get(project), ...(now ? { busy: now.what } : {}) }; };
  const logoIn = (project: string, name: string) => { const l = shelf.get(known(project)).logos.find((x) => x.name === name); if (!l) throw Error(GONE); return l; };
  const put = (project: string, name: string, how: (l: Logo) => Logo) => shelf.change(project, (b) => ({ ...b, logos: b.logos.map((l) => (l.name === name ? how(l) : l)) }));
  const looking = new Map<string, Promise<void>>();

  handle('brand', (project: string) => view(known(project)));
  /** Waits for what is going on, and starts nothing. */
  handle('brand-wait', async (project: string) => { await busy.get(known(project))?.done; return view(project); });
  handle('brand-make', async (project: string, feel: string) => {
    shelf.get(known(project)); // a brand that can't be read can't be kept either: no agent works for nothing
    await once(project, 'brand', async () => {
      const made = await designer.make(project, said(feel));
      shelf.change(project, ({ names, picked: { name } }) => ({ ...made, at: Date.now(), names, picked: { ...(name ? { name } : {}) } }));
    });
    return view(project);
  });
  handle('brand-redraw', async (project: string, logo: string, part: string, wish: string) => {
    const now = logoIn(project, logo), w = said(wish), p = said(part, 30);
    if (!w) throw Error('Say first what should change.');
    if (p && !now.shapes.some((s) => s.part === p)) throw Error(GONE);
    await once(project, 'part', async () => {
      const shapes = await designer.redraw(project, now, p, w);
      logoIn(project, logo);
      put(project, logo, (l) => ({ ...l, shapes, before: [...(l.before ?? []), l.shapes].slice(-STEPS) }));
    });
    return view(project);
  });
  handle('brand-undo', (project: string, logo: string) => {
    logoIn(project, logo);
    if (busy.has(project)) throw Error('An agent is still busy with this brand.');
    put(project, logo, ({ before = [], ...l }) => ({ ...l, shapes: before.at(-1) ?? l.shapes, ...(before.length > 1 ? { before: before.slice(0, -1) } : {}) }));
    return view(project);
  });
  handle('brand-pick', (project: string, what: 'logo' | 'slogan' | 'name', value: string) => {
    const b = shelf.get(known(project)), v = String(value);
    const there = what === 'logo' ? b.logos.some((l) => l.name === v) : what === 'slogan' ? b.slogans.some((s) => s.text === v) : what === 'name' && b.names.some((n) => n.name === v);
    if (!there) throw Error(GONE);
    shelf.change(project, (now) => ({ ...now, picked: { ...now.picked, [what]: v } }));
    return view(project);
  });
  handle('brand-names', async (project: string, about: string) => {
    shelf.get(known(project));
    await once(project, 'names', async () => {
      const more = await designer.names(project, said(about), shelf.get(project).names.map((n) => n.name));
      shelf.change(project, (b) => ({ ...b, names: [...more.filter((m) => !b.names.some((n) => n.name === m.name)), ...b.names].slice(0, 40) }));
    });
    return view(project);
  });
  handle('brand-check', async (project: string, name: string) => {
    shelf.get(known(project));
    const n = said(name, 40), key = `${project}\n${n.toLowerCase()}`;
    if (!n) throw Error('Type a name first.');
    const run = looking.get(key) ?? (async () => {
      const checked = await check(n);
      shelf.change(project, (b) => {
        const same = (x: NameIdea) => x.name.toLowerCase() === n.toLowerCase();
        return { ...b, names: b.names.some(same) ? b.names.map((x) => (same(x) ? { ...x, checked } : x)) : [{ name: n, why: '', but: '', checked }, ...b.names] };
      });
    })().finally(() => looking.delete(key));
    looking.set(key, run);
    await run;
    return view(project);
  });
  handle('brand-letters', (project: string) => { const { letters: family } = shelf.get(known(project)); return family ? letters(project, family) : null; });
  handle('brand-use', (project: string) => {
    const b = shelf.get(known(project)), logo = b.logos.find((l) => l.name === b.picked.logo), c = coloursOf(b);
    if (!logo) throw Error('Choose a logo first.');
    return start(project, USE, 'Put the brand in the app', {
      ...(b.picked.name ? { name: b.picked.name } : {}), ...(b.picked.slogan ? { slogan: b.picked.slogan } : {}),
      logo: { idea: logo.why, svg: svgOf(logo.shapes, c), appIcon: svgOf(logo.shapes, c, true) },
      colours: b.colours, ...(b.letters ? { letters: b.letters } : {}), howItTalks: b.tone,
    });
  });
}

/** A picture of a page Cairvio made itself. Nothing in it runs or loads. */
export async function photoOf(html: string, size: { width: number; height: number }): Promise<Uint8Array> {
  const win = new BrowserWindow({ ...size, useContentSize: true, show: false, frame: false, webPreferences: { offscreen: { deviceScaleFactor: 1 }, sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false } });
  try {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    await new Promise((r) => { setTimeout(r, 300); });
    return (await win.webContents.capturePage()).toPNG();
  } finally { win.destroy(); }
}
