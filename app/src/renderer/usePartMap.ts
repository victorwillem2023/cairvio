import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { kindsOf, lookIn, NOTHING_KEPT, type Edit, type KeptChange, type MapNow, type NewPart, type PartNow, type Spot } from '../shared/partmap';
import type { Piece } from '../shared/rounds';
import type { SessionInfo } from '../shared/types';
import { said } from './Notes';

const { cairvio } = window;
/** What just happened, and how to take it back. */
export interface Told { text: string; undo?: () => void }

export type PartMapNow = ReturnType<typeof usePartMap>;

/** The parts of a project with everything that can be done to them. `sessions`: an agent can have changed a page when one of them did something. */
export function usePartMap(project: string | undefined, sessions: SessionInfo[]) {
  const [at, setAt] = useState<{ of: string; now: MapNow } | null>(null);
  const [why, setWhy] = useState('');
  const [told, setTold] = useState<Told | null>(null);
  const open = useRef(project), asked = useRef(0);
  open.current = project;
  const read = useCallback(async () => {
    if (!project) return;
    const nth = ++asked.current;
    try { const now = await cairvio.map.get(project); if (open.current === project && nth === asked.current) setAt({ of: project, now }); } catch (e) { if (open.current === project) setWhy(said(e)); }
  }, [project]);
  const pace = sessions.map((s) => `${s.id}${s.state}`).join();
  useEffect(() => { void read(); }, [read, pace]);
  useEffect(() => {
    const back = () => void read();
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [read]);
  useEffect(() => (project ? () => { cairvio.map.leave(project).catch(() => undefined); } : undefined), [project]);
  useEffect(() => { if (!told) return; const t = setTimeout(() => setTold(null), 9000); return () => clearTimeout(t); }, [told]);

  const now = at && at.of === project ? at.now : null, pieces = now?.pieces;
  const looked = useMemo(() => lookIn(pieces ?? []), [pieces]);
  /** Does it, and says why when it didn't work. `undefined`: it didn't. */
  const run = async <T,>(what: () => Promise<T>): Promise<T | undefined> => { setWhy(''); try { return await what(); } catch (e) { setWhy(said(e)); void read(); return undefined; } };
  const local = (how: (n: MapNow) => MapNow) => setAt((a) => (a && a.of === project ? { ...a, now: how(a.now) } : a));
  const put = ({ piece }: PartNow) => { asked.current += 1; local((n) => ({ ...n, pieces: n.pieces.some((p) => p.key === piece.key) ? n.pieces.map((p) => (p.key === piece.key ? piece : p)) : [...n.pieces, piece] })); };
  const keep = async (change: KeptChange) => { const kept = await run(() => cairvio.map.keep(project!, change)); if (kept) local((n) => ({ ...n, kept })); };
  const back = async (key: string) => { await run(() => cairvio.map.back(project!, key)); await read(); };
  return {
    project, now, pieces: pieces ?? [], looked, kept: now?.kept ?? NOTHING_KEPT, game: now?.game ?? false, kinds: useMemo(() => kindsOf(now?.game ?? false, now?.kept.groups), [now?.game, now?.kept.groups]),
    why, setWhy, told, tell: (text: string, undo?: () => void) => setTold({ text, ...(undo ? { undo: () => { setTold(null); undo(); } } : {}) }), hush: () => setTold(null), read,
    keep, back,
    place: (spots: Record<string, Spot>) => { local((n) => ({ ...n, kept: { ...n.kept, at: { ...n.kept.at, ...spots } } })); void keep({ at: spots }); },
    /** `says`: what stands there afterwards, with a way back. */
    edit: async (key: string, e: Edit, says?: string) => {
      const p = await run(() => cairvio.map.edit(project!, key, e));
      if (p) { put(p); if (says) setTold({ text: says, undo: () => { setTold(null); void back(key); } }); }
      return p;
    },
    /** Out of a small thing: that one leaves the list it stood in. */
    grow: async (key: string, text: string) => { const p = await run(() => cairvio.map.edit(project!, key, { grow: text })); if (p) put(p); return p; },
    make: async (part: NewPart) => { const p = await run(() => cairvio.map.make(project!, part)); if (p) put(p); return p; },
    remove: async (p: Piece) => {
      if (await run(async () => { await cairvio.map.remove(project!, p.key); return true; }) === undefined) return false;
      await read();
      setTold({ text: `“${p.name}” is thrown away.`, undo: () => { setTold(null); void back(p.key); } });
      return true;
    },
  };
}
