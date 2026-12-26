import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { planOf, type JourneyNow, type Plan } from '../shared/journey';
import type { Piece, When } from '../shared/rounds';
import { said } from './Notes';
import type { PartMapNow } from './usePartMap';

const { cairvio } = window;
type Whens = Record<string, When | null>;
const at = (p: Piece, when: When | null): Piece => { const { when: _, ...rest } = p; return when ? { ...rest, when } : rest; };

/** The line of this project. What the person moves stands there at once, and the pages follow. */
export function useJourney(map: PartMapNow) {
  const project = map.project!, [now, setNow] = useState<JourneyNow | null>(null), [ahead, setAhead] = useState<Whens>({}), nth = useRef(0), here = useRef(true);
  const read = useCallback(async () => { const n = ++nth.current; try { const j = await cairvio.map.journey(project); if (here.current && n === nth.current) setNow(j); } catch (e) { if (here.current) map.setWhy(said(e)); } }, [project]);
  // read again whenever the pages were: an agent or a player can have been there
  useEffect(() => { here.current = true; void read(); return () => { here.current = false; }; }, [read, map.now?.pieces]);
  const pieces = useMemo(() => map.pieces.map((p) => (p.key in ahead ? at(p, ahead[p.key]!) : p)), [map.pieces, ahead]);
  /** One after another, so a quick second move sees what the first one wrote. */
  const queue = useRef(Promise.resolve()), whens = useRef<Whens>({});
  whens.current = Object.fromEntries(pieces.map((p) => [p.key, p.when ?? null]));
  const wasOf = (keys: string[]): Whens => Object.fromEntries(keys.map((k) => [k, whens.current[k] ?? null]));
  const save = (to: Whens, was: Whens) => {
    setAhead((a) => ({ ...a, ...to }));
    queue.current = queue.current.then(async () => {
      let why = '';
      try { await cairvio.map.when(project, to, was); } catch (e) { why = said(e); }
      if (!here.current) return;
      await map.read();
      if (why) map.setWhy(why);
      setAhead((a) => Object.fromEntries(Object.entries(a).filter(([k, w]) => !(k in to) || w !== to[k])));
    });
  };
  return {
    ready: now !== null, plays: now?.plays ?? [], pieces, plan: planOf(now?.plan ?? null, pieces, map.game),
    /** `says`: what stands there afterwards, with a way back. */
    put: (to: Whens, says?: string) => { const was = wasOf(Object.keys(to)); save(to, was); if (says) map.tell(says, () => save(was, to)); },
    keep: async (by: Partial<Plan>) => {
      const was = now?.plan ?? null, base = was ?? { unit: planOf(null, [], map.game).unit, long: 10, feel: [] }, to = { ...base, ...by };
      nth.current++;
      setNow((n) => n && { ...n, plan: to });
      queue.current = queue.current.then(async () => { try { await cairvio.map.plan(project, to, was); } catch (e) { map.setWhy(said(e)); void read(); } });
    },
  };
}
export type JourneyMap = ReturnType<typeof useJourney>;
