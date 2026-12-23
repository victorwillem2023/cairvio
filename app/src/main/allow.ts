import { allowing, doAllow, measure, planAllow, renamePart, takeSpeed, takeUnused, type AllowShelf } from '../engine/allow';
import type { Asked } from '../engine/grow';
import { answeredKeys } from '../engine/reach';
import type { Allowing, OldOnes, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  shelf: AllowShelf;
  ask: Asked;
  known: (project: string) => string;
  /** Practice changes nothing in a real project. */
  mayChange: (project: string) => string;
  sessions: () => SessionInfo[];
  start: (project: string, words: string, title: string, about: unknown) => string;
}

/** Said by the buttons. What it is about stands in a file, because those names come from the project. */
export const LOOK_UP = '/work Look up whether my app may use one source, and write that in licences in cairvio.json. Read the terms on the page of whoever makes it, and give that page. When you can’t find it, leave it unchecked. Tell me in one sentence what I may and may not do.';
export const TAKE_OUT = '/work I want one source out of my app. Make a plan first: what I lose, and what could do its job instead. Take its entry out of cairvio.json too.';
export const CLEAN: Record<OldOnes['id'], string> = {
  layers: '/work Solve one old exception: a part of my app that uses a part it shouldn’t. Everything keeps working the same. Then take it out of the baseline.',
  sizes: '/work Solve one old exception: a file that got too big. Split it along what changes together, and everything keeps working the same. Then lower it in the baseline.',
  copies: '/work Solve one old exception: the same code in two places. Give it one home, and everything keeps working the same. Then take it out of the baseline.',
  unused: '/work Solve one old exception: code that nothing uses. Check first that nothing needs it, then take it out, also from the list of unused code.',
};
const TITLES: Record<OldOnes['id'], string> = { layers: 'Untangle', sizes: 'Split', copies: 'Make one of', unused: 'Take out' };

/** What the app may do: which services and data it uses, and the limits it stays under. */
export function handleAllow(handle: Handle, { shelf, ask, known, mayChange, sessions, start }: Needs) {
  /** Goes on also when the person looks at something else meanwhile, and runs once. */
  const busy = new Map<string, Promise<void>>();
  const once = (project: string, run: () => Promise<void>) => {
    const now = busy.get(project) ?? run().finally(() => busy.delete(project));
    busy.set(project, now);
    return now;
  };
  const view = async (project: string): Promise<Allowing> => ({
    ...await allowing(project, shelf.get(project)),
    loose: sessions().flatMap((s) => (s.project === project && s.reach?.rules.length && !s.stages.includes('commit') && !s.heeded?.includes(answeredKeys({ what: 'rules', rules: s.reach.rules }, 'yes')[0]!) ? [{ session: s.id, title: s.title, rules: s.reach.rules }] : [])),
    ...(busy.has(project) ? { measuring: true as const } : {}),
  });

  handle('allow', (project: string) => view(known(project)));
  handle('allow-plan', async (project: string, source: string | null) => {
    const { text: _t, before: _b, hosts: _h, ...plan } = await planAllow(known(project), source === null ? null : String(source), shelf.get(project));
    return plan;
  });
  handle('allow-yes', async (project: string, source: string | null, stamp: string) => {
    await doAllow(mayChange(project), source === null ? null : String(source), String(stamp), shelf.get(project));
    return view(project);
  });
  handle('allow-source', async (project: string, id: string, what: 'look' | 'out') => {
    const s = (await allowing(known(project), shelf.get(project))).sources.find((x) => x.id === id);
    if (!s) throw Error('This isn’t in your app anymore. Open the page again.');
    const about = { source: s.name, ...(s.hosts.length ? { hosts: s.hosts.map((h) => h.host) } : {}), ...(s.files.length ? { files: s.files.slice(0, 40) } : {}), usedIn: s.parts, ...(s.licence ? { licence: s.licence } : {}), ...(s.terms ? { terms: s.terms } : {}) };
    return start(project, what === 'out' ? TAKE_OUT : LOOK_UP, `${what === 'out' ? 'Take out' : 'Look up'}: ${s.name}`.slice(0, 80), about);
  });
  handle('allow-clean', async (project: string, kind: OldOnes['id'], id: string) => {
    const item = (await allowing(known(project), shelf.get(project))).old.find((o) => o.id === kind)?.items?.find((i) => i.id === id);
    if (!item) throw Error('This is solved already. Open the page again.');
    return start(project, CLEAN[kind], `${TITLES[kind]}: ${item.say}`.slice(0, 80), { exception: item.id });
  });
  handle('allow-rename', async (project: string, path: string, name: string) => {
    await renamePart(mayChange(project), String(path), String(name));
    return view(project);
  });
  handle('allow-measure', async (project: string) => {
    await once(mayChange(project), async () => shelf.keep(project, await measure(project, ask)));
    return view(project);
  });
  handle('allow-take', async (project: string, what: 'speed' | 'unused') => {
    mayChange(project);
    if (busy.has(project)) throw Error('Cairvio is still measuring. Try it again in a moment.');
    await once(project, async () => shelf.keep(project, await (what === 'speed' ? takeSpeed : takeUnused)(project, ask)));
    return view(project);
  });
}
