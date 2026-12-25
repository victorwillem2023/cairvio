import { useCallback, useEffect, useRef, useState } from 'react';
import { said } from './Notes';

/** `mark`: what it was read from. `fresh`: nothing stands in the project yet. */
interface Kept { mark: string; odd?: string[]; fresh?: true }
interface Api<T> { get(project: string): Promise<T>; save(project: string, it: T): Promise<T>; leave(project: string): Promise<void> }
const REST = 700, STEPS = 60;
/** What couldn't be kept when the person left the page, with their own version of it. They get both when they come back. */
const unkept = new Map<string, { why: string; mine?: Kept }>();
/** The last saving of a page that was left. Whoever comes back waits for it, and doesn't read what stood there before. */
const leaving = new Map<string, Promise<void>>();

/**
 * Keeps what is on the screen and in the files of the project the same. What the person types stands there at once and is written after a
 * short rest; what somebody else wrote meanwhile is never written over, but shown. `guest`: another page shows it too, and what couldn't be
 * kept there waits for that page.
 */
export function useKept<T extends Kept>(project: string, what: string, api: Api<T>, moved: string, takes: (sent: T, got: T) => boolean = () => false, guest = false) {
  const id = `${what} ${project}`;
  const [is, setIs] = useState<T | null>(null);
  const [why, setWhy] = useState('');
  const [undos, setUndos] = useState<T[]>([]);
  const now = useRef<T | null>(null), mark = useRef(''), dirty = useRef(false), saving = useRef<Promise<void> | null>(null), timer = useRef(0), given = useRef<T | null>(null), here = useRef(true);
  const last = useRef({ at: 0, tag: '' });
  const show = (t: T) => { now.current = t; if (here.current) setIs(t); };
  /** Takes it as it is in the project. */
  const take = useCallback((t: T) => { mark.current = t.mark; given.current = t; dirty.current = false; show(t); }, []);
  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current);
    if (saving.current) { await saving.current; return flush(); }
    if (!dirty.current || !now.current) return;
    dirty.current = false;
    const sent = now.current, had = given.current;
    let failed = false;
    saving.current = api.save(project, { ...sent, mark: mark.current }).then((t) => {
      mark.current = t.mark;
      given.current = t;
      if (had && takes(had, t) && !dirty.current) take(t);
      else if (now.current) { const { odd: _, ...rest } = now.current; show({ ...rest, ...(t.odd ? { odd: t.odd } : {}) } as T); }
    }, async (e: unknown) => {
      failed = true;
      const why = said(e), theirs = why === moved ? await api.get(project).catch(() => null) : null;
      // read only now: the person can have typed on, or left, while it was read again
      const mine = now.current!;
      if (!here.current && !(guest && unkept.has(id))) unkept.set(id, { why, mine });
      setWhy(why);
      if (!theirs) { dirty.current = true; return; } // what was typed stays, and is tried again
      take(theirs);
      setUndos([mine]);
    }).catch((e: unknown) => setWhy(said(e))).finally(() => { saving.current = null; });
    await saving.current;
    if (dirty.current && !failed) await flush();
  }, [project, id, api, moved, take]);
  /** `tag`: what is typed in. Typing on in the same place is one step back. */
  const change = useCallback((how: (t: T) => T, tag = '') => {
    const was = now.current;
    if (!was) return;
    const { fresh: _, ...next } = how(was), at = Date.now();
    if (!tag || tag !== last.current.tag || at - last.current.at > 4000) setUndos((u) => [...u, was].slice(-STEPS));
    last.current = { at, tag };
    setWhy('');
    dirty.current = true;
    show(next as T);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), REST);
  }, [flush]);
  /** Puts in what an agent or the board gave back. It is no step of the person, so Undo passes it over. */
  const merge = useCallback((on: (t: T) => T, write = true) => {
    if (!now.current) return;
    show(on(now.current));
    setUndos((u) => u.map(on));
    if (write) { dirty.current = true; void flush(); }
  }, [flush]);
  const undo = () => { const to = undos.at(-1); if (!to) return; setUndos(undos.slice(0, -1)); last.current = { at: 0, tag: '' }; dirty.current = true; show(to); void flush(); };
  useEffect(() => {
    here.current = true;
    const ready = () => (leaving.get(id) ?? Promise.resolve()).then(() => api.get(project));
    const look = () => { if (dirty.current || saving.current) return; void ready().then((t) => { if (dirty.current || saving.current || JSON.stringify(t) === JSON.stringify(given.current)) return; if (t.mark !== mark.current) setUndos([]); take(t); }, (e) => { if (here.current) setWhy(said(e)); }); };
    void ready().then((t) => {
      if (!here.current) return;
      if (!dirty.current && !saving.current) take(t);
      const left = guest ? undefined : unkept.get(id);
      if (!left) return;
      unkept.delete(id);
      setWhy(left.why === moved ? moved : `The last time you left, not everything could be saved: ${left.why}${left.mine ? ' Undo puts yours back.' : ''}`);
      const { mine } = left;
      if (mine) setUndos((u) => [mine as T, ...u]);
    }).catch((e: unknown) => { if (here.current) setWhy(said(e)); });
    // the window closes: what was typed in the last moment still goes out
    const closing = () => { if (dirty.current && now.current) void api.save(project, { ...now.current, mark: mark.current }).catch(() => undefined); };
    window.addEventListener('pagehide', closing);
    // an agent or an editor can have changed the files meanwhile
    window.addEventListener('focus', look);
    return () => {
      here.current = false;
      window.removeEventListener('focus', look); window.removeEventListener('pagehide', closing); const last = flush().then(() => api.leave(project)).catch((e: unknown) => { if (!unkept.has(id)) unkept.set(id, { why: said(e) }); }).finally(() => { if (leaving.get(id) === last) leaving.delete(id); });
      leaving.set(id, last);
    };
  }, [project, id, api, moved, flush, take]);
  return { is, why, setWhy, change, undo: undos.length ? undo : null, flush, merge, waits: () => dirty.current };
}
