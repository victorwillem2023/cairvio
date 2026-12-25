import { join } from 'node:path';
import type { Doing, EverywhereNow, Online } from '../shared/everywhere';
import type { Project } from '../shared/types';
import { practiceProject } from './practice';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface With { folder: string; open: (path: string) => Promise<Project>; doing: (d: Doing | null) => void; changed: (now: EverywhereNow) => void; start: (project: string, words: string, title: string) => string; known: (path: string) => string; first: () => string | undefined }
const DAY = 86_400_000;
const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });

/** Everything of this, made up: nothing is signed in, fetched or sent. */
export function practiceEverywhere(handle: Handle, { folder, open, doing, changed, start, known, first }: With): void {
  let on = false, signed = false, sent = false;
  const gone = new Set<string>(), here = [{ path: 'practice/lantern-boat', name: 'lantern-boat', steps: 3 }, { path: 'practice/frog-climb', name: 'frog-climb', steps: 4 }];
  const at = Date.now();
  const online = (): Online => (!signed ? { state: 'out', list: [] } : { state: 'in', who: 'practice', list: ([['dinner-planner', 0, false], ['garden-diary', 3, false], ['quiz-night', 9, true]] as const)
    .filter(([name]) => !gone.has(name)).map(([name, days, all]) => ({ key: `github.com/practice/${name}`, repo: `practice/${name}`, name, address: `https://github.com/practice/${name}.git`, open: all, at: at - days * DAY })) });
  const now = (): EverywhereNow => ({
    together: { on, busy: false, ...(on ? { repo: 'practice/cairvio-boards', at: Date.now() } : {}), stayed: on ? ['a film or file of over 95 MB in the drawing “Harbour at night”'] : [], clash: [] },
    here: [{ key: 'github.com/practice/practice', topic: 'shorter-loops', title: 'Shorter loops near water', steps: 2, files: 1, session: 'practice', path: 'practice', project: 'Practice', open: false, ...(sent ? { sent: true as const } : {}) }],
    elsewhere: on ? [{ key: 'github.com/practice/practice', topic: 'share-a-loop', title: 'Share a loop', steps: 1, files: 0, computer: 'STUDIO-PC', at: at - 3_600_000, sent: true as const, ...(first() ? { path: first()! } : {}) }] : [],
  });
  handle('online', online);
  handle('online-connect', async () => { doing({ say: 'Fill in this code on GitHub’s page', code: 'ABCD-1234' }); await wait(1500); signed = true; doing(null); return online(); });
  handle('online-get', () => { signed = true; return online(); });
  handle('online-stop', () => undefined);
  handle('online-bring', async (address: string) => {
    const name = /([\w.-]+?)(?:\.git)?$/.exec(address)?.[1] ?? 'project';
    for (const n of [12, 55, 100]) { doing({ say: `Bringing ${name} here, ${n}%` }); await wait(300); }
    const path = practiceProject(join(folder, name));
    gone.add(name);
    await open(path);
    doing(null);
    return { path, name, parts: ['loop-engine'], missed: [], packages: 'in' as const, keys: { names: ['CONTACT_EMAIL', 'AI_KEY'] }, boards: on };
  });
  handle('online-keys', () => undefined);
  handle('only-here', () => here);
  handle('online-put', async (path: string) => { await wait(400); here.splice(here.findIndex((h) => h.path === path), 1); return `https://github.com/${path}`; });
  handle('everywhere', now);
  handle('everywhere-together', (to: boolean) => { on = to === true; changed(now()); return now(); });
  handle('everywhere-sync', now);
  handle('everywhere-cards', now);
  handle('everywhere-send', () => { sent = true; return now(); });
  handle('everywhere-go-on', (path: string) => start(known(path), '/work Go on with “Share a loop”', 'Share a loop'));
}
