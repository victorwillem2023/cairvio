import type { GameFinder } from '../engine/games';
import type { Learner } from '../engine/lessons';
import { Plain } from '../engine/scout';
import type { Lesson } from '../shared/lessons';
import { spread, type Coming, type Thought } from '../shared/storm';
import type { Handle, StormBoard } from './storm-board';

/** So many cards at once: more is a list, and not a wall. */
const CARDS = 6;
interface Way { waitFor<T>(project: string, c: Coming, run: (signal: AbortSignal) => Promise<T>, put: (out: T) => void): Promise<void>; place(project: string, c: Coming, all: Partial<Thought>[]): Thought[] }
/** The most useful ones, with praise as well as complaints when there are both. */
export function fewOf(all: Lesson[]): Lesson[] {
  const some = all.slice(0, CARDS), other = some.every((l) => l.side === some[0]!.side) ? all.find((l) => l.side !== some[0]!.side) : undefined;
  return other ? [...some.slice(0, CARDS - 1), other] : some;
}

/** What players of similar games praise and complain about, as cards on the wall. */
export function handlePlayers(handle: Handle, board: StormBoard, { waitFor, place }: Way, { games, learn }: { games: GameFinder; learn: Learner }) {
  handle('storm-players', async (project: string, said: string) => {
    const k = board.kept(board.known(project)), named = String(said).trim().slice(0, 300);
    const idea = [...k.thoughts].filter((t) => t.by === 'you' && !t.art?.startsWith('data:')).sort((a, b) => a.at - b.at).slice(0, 8).map((t) => t.text).join('\n').slice(0, 2000);
    if (!named && !idea) throw Error('Name a game first, or throw your own idea on the wall.');
    if ((board.coming.get(project) ?? []).some((c) => c.about === 'players')) throw Error('Cairvio is reading what players say already.');
    board.room(k, CARDS);
    const c: Coming = { key: `players ${Date.now()}`, how: 'wild', about: 'players', from: [], spots: spread([], 1, board.taken(project)) };
    await waitFor(project, c, async (signal) => learn(idea || named, await games({ named, idea }, signal), signal), ({ lessons, games: read }) => board.change(project, (was) => {
      // what lies there already, or was dropped, doesn't come back
      const had = new Set([...was.thoughts.map((t) => t.text), ...(was.gone ?? []).map((g) => g.split(':')[0]!)].map((t) => t.toLowerCase()));
      return { ...was, thoughts: [...was.thoughts, ...place(project, c, fewOf(lessons.filter((l) => !had.has(l.what.toLowerCase()))).map((l) => ({
        text: l.what, more: l.use, source: { name: l.game, link: l.link, side: l.side, said: l.said, of: read.find((g) => g.name === l.game)?.read ?? 0 },
      })))] };
    })).catch((e: unknown) => {
      if (!(e instanceof Plain)) console.warn('Cairvio could not read what players say:', e);
      throw Error(e instanceof Plain ? e.message : 'What players say didn’t come through. Look whether you are online and whether Claude works in a session.');
    });
  });
}
