import type { Card, CardList, Drawing, Made, MadeBy, SessionInfo, Start } from '../shared/types';
import { firstCards, planned, type Board, type Spot } from './board';
import { heldUp, mostFirst } from '../shared/waiting';
import { versionsIn } from './versions';
import type { Suggestion } from '../shared/path';

/** The one thing to go on with, with what its button does: open a session, start a card of the board, or build one of the first cards. */
export interface Next { tone: 'amber' | 'blue' | 'green' | 'plain'; tag: string; title: string; says: string; button: string; session?: string; card?: Card; first?: number; /** What the path of the project suggests. */ path?: Suggestion }

const open = (s: SessionInfo) => !s.closed;
const more = (n: number) => (n > 1 ? `${n - 1} more ${n === 2 ? 'waits' : 'wait'} for you.` : '');

const leftOff = (s: SessionInfo): Next => ({ tone: 'plain', tag: 'Where you left off', title: s.title, says: '', button: 'Go on', session: s.id });

/** What waits for the person goes first, then what runs, then what comes next, then what they left. A step of the path goes before new work, and after work that has to be finished first. `list`: the cards the board was laid from, null as long as they are read. */
export function goOn(sessions: SessionInfo[], list: CardList | null, board: Board | null, start?: Start, path?: Suggestion | null): Next | null {
  const waits = mostFirst(sessions.filter((s) => open(s) && s.state === 'needs-you').map((s) => ({ s, holds: heldUp(s, sessions, list?.ok ? list.cards : []), since: s.updated })));
  // finished work also waits, but only for a last look: then what comes after it says more
  const over = path && waits.length > 0 && waits.every(({ s }) => s.stages.includes('commit') && !s.loose && !s.since);
  if (waits[0] && !over) return { tone: 'amber', tag: 'Needs you', title: waits[0].s.title, says: more(waits.length) || 'It waits for your answer.', button: 'Go on', session: waits[0].s.id };
  const runs = sessions.filter((s) => open(s) && s.state === 'working');
  if (runs[0]) return { tone: 'blue', tag: 'Working on it', title: runs[0].title, says: runs.length > 1 ? `${runs.length - 1} more ${runs.length === 2 ? 'runs' : 'run'} beside it.` : 'You hear it when it needs you.', button: 'Look', session: runs[0].id };
  if (list && planned(start, list, sessions)) {
    const { next, half } = firstCards(start, sessions);
    if (next) return { tone: 'green', tag: 'Start here', title: next.title, says: next.what, button: 'Start', first: next.i };
    if (half?.session && open(half.session)) return leftOff(half.session);
  }
  const spot = board && [...board.next, ...board.doing, ...board.check].find((s: Spot) => s.glow);
  if (path && spot?.glow !== 'finish') return { tone: 'blue', tag: 'Cairvio suggests', title: path.title, says: path.why, button: path.button, path };
  if (spot) return { tone: spot.glow === 'finish' ? 'amber' : 'green', tag: spot.tag ?? (spot.glow === 'finish' ? 'Finish this first' : 'Start here'), title: spot.card.title, says: spot.card.summary, button: spot.session || spot.glow === 'finish' ? 'Go on' : 'Start', card: spot.card, ...(spot.session ? { session: spot.session.id } : {}) };
  const left = sessions.find((s) => open(s) && !s.stages.includes('commit') && !s.spike);
  return left ? leftOff(left) : null;
}

/** Something to look at: how Cairvio saw the app itself, a drawing from the Studio, or a picture a session made. */
export type Seen = { key: string; name: string; at: number } & ({ by: MadeBy; thing: Made } | { drawing: Drawing; version: string } | { session: string; look: string });

/** The version of a drawing that says most: the one the project began with, or else the newest. */
function versionOf(d: Drawing, start?: Start) {
  const picked = d.id === start?.drawing ? d.rounds.flatMap((r) => r.versions).find((v) => v.id === start.picked?.version) : undefined;
  return picked ?? d.rounds.findLast((r) => r.versions.length)?.versions[0];
}

/**
 * Everything there is to look at, and of one thing only how it is now. The first one is the cover: what the person chose, or else the app as
 * Cairvio saw it, or else a drawing. What an agent looked at to test its work comes last, because an error screen can be among it.
 */
export function lookable(made: MadeBy[], drawings: Drawing[], sessions: SessionInfo[] = [], { start, cover }: { start?: Start | undefined; cover?: string | undefined } = {}): Seen[] {
  const newest = (a: Seen, b: Seen) => b.at - a.at;
  const app = sessions.flatMap((s): Seen[] => { const l = s.seen?.findLast((x) => x.state !== 'looking' && !x.faults); return l ? [{ key: `${s.id} seen ${l.id}`, name: 'How it looks now', at: l.at, session: s.id, look: l.id }] : []; }).sort(newest).slice(0, 1);
  const drawn = drawings.flatMap((drawing): Seen[] => { const v = versionOf(drawing, start); return v ? [{ key: drawing.id, name: drawing.name, at: drawing.at, drawing, version: v.id }] : []; }).sort((a, b) => Number(b.key === start?.drawing) - Number(a.key === start?.drawing) || newest(a, b));
  const pictures = made.flatMap((by) => versionsIn(by.things).map((g) => g.at(-1)!).filter((t) => t.kind === 'picture').reverse().map((thing): Seen => ({ key: `${by.session} ${thing.id}`, name: thing.name, at: by.at, by, thing }))).sort(newest);
  const all = [...app, ...drawn, ...pictures], mine = all.find((s) => s.key === cover);
  return mine ? [mine, ...all.filter((s) => s !== mine)] : all;
}

/** A wide and sharp picture may fill the page. Any other is shown whole, so nothing of a phone or a long page is cut off. */
export const fills = (width: number, height: number) => width >= 1000 && width / height > 1.2 && width / height < 2.7;
