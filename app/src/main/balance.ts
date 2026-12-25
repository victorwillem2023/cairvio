import { join } from 'node:path';
import { countOf, fitting, jobFor, MAKE_BALANCE, type Rounds } from '../engine/balance';
import { MIXED, type Job, type Played, type RoundNow } from '../shared/balance';

/** How often the numbers are looked at while rounds are played, in milliseconds. */
const LOOK = 1000;

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

/** The numbers of a game in a table, and AI players that play rounds with them. The rounds go on when the person looks at another page. */
export function handleBalance(handle: Handle, { rounds, known, mayChange, start, tell }: {
  rounds: Rounds; known: (project: string) => string; mayChange: (project: string) => string;
  start: (project: string, words: string, title: string) => string; tell: (now: RoundNow) => void;
}): () => void {
  /** The last whole table of rounds of each project, until the window closes. */
  const last = new Map<string, Played>();
  /** Why the rounds of a project came to nothing, for a page that opened after they began. */
  const lost = new Map<string, string>();
  let busy: { project: string; done: number; all: number; vary?: string; stop: AbortController } | null = null;

  handle('balance', async (project: string) => {
    const b = await rounds.read(known(project)), was = last.get(project), note = lost.get(project);
    lost.delete(project);
    return { ...b, ...(note ? { note } : {}), ...(was ? { last: was } : {}), ...(busy?.project === project ? { busy: { done: busy.done, all: busy.all, ...(busy.vary ? { vary: busy.vary } : {}) } } : {}) };
  });
  handle('balance-play', async (project: string, asked: Job): Promise<Played | null> => {
    known(project);
    if (busy) throw Error(busy.project === project ? 'Rounds are being played already.' : 'Rounds of another project are being played now. Stop those first, or wait until they are over.');
    const mine = { project, done: 0, all: 0, stop: new AbortController(), ...(asked.vary ? { vary: String(asked.vary.key) } : {}) };
    busy = mine;
    lost.delete(project);
    try {
      const b = await rounds.read(project);
      if (b.game === null || !b.ready) throw Error('Your game has no AI players yet.');
      const folder = join(project, b.game), { players, things } = await rounds.who(folder, mine.stop.signal);
      if (mine.stop.signal.aborted) return null;
      if (!players.length) throw Error('Your game names no AI players. Ask your agent to look at “players” in its play.gd.');
      const job = fitting(players, jobFor(b.nums, asked)), played: Played = { job, all: { ...Object.fromEntries(b.nums.map((n) => [n.key, n.value])), ...job.values }, players, things, rounds: [], at: 0 };
      mine.all = countOf(players, job);
      // each game reads the files anew, so an agent that changes a number halfway would mix two sets of them
      let mixed = false, looked = Date.now();
      const look = async () => { const now = await rounds.read(project).catch(() => null); if (now?.mark !== b.mark && !mine.stop.signal.aborted) { mixed = true; mine.stop.abort(); } };
      tell({ project, done: 0, all: mine.all });
      await rounds.play(folder, players, job, (r) => {
        played.rounds.push(r);
        mine.done = played.rounds.length;
        tell({ project, done: mine.done, all: mine.all });
        if (Date.now() - looked > LOOK) { looked = Date.now(); void look(); }
      }, mine.stop.signal);
      await look();
      if (mixed) throw Error(MIXED);
      if (mine.stop.signal.aborted) return null;
      played.at = Date.now();
      if (!job.vary) last.set(project, played);
      return played;
    } catch (e) { lost.set(project, (e as Error).message); throw e; } finally { busy = null; tell({ project, done: mine.done, all: mine.all, over: true }); }
  });
  handle('balance-stop', (project: string) => { if (busy?.project === project) busy.stop.abort(); });
  handle('balance-keep', async (project: string, values: Record<string, number>, mark: string) => {
    const to = mayChange(project);
    if (busy?.project === project) throw Error('Rounds are being played with the numbers in your game. Keep yours when they are over, or stop them.');
    const b = await rounds.keep(to, values, String(mark)), was = last.get(project);
    return { ...b, ...(was ? { last: was } : {}) };
  });
  handle('balance-make', (project: string) => start(mayChange(project), MAKE_BALANCE, 'Get the game ready for Balance'));
  // the window closes: a game that nobody waits for stops too
  return () => busy?.stop.abort();
}
