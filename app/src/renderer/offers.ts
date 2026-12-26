import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Turn } from '../shared/meaning';
import { fitting, kindsNow, makeRegister, type Left, type Offers, type Register } from '../shared/offers';
import type { Scene } from '../shared/spoken';

/** Everything that can be asked of Cairvio in this window, said by whoever can do it. */
export const offers = makeRegister();

/**
 * A page says what it can do while it is open. `own.list` and `own.run` can be new ones every time the page is drawn: the newest
 * are used, and the page stays in its place.
 */
export function useOffers(own: Offers | null) {
  const now = useRef(own), owner = own?.owner;
  now.current = own;
  useEffect(() => (owner ? offers.put({ owner, get about() { return now.current?.about ?? ''; }, list: () => now.current?.list() ?? [], run: (name, fields) => { if (!now.current) throw Error('That isn’t there any more.'); return now.current.run(name, fields); } }, { from: 'cairvio' }) : undefined), [owner]);
}

let shown: Left[] = [];
/** What a plugin or program offers that Cairvio had to leave out, with why, to show the person. */
export const useLeftOut = (): Left[] => useSyncExternalStore(offers.listen, () => { const next = offers.left(); if (JSON.stringify(next) !== JSON.stringify(shown)) shown = next; return shown; });

/**
 * Asks the plugins and programs that are on in a project what they can do, and puts that in. It starts their tools, so it is
 * called when somebody starts to talk, not when a project opens. What comes back takes them out and closes them.
 */
export async function linkPrograms(project: string): Promise<() => void> {
  const { cairvio } = window, said = await cairvio.offers.list(project);
  // the person said yes to each of them, exactly as it is: without that it isn't on, and isn't listed
  const outs = said.map((p) => offers.put({ owner: p.owner, about: p.about, list: () => p.offers, run: (name, fields) => cairvio.offers.run(project, p.owner, name, fields) }, { from: 'program', trusted: true }));
  return () => { for (const out of outs) out(); void cairvio.offers.close(project); };
}

/** Adds what pages, plugins and connected programs offer for this moment, hearing a program's name in these words or the turn before. */
export function withOffers(base: Scene, turns: readonly Turn[], said = '', reg: Pick<Register, 'all' | 'owners'> = offers): Scene {
  const fit = fitting(reg, { kinds: kindsNow(base), said: [turns.at(-1)?.said ?? '', said].filter(Boolean).join(' ') });
  return { ...base, ...(fit.offers.length ? { offers: fit.offers } : {}), ...(fit.others.length ? { others: fit.others } : {}) };
}

/** Starts linking a project's programs while listening is on, and gives back the cleanup that closes them (also if stopped mid-load). */
export function startPrograms(on: boolean, project: string, link: (p: string) => Promise<() => void> = linkPrograms): () => void {
  if (!on || !project) return () => undefined;
  let gone = false, out: (() => void) | undefined;
  void link(project).then((close) => { if (gone) close(); else out = close; }, () => undefined);
  return () => { gone = true; out?.(); };
}

/** Links the project's plugins and programs while listening is on, and closes them when it stops or the project changes. */
export function useLinkedPrograms(on: boolean, project: string) {
  useEffect(() => startPrograms(on, project), [on, project]);
}
