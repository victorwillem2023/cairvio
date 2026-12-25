import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { listDocs, movedSince, readDoc } from '../engine/docs';
import { choices } from '../engine/intent';
import { reopen, type Shelf } from '../engine/made';
import { withChoices } from '../engine/pointed';
import type { Session, Tools } from '../engine/session';
import type { Store } from '../engine/store';
import type { Agent, Card, Made, MadeBy, PageCheck, Point } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  store: () => Store;
  open: Map<string, Session>;
  shelf: Shelf;
  eyes: { page: (project: string, path: string, text: string) => Promise<Point[]> };
  notes: string;
  known: (path: string) => string;
  toolsFor: (agent?: Agent) => Tools;
  start: (project: string, text: string, card: Card | null, title?: string, send?: (id: string) => string) => string;
}

export const markOf = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16);

/** Docs listing/comparison and the Collection ("made") endpoints. */
export function handleDocs(handle: Handle, { store, open, shelf, eyes, notes, known, toolsFor, start }: Needs): void {
  handle('docs', (project: string) => listDocs(known(project)));
  handle('doc', async (project: string, path: string) => {
    const text = await readDoc(known(project), path);
    const check = store().page(project, path, markOf(text));
    return { text, ...(check ? { check: { ...check, old: await movedSince(project, check.points, check.at) } } : {}) };
  });

  const comparing = new Map<string, Promise<PageCheck>>();
  handle('doc-compare', async (project: string, path: string) => {
    const text = await readDoc(known(project), path);
    const key = `${project}\n${path}\n${markOf(text)}`;
    const asked = comparing.get(key) ?? eyes.page(project, path, text).then(async (points) => {
      const check = { at: Date.now(), points };
      if (await readDoc(project, path).catch(() => '') === text) store().keepPage(project, path, markOf(text), check);
      return check;
    }).finally(() => comparing.delete(key));
    comparing.set(key, asked);
    return asked;
  });

  handle('doc-settle', async (project: string, path: string, points: Point[]) => {
    const text = await readDoc(known(project), path);
    const found = store().page(project, path, markOf(text))?.points ?? [];
    const chosen = found.map((p, i): Point => { const right = points[i]?.right; return right === 'asked' || right === 'code' ? { ...p, right } : p; });
    if (!chosen.some((p) => p.right)) throw Error('Choose first which side is right.');
    const code = chosen.some((p) => p.right === 'asked');
    const words = `${code ? '/work' : '/docs'} Make ${path} and the code say the same. Do what I chose for each point.`;
    return start(project, words, null, `${code ? 'Match the app to its page' : 'Correct the page'}: ${path.split('/').at(-1)!.replace(/\.md$/, '')}`, (id) => {
      const folder = join(notes, id);
      mkdirSync(folder, { recursive: true });
      const file = join(folder, `choices-${Date.now()}.json`);
      writeFileSync(file, choices(chosen, path));
      return withChoices(words, file);
    });
  });

  registerMade(handle, { store, open, shelf, known, toolsFor });
}

function registerMade(handle: Handle, { store, open, shelf, known, toolsFor }: Pick<Needs, 'store' | 'open' | 'shelf' | 'known' | 'toolsFor'>): void {
  handle('made', (project: string): MadeBy[] => store().sessions.filter((s) => s.project === known(project)).flatMap((s) => {
    const pages = s.stages.includes('commit') ? (s.changes ?? []).flatMap((c) => c.areas.flatMap((a) => a.files)).filter((f) => /^docs\/.+\.md$/.test(f.path) && f.kind !== 'gone') : [];
    const things = [...(s.made ?? []), ...pages.map((f): Made => ({ id: `page ${f.path}`, kind: 'page', name: f.name, path: f.path }))];
    return things.length ? [{ session: s.id, title: s.title, at: s.updated, things }] : [];
  }).sort((a, b) => b.at - a.at));

  const saved = new Map<string, ReturnType<Tools['history']>>();
  handle('made-open', async (id: string, thing: string) => {
    const info = store().sessions.find((s) => s.id === id);
    if (!info) return '';
    const live = open.get(id)?.thing(thing);
    const kept = live || await shelf.get(id, thing);
    if (kept || !info.agentId) return kept;
    const lines = saved.get(id) ?? toolsFor(info.agent).history(info.agentId, info.beside?.folder ?? info.project);
    saved.delete(id);
    saved.set(id, lines);
    lines.catch(() => saved.delete(id));
    if (saved.size > 6) saved.delete(saved.keys().next().value!);
    return reopen(await lines.catch(() => []), thing);
  });
}
