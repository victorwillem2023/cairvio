import { useEffect, useRef, useSyncExternalStore } from 'react';
import { makeRegister, type Left, type Offers } from '../shared/offers';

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
