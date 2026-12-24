import type { Card, CardList, Drawing, Made, MadeBy, SessionInfo, Start } from '../shared/types';
import { firstCards, planned, type Board, type Spot } from './board';
import { heldUp, mostFirst } from '../shared/waiting';
import { versionsIn } from './versions';

/** The one thing to go on with, with what its button does: open a session, start a card of the board, or build one of the first cards. */
export interface Next { tone: 'amber' | 'blue' | 'green' | 'plain'; tag: string; title: string; says: string; button: string; session?: string; card?: Card; first?: number }

const open = (s: SessionInfo) => !s.closed;
const more = (n: number) => (n > 1 ? `${n - 1} more ${n === 2 ? 'waits' : 'wait'} for you.` : '');

const leftOff = (s: SessionInfo): Next => ({ tone: 'plain', tag: 'Where you left off', title: s.title, says: '', button: 'Go on', session: s.id });

/** What waits for the person goes first, then what runs, then what comes next, then what they left. `list`: the cards the board was laid from, null as long as they are read. */
export function goOn(sessions: SessionInfo[], list: CardList | null, board: Board | null, start?: Start): Next | null {
  const waits = mostFirst(sessions.filter((s) => open(s) && s.state === 'needs-you').map((s) => ({ s, holds: heldUp(s, sessions, list?.ok ? list.cards : []), since: s.updated })));
  if (waits[0]) return { tone: 'amber', tag: 'Needs you', title: waits[0].s.title, says: more(waits.length) || 'It waits for your answer.', button: 'Go on', session: waits[0].s.id };
  const runs = sessions.filter((s) => open(s) && s.state === 'working');
  if (runs[0]) return { tone: 'blue', tag: 'Working on it', title: runs[0].title, says: runs.length > 1 ? `${runs.length - 1} more ${runs.length === 2 ? 'runs' : 'run'} beside it.` : 'You hear it when it needs you.', button: 'Look', session: runs[0].id };
  if (list && planned(start, list, sessions)) {
    const { next, half } = firstCards(start, sessions);
    if (next) return { tone: 'green', tag: 'Start here', title: next.title, says: next.what, button: 'Start', first: next.i };
    if (half?.session && open(half.session)) return leftOff(half.session);
  }
  const spot = board && [...board.next, ...board.doing, ...board.check].find((s: Spot) => s.glow);
  if (spot) return { tone: spot.glow === 'finish' ? 'amber' : 'green', tag: spot.tag ?? (spot.glow === 'finish' ? 'Finish this first' : 'Start here'), title: spot.card.title, says: spot.card.summary, button: spot.session || spot.glow === 'finish' ? 'Go on' : 'Start', card: spot.card, ...(spot.session ? { session: spot.session.id } : {}) };
  const left = sessions.find((s) => open(s) && !s.stages.includes('commit') && !s.spike);
  return left ? leftOff(left) : null;
}

/** Something to look at: a picture a session made, or a drawing from the Studio. */
export type Seen = { key: string; name: string; at: number } & ({ by: MadeBy; thing: Made } | { drawing: Drawing });

/** Everything there is to look at, the newest first, and of one thing only how it is now. */
export function lookable(made: MadeBy[], drawings: Drawing[]): Seen[] {
  const pictures = made.flatMap((by) => versionsIn(by.things).map((g) => g.at(-1)!).filter((t) => t.kind === 'picture').reverse().map((thing): Seen => ({ key: `${by.session} ${thing.id}`, name: thing.name, at: by.at, by, thing })));
  const drawn = drawings.filter((d) => d.rounds.some((r) => r.versions.length)).map((drawing): Seen => ({ key: drawing.id, name: drawing.name, at: drawing.at, drawing }));
  return [...pictures, ...drawn].sort((a, b) => b.at - a.at);
}

/** A wide and sharp picture may fill the page. Any other is shown whole, so nothing of a phone or a long page is cut off. */
export const fills = (width: number, height: number) => width >= 1000 && width / height > 1.2 && width / height < 2.7;
