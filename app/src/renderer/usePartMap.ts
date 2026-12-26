import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NOTHING, type Content } from '../shared/content';
import { kindsOf, lookIn, NOTHING_KEPT, type Edit, type KeptChange, type MapNow, type NewPart, type PartNow, type Spot } from '../shared/partmap';
import type { PartCode } from '../shared/partcode';
import type { NextVersion, Piece } from '../shared/rounds';
import type { SessionInfo } from '../shared/types';
import { said } from './Notes';
import { useMapInk } from './useMapInk';
import { useTeam } from './useTeam';

const { cairvio } = window;
/** What just happened, and how to take it back. */
export interface Told { text: string; undo?: () => void }

export type PartMapNow = ReturnType<typeof usePartMap>;

/** What the code says about the parts. It comes a moment after the pages. */
function useCodeOf(project: string | undefined) {
  const [real, setReal] = useState<{ of: string; by: Record<string, PartCode> } | null>(null), asked = useRef(0), open = useRef(project);
  open.current = project;
  const readCode = useCallback(async () => {
    if (!project) return;
    const nth = ++asked.current;
    // without git nobody can say anything about the code, so then nothing is said
    const by = await cairvio.map.code(project).catch(() => ({}));
    if (open.current === project && nth === asked.current) setReal({ of: project, by });
  }, [project]);
  return { by: real?.of === project ? real?.by : undefined, readCode };
}

/** What the files of a game hold. They are only read for a game, or when somebody opens that view. */
function useContent(project: string | undefined, wanted: boolean) {
  const [has, setHas] = useState<{ of: string; now: Content } | null>(null), kept = useRef(has), asked = useRef(0), open = useRef(project);
  kept.current = has; open.current = project;
  const readContent = useCallback(async () => {
    if (!project || !wanted) return;
    const nth = ++asked.current, mark = kept.current?.of === project ? kept.current.now.mark : '';
    // without git nothing can be read, and then the view says that there is nothing
    const now = await cairvio.map.content(project, mark).catch(() => NOTHING);
    if (now && open.current === project && nth === asked.current) setHas({ of: project, now });
  }, [project, wanted]);
  return { content: has?.of === project ? has?.now : undefined, readContent };
}

interface ForNext { project: string | undefined; now: MapNow | null; run: <T>(what: () => Promise<T>) => Promise<T | undefined>; local: (how: (n: MapNow) => MapNow) => void; setTold: (t: Told | null) => void }
/** Choosing what goes in the next version. */
function nextOf({ project, now, run, local, setTold }: ForNext) {
  const save = async (to: NextVersion, was: NextVersion | null) => { const out = await run(async () => ({ next: await cairvio.map.next(project!, to, was) })); if (out) local((n) => ({ ...n, next: out.next })); return out; };
  return {
    choose: async (to: NextVersion, says?: string) => {
      const was = now?.next ?? null, out = await save(to, was);
      // the way back of an earlier choice would take this one along
      if (out && !says) setTold(null);
      if (out && says) setTold({ text: says, undo: () => { setTold(null); void save(was ?? { name: '', why: '', parts: [] }, out.next); } });
      return Boolean(out);
    },
    /** Somebody has it: one line about it stays, and the choice is open again. */
    finish: async () => {
      const was = now?.next;
      if (!was || !await run(async () => { await cairvio.map.finish(project!, was); return true; })) return;
      local((n) => ({ ...n, next: null }));
      setTold({ text: `“${was.name || 'This version'}” is done. What comes after it?` });
    },
  };
}

