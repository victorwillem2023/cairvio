import { useEffect, useState } from 'react';
import type { Look } from '../shared/cast';
import type { MapKept } from '../shared/partmap';
import { STEP_NAMES, stepName } from '../shared/partmap';
import { PART_STEPS, type Piece } from '../shared/rounds';
import type { SessionInfo } from '../shared/types';
import { Drawing } from './CastDrawing';
import { Small } from './Hero';
import { lookable, type Seen } from './landing';

/** A sign for each kind of part, drawn as one line. A kind of the person's own has the last one. */
const SIGNS: Record<string, string> = {
  mechanic: 'M4 17l5-6 4 3 7-9M15 5h5v5', action: 'M5 4l14 6-6 2.500L10.500 19z', page: 'M4 5h16v14H4zM4 9h16M8 13h8M8 16h5',
  system: 'M12 4v4M12 16v4M4 12h4M16 12h4M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8', place: 'M12 21c-4-5-6-8-6-11a6 6 0 0 1 12 0c0 3-2 6-6 11M12 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4',
  quest: 'M5 5h14v10h-7l-4 4v-4H5zM8.500 9h7M8.500 12h4', character: 'M12 5a3.500 3.500 0 1 0 0 7a3.500 3.500 0 1 0 0-7M5 20c0-7 14-7 14 0', other: 'M12 4l7 4v8l-7 4-7-4V8zM5 8l7 4 7-4M12 12v8',
};
/** How far it is, as a dot. A step of the person's own has none of the five colours. */
export const StepDot = ({ p }: { p: Piece }) => <i className={`dot-of ${p.step && (PART_STEPS as readonly string[]).includes(p.step) ? `at-${p.step}` : p.step ? 'at-own' : 'at-none'}`} title={stepName(p.step) || 'Nobody said yet how far it is'} />;

export const Chip = ({ p, onOpen, only }: { p: Piece; onOpen: (key: string) => void; /** Somebody wrote it down, and the code doesn't show it. */ only?: boolean }) => <button className="pm-chip" onClick={() => onOpen(p.key)}><StepDot p={p} />{p.name}{p.step && !Object.hasOwn(STEP_NAMES, p.step) && <small>{p.step}</small>}{only && <small title="The page says so. In the code Cairvio sees no way from one to the other">Only written down</small>}</button>;

/** What the newest session on a part looks at or waits for. */
export function workOn(key: string, kept: MapKept, sessions: readonly SessionInfo[]) {
  const mine = (kept.work[key] ?? []).flatMap((id) => sessions.find((s) => s.id === id) ?? []).reverse(), open = mine.filter((s) => !s.closed);
  return { mine, waits: open.find((s) => s.state === 'needs-you'), runs: open.find((s) => s.state === 'working'), last: open[0] };
}
/** The app as Cairvio saw it in the newest session on this part that has a picture. */
export function seenOf(mine: readonly SessionInfo[]): Seen | undefined { for (const s of mine) { const [one] = lookable([], [], [s]); if (one) return one; } return undefined; }

/** What a part looks like: how it came out in the app, the drawing of a character, or the sign of its kind. */
export function PartFace({ p, mine, look }: { p: Piece; mine: readonly SessionInfo[]; look?: Look | null | undefined }) {
  const seen = seenOf(mine), [gone, setGone] = useState('');
  if (seen && gone !== seen.key) return <span className="pface has"><Small seen={seen} onGone={() => setGone(seen.key)} /></span>;
  if (look) return <span className="pface who"><Drawing look={look} /></span>;
  return <span className={`pface of-${p.kind}`}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={SIGNS[p.kind] ?? SIGNS.other} /></svg></span>;
}

/** The sheets of the characters, where there are any. */
export function useLooks(project: string | undefined, pieces: readonly Piece[]) {
  const [looks, setLooks] = useState<Record<string, Look | null>>({}), any = pieces.some((p) => p.kind === 'character');
  useEffect(() => {
    if (!project || !any) return;
    let here = true;
    window.cairvio.cast.get(project).then((c) => { if (here) setLooks(Object.fromEntries(c.people.map((m) => [m.key, m.look]))); }, () => undefined);
    return () => { here = false; };
  }, [project, any]);
  return looks;
}
