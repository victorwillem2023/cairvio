import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { Named } from '../shared/sounds-like';
import type { Do } from '../shared/spoken';

/** What was done, in one short sentence, and how it is taken back. */
export interface Done { say: string; undo?: () => unknown; /** What came of it, so “it” can be that. */ made?: string }
type One<K, D = Do> = D extends { do: infer X } ? (K extends X ? D : never) : never;
type Can = { [K in Do['do']]?: (d: One<K>) => Promise<Done> | Done };
/** What can be done out loud on the page that is open. A page lays its own things here; the script that understands the words knows no page. */
export interface Hands { things: Named[]; picked: string[]; kinds?: Named[]; roles?: Named[]; /** Everybody in the team, also who is paused. */ staff?: Named[]; /** Brings these in sight. */ show?: (ids: string[]) => void; can: Can }

const open: { now: Hands }[] = [];
export function useHands(hands: Hands | null) {
  const mine = useRef<{ now: Hands } | null>(null);
  if (mine.current && hands) mine.current.now = hands;
  const there = hands !== null;
  useEffect(() => {
    if (!there) return;
    const me = mine.current = { now: hands };
    open.push(me);
    return () => { open.splice(open.indexOf(me), 1); mine.current = null; };
  }, [there]);
  useEffect(() => { for (const f of tells) f(); });
}
const tells = new Set<() => void>();
/** Changes when something else stands on the page, or something else is picked. */
export const useHandsKey = () => useSyncExternalStore((f) => { tells.add(f); return () => { tells.delete(f); }; }, () => { const h = handsNow(); return h ? `${h.roles?.length ?? 0} ${pageHasRoles()} ${h.picked.join()} ${h.things.map((t) => t.name).join()}` : ''; });
let base: Hands | null = null;
/** What works on every page of a project. A page that says it itself goes first. */
export function useBaseHands(hands: Hands | null) {
  useEffect(() => { base = hands; for (const f of tells) f(); });
  useEffect(() => () => { base = null; }, []);
}
/** The page on top. */
export const handsNow = (): Hands | null => { const page = open.at(-1)?.now; return page && base ? { ...base, ...page, can: { ...base.can, ...page.can } } : page ?? base; };
export const pageHasRoles = () => Boolean(open.at(-1)?.now.roles);

/** Lines that a script drew because somebody asked for them out loud: the pencil draws those in sight. */
const asked = new Set<string>();
export const drawItself = (line: number[]) => { asked.add(line.join()); return line; };
export const drawsItself = (line: number[] | undefined) => line !== undefined && asked.has(line.join());
