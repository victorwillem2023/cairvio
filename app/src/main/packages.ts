import { ASIDE, asideName, asideOf, begunWith, isNews, Packages, practicePackages } from '../engine/packages';
import type { Store } from '../engine/store';
import type { Update } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  store: () => Store;
  /** In practice nothing is asked on the web. `bare`: a project that was made here in the last days, before its first work is saved: nothing in it is old yet. */
  demo: boolean;
  bare: (project: string) => boolean;
  known: (project: string) => string;
  /** Newer versions of repos of the person that are on this computer. */
  here: (project: string) => Promise<Record<string, string>>;
  start: (project: string, words: string, title: string, about: unknown) => string;
}

/** The packages with a newer version. A press starts a session; nothing is changed from here. */
export function handlePackages(handle: Handle, { store, demo, bare, known, here, start }: Needs) {
  const packages = new Packages(here);
  const all = (project: string) => (bare(project) ? Promise.resolve([]) : demo ? Promise.resolve(practicePackages()) : packages.of(known(project)));
  const news = async (project: string) => (await all(project)).filter((u) => isNews(u, store().aside(project, asideName(u))));
  const aside = (project: string, list: Update[]) => { for (const u of list) store().setAside(project, asideName(u), asideOf(u)); };
  handle('packages', news);
  handle('packages-start', async (project: string, names: string[], kind: Update['kind']) => {
    const { words, title, about, took } = begunWith(await news(project), Array.isArray(names) ? names.map(String) : [], kind);
    const id = start(known(project), words, title, about);
    // the session has them now
    aside(project, took);
    return id;
  });
  handle('packages-later', async (project: string, only?: Pick<Update, 'name' | 'kind'>[]) => aside(known(project), (await news(project)).filter((u) => !Array.isArray(only) || only.some((o) => o.name === u.name && o.kind === u.kind))));
}

/** Everything that was set aside about packages is one line on the page that lists it. */
export function oneLine<T extends { id: string; at: number }>(list: T[]): (T | { id: string; at: number })[] {
  const mine = list.filter((a) => a.id.startsWith(ASIDE));
  return mine.length ? [...list.filter((a) => !mine.includes(a)), { id: ASIDE, at: Math.max(...mine.map((a) => a.at)) }] : list;
}