/** The parts of a project with everything that can be done to them. `sessions`: an agent can have changed a page when one of them did something. */
export function usePartMap(project: string | undefined, sessions: SessionInfo[]) {
  const [at, setAt] = useState<{ of: string; now: MapNow } | null>(null);
  const [why, setWhy] = useState('');
  const [told, setTold] = useState<Told | null>(null);
  const open = useRef(project), asked = useRef(0), { by, readCode } = useCodeOf(project);
  open.current = project;
  const { content, readContent } = useContent(project, at !== null && at.of === project && (at.now.game || at.now.kept.on.includes('systems')));
  useEffect(() => { void readContent(); }, [readContent]);
  const read = useCallback(async () => {
    void readCode(); void readContent();
    if (!project) return;
    const nth = ++asked.current;
    try { const now = await cairvio.map.get(project); if (open.current === project && nth === asked.current) setAt({ of: project, now }); } catch (e) { if (open.current === project) setWhy(said(e)); }
  }, [project, readCode, readContent]);
  const pace = sessions.map((s) => `${s.id}${s.state}`).join();
  useEffect(() => { void read(); }, [read, pace]);
  useEffect(() => {
    const back = () => void read();
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [read]);
  useEffect(() => (project ? () => { cairvio.map.leave(project).catch(() => undefined); } : undefined), [project]);
  useEffect(() => { if (!told) return; const t = setTimeout(() => setTold(null), 9000); return () => clearTimeout(t); }, [told]);

  const now = at && at.of === project ? at.now : null;
  const pieces = useMemo(() => (by ? now?.pieces.map((p) => { const r = by[p.key]; return r ? { ...p, real: r } : p; }) : now?.pieces), [now?.pieces, by]);
  const looked = useMemo(() => lookIn(pieces ?? []), [pieces]);
  /** Does it, and says why when it didn't work. `undefined`: it didn't. */
  const run = async <T,>(what: () => Promise<T>): Promise<T | undefined> => { setWhy(''); try { return await what(); } catch (e) { setWhy(said(e)); void read(); return undefined; } };
  const local = (how: (n: MapNow) => MapNow) => setAt((a) => (a && a.of === project ? { ...a, now: how(a.now) } : a));
  const put = ({ piece }: PartNow) => { asked.current += 1; local((n) => ({ ...n, pieces: n.pieces.some((p) => p.key === piece.key) ? n.pieces.map((p) => (p.key === piece.key ? piece : p)) : [...n.pieces, piece] })); };
  const keep = async (change: KeptChange) => { const kept = await run(() => cairvio.map.keep(project!, change)); if (kept) local((n) => ({ ...n, kept })); };
  const tell = (text: string, undo?: () => void) => setTold({ text, ...(undo ? { undo: () => { setTold(null); undo(); } } : {}) });
  const ink = useMapInk(project, run), { change: changeTeam, team, ...ofTeam } = useTeam({ project, run, tell, hush: () => setTold(null), pace });
  const back = async (key: string) => { await run(() => cairvio.map.back(project!, key)); await read(); };
  return {
    project, now, pieces: pieces ?? [], looked, kept: now?.kept ?? NOTHING_KEPT, game: now?.game ?? false, kinds: useMemo(() => kindsOf(now?.game ?? false, now?.kept.groups), [now?.game, now?.kept.groups]),
    next: now?.next ?? null, why, setWhy, told, tell, hush: () => setTold(null), read,
    keep, back, ink, /** The agents that can be called here. */ team, changeTeam, ofTeam, /** Undefined as long as it is read. */ content,
    ...nextOf({ project, now, run, local, setTold }),
    place: (spots: Record<string, Spot>) => { local((n) => ({ ...n, kept: { ...n.kept, at: { ...n.kept.at, ...spots } } })); void keep({ at: spots }); },
    /** `says`: what stands there afterwards, with a way back. */
    edit: async (key: string, e: Edit, says?: string) => {
      const p = await run(() => cairvio.map.edit(project!, key, e));
      if (p) { put(p); if (says) setTold({ text: says, undo: () => { setTold(null); void back(key); } }); }
      if (p && ('step' in e || 'still' in e || 'tried' in e || 'code' in e)) void readCode();
      return p;
    },
    /** Out of a small thing: that one leaves the list it stood in. */
    grow: async (key: string, text: string) => { const p = await run(() => cairvio.map.edit(project!, key, { grow: text })); if (p) put(p); return p; },
    make: async (part: NewPart) => { const p = await run(() => cairvio.map.make(project!, part)); if (p) { put(p); void readCode(); } return p; },
    remove: async (p: Piece) => {
      if (await run(async () => { await cairvio.map.remove(project!, p.key); return true; }) === undefined) return false;
      await read();
      setTold({ text: `“${p.name}” is thrown away.`, undo: () => { setTold(null); void back(p.key); } });
      return true;
    },
  };
}
