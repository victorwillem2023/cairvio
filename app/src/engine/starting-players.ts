import type { Start } from '../shared/types';
import type { Learner } from './lessons';
import { Plain } from './scout';

type Scout = NonNullable<Start['scout']>;
type Players = NonNullable<Scout['players']>;
const CLOSED = 'It stopped when Cairvio closed.';
/** What was still being looked up when the program closed won't come anymore. */
export function ended({ busy, players, ...s }: Scout): Scout {
  const { busy: reading, ...said } = players ?? {};
  return { ...s, ...(busy ? { failed: CLOSED } : {}), ...(players ? { players: reading ? { ...said, failed: CLOSED } : said } : {}) };
}

interface Starting { all(): Start[]; get(id: string): Start; set(id: string, scout: Scout): void; learn(): Learner | undefined }

/** At the start of a project: reads what players say about the games that come close, and keeps what the person takes along. */
export class PlayersAsked {
  private readonly asking = new Map<string, AbortController>();
  constructor(private readonly at: Starting) {}

  /** It holds nothing up: the person goes on meanwhile. */
  read(id: string) {
    const s = this.at.get(id), learn = this.at.learn(), f = s.scout?.found, was = s.scout?.players;
    if (!learn || !f || s.scout?.busy || was?.busy) return;
    if (s.path || s.doing) throw Error('The project is made already. Ask for this at the start of a next one.');
    const stop = new AbortController(), { failed: _failed, ...kept } = was ?? {};
    this.asking.set(id, stop);
    this.at.set(id, { ...s.scout!, players: { ...kept, busy: true } });
    // the last word about it, unless the person stopped it or threw the start away
    const now = (next: (old: Players) => Players) => { const x = this.at.all().find((y) => y.id === id); if (x?.scout?.players && this.asking.get(id) === stop) this.at.set(id, { ...x.scout, players: next(x.scout.players) }); };
    void learn(s.words, f.rivals, stop.signal).then((found) => now(({ busy: _busy, ...old }) => {
      const x = this.at.get(id);
      if (old.found && (x.path || x.doing)) return { ...old, failed: 'The project was made in the meantime.' };
      // what they took along stays theirs, also when it isn't found again
      const mine = (old.found?.lessons ?? []).filter((l) => old.took?.includes(l.id));
      return { ...old, found: { ...found, lessons: [...mine, ...found.lessons.filter((l) => !mine.some((m) => m.what === l.what))] } };
    })).catch((e: unknown) => {
      if (!(e instanceof Plain) && !stop.signal.aborted) console.error('Cairvio could not read what players say:', e instanceof Error ? e.message : e);
      now(({ busy: _busy, ...old }) => ({ ...old, failed: e instanceof Plain ? e.message : 'Something went wrong on the way. Look whether you are online and whether Claude works in a session.' }));
    }).catch(() => undefined).finally(() => { if (this.asking.get(id) === stop) this.asking.delete(id); });
  }
  halt(id: string) { const c = this.asking.get(id); this.asking.delete(id); c?.abort(); }
  stop(id: string) {
    const { scout } = this.at.get(id);
    if (!scout?.players?.busy) return;
    this.halt(id);
    const { players, ...rest } = scout, { busy: _busy, ...said } = players;
    this.at.set(id, { ...rest, ...(said.found ? { players: said } : {}) });
  }
  /** Takes a lesson along to the page about the product, or leaves it. */
  take(id: string, lesson: string, on: boolean) {
    const s = this.at.get(id), p = s.scout?.players;
    if (s.path || s.doing) throw Error('The project is made already. Say in a session what should be different.');
    if (!p?.found?.lessons.some((l) => l.id === lesson)) return;
    this.at.set(id, { ...s.scout!, players: { ...p, took: [...(p.took ?? []).filter((t) => t !== lesson), ...(on ? [lesson] : [])] } });
  }
}
