import { randomUUID } from 'node:crypto';
import { readFileSync, renameSync } from 'node:fs';
import { alike, correctionIn, groupOf, markOf, rulesHint, stems, type Noticer } from '../engine/habits';
import { saveFile } from '../engine/save';
import type { HabitChoice, HabitIdea, HabitRule, HabitsNow, Said, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
const DAY = 24 * 60 * 60_000;
const MOST = { said: 400, rules: 40, no: 60, seen: 4000 }, KEPT = 120 * DAY, LATER = 14 * DAY, REST = 3 * DAY;
/** So many readings a day. */
export const A_DAY = 3;

interface File {
  still?: true; said: Said[]; rules: HabitRule[]; open?: HabitIdea;
  /** What they didn't want as a rule; without `until` for good. */
  no: { rule: string; until?: number }[];
  rest?: number; day?: { at: string; count: number };
  /** How many lines there were about a word at its last reading. */
  read: Record<string, number>;
  /** Marks of every line that came by, without its words, so none counts twice: not after a switch off, and not after it became a rule. */
  seen: string[];
}
const EMPTY: File = { said: [], rules: [], no: [], read: {}, seen: [] };
const rows = (v: unknown) => (Array.isArray(v) ? v.filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null) : []);
const texts = (r: Record<string, unknown>, ...keys: string[]) => keys.every((k) => typeof r[k] === 'string');
const isSaid = (s: Record<string, unknown>) => texts(s, 'text', 'session', 'project', 'title') && typeof s.at === 'number';
const isIdea = (i: Record<string, unknown>) => texts(i, 'id', 'rule', 'project') && rows(i.said).every(isSaid) && Array.isArray(i.said);

export class HabitsShelf {
  constructor(private readonly file: string) {}
  /** For a change: a file that is there but can't be read now stops it, so nothing is written over. A damaged one is set aside. */
  get(): File {
    let text: string;
    try { text = readFileSync(this.file, 'utf8'); } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return EMPTY;
      throw Error('What Cairvio noticed can’t be read right now. Try again in a moment.');
    }
    try {
      const f = JSON.parse(text) as Record<string, unknown>, open = rows([f.open])[0], day = rows([f.day])[0];
      return {
        ...(f.still === true ? { still: true } : {}), said: rows(f.said).filter(isSaid) as unknown as Said[],
        rules: rows(f.rules).filter((r) => isIdea(r) && typeof r.on === 'boolean' && typeof r.at === 'number') as unknown as HabitRule[],
        ...(open && isIdea(open) ? { open: open as unknown as HabitIdea } : {}), no: rows(f.no).filter((n) => texts(n, 'rule')) as unknown as File['no'],
        ...(typeof f.rest === 'number' ? { rest: f.rest } : {}), ...(day && texts(day, 'at') && typeof day.count === 'number' ? { day: day as unknown as NonNullable<File['day']> } : {}),
        read: f.read && typeof f.read === 'object' ? Object.fromEntries(Object.entries(f.read).filter(([, n]) => typeof n === 'number')) as Record<string, number> : {},
        seen: Array.isArray(f.seen) ? f.seen.filter((m) => typeof m === 'string') : [],
      };
    } catch { renameSync(this.file, `${this.file}.unreadable`); return EMPTY; }
  }
  /** To look only: a file that can't be read now never stops the work. */
  look(): File { try { return this.get(); } catch { return { ...EMPTY, still: true }; } }
  change(how: (was: File) => File) { saveFile(this.file, JSON.stringify(how(this.get()), null, 2)); }
}

interface Needs {
  shelf: HabitsShelf; notice: Noticer; tell: () => void;
  /** The plan is nearly used up, so nothing is read that nobody pressed for. */
  tight: () => boolean;
  /** The open talks of a project, or of all, hear the rules anew with their next words. */
  renew: (project: string | null) => void; now?: () => number;
}

/** Notices what the person corrects again and again, and offers it as a rule. Nothing counts as a rule before their press. */
export function handleHabits(handle: Handle, { shelf, notice, tell, tight, renew, now = Date.now }: Needs) {
  const list = (): HabitsNow => { const f = shelf.look(); return { on: !f.still, rules: f.rules, never: f.no.flatMap((n) => (n.until === undefined ? [n.rule] : [])), ...(f.open ? { open: f.open } : {}) }; };
  const act = (how: (f: File) => File) => { shelf.change(how); tell(); return list(); };
  const said = (f: File) => f.no.filter((n) => n.until === undefined || n.until > now()).map((n) => n.rule);
  const have = (f: File, project: string) => f.rules.filter((r) => r.all || r.project === project).map((r) => r.rule);
  const covers = (r?: HabitIdea) => { if (r) renew(r.all ? null : r.project); };
  const key = (session: string, text: string) => `${session} ${markOf(text)}`;

  let turn: Promise<unknown> = Promise.resolve();
  const read = async (newest: Said) => {
    const f = shelf.look(), found = f.still || f.open || (f.rest ?? 0) > now() || tight() ? null : groupOf(f.said, f.said.find((s) => s.at === newest.at && s.text === newest.text && s.session === newest.session) ?? newest);
    if (!found) return;
    // the same word comes by often: it is read again only when two more lines came
    const count = f.said.filter((s) => stems(s.text).has(found.about)).length, last = f.read[found.about], today = new Date(now()).toDateString(), spent = f.day?.at === today ? f.day.count : 0;
    if ((last !== undefined && count < last + 2) || spent >= A_DAY) return;
    shelf.change((k) => ({ ...k, day: { at: today, count: spent + 1 } }));
    const got = await notice(newest.project, found.group, have(f, newest.project), said(f));
    // only after an answer: a reading that failed is tried again with the next line
    shelf.change((k) => ({ ...k, read: { ...k.read, [found.about]: count } }));
    const later = shelf.look();
    // they can have switched it off or thrown a project away meanwhile
    if (!got || later.still || later.open || [...said(later), ...have(later, newest.project)].some((r) => alike(r, got.rule)) || !got.same.every((s) => later.said.some((x) => x.session === s.session && x.text === s.text))) return;
    act((k) => ({ ...k, open: { id: randomUUID(), rule: got.rule, project: newest.project, session: newest.session, all: new Set(got.same.map((s) => s.project)).size > 1, said: got.same } }));
  };

  handle('habits', () => list());
  handle('habits-on', (on: unknown) => act((f) => { const { still: _still, ...k } = f; if (on === true) return k; const { open: _open, ...rest } = k; return { ...rest, still: true, said: [], read: {} }; }));
  handle('habit-choose', (id: string, choice: HabitChoice, all: unknown) => {
    const f = shelf.get(), o = f.open;
    if (!o || o.id !== id) throw Error('This isn’t here anymore. Nothing was changed.');
    // what a rule came from did its work, so it doesn't count for another one
    const rest = ({ open: _open, ...k }: File, away: boolean): File => {
      if (!away) return k;
      const about = new Set(o.said.flatMap((s) => [...stems(s.text)]));
      return { ...k, said: k.said.filter((s) => !o.said.some((x) => x.session === s.session && x.text === s.text)), read: Object.fromEntries(Object.entries(k.read).filter(([w]) => !about.has(w))) };
    };
    if (choice === 'yes') {
      if (f.rules.length >= MOST.rules) throw Error('There are already 40 rules. Throw one away first, under “How it goes”.');
      const rule = { ...o, all: all === true, on: true, at: now() }, done = act((k) => ({ ...rest(k, true), rules: [rule, ...k.rules] }));
      covers(rule);
      return done;
    }
    if (choice === 'later') return act((k) => ({ ...rest(k, false), rest: now() + REST, no: [...k.no, { rule: o.rule, until: now() + LATER }].slice(-MOST.no) }));
    if (choice === 'never') return act((k) => ({ ...rest(k, true), rest: now() + REST, no: [...k.no, { rule: o.rule }].slice(-MOST.no) }));
    throw Error('That is no answer.');
  });
  handle('habit-rule', (id: string, on: unknown) => { const done = act((f) => ({ ...f, rules: f.rules.map((r) => (r.id === id ? { ...r, on: on === true } : r)) })); covers(done.rules.find((r) => r.id === id)); return done; });
  // thrown away by them, so it doesn't come back by itself
  handle('habit-drop', (id: string) => { const was = shelf.get().rules.find((r) => r.id === id), done = act((f) => { const r = f.rules.find((x) => x.id === id); return { ...f, rules: f.rules.filter((x) => x.id !== id), no: r ? [...f.no, { rule: r.rule }].slice(-MOST.no) : f.no }; }); covers(was); return done; });
  handle('habit-again', (rule: string) => act((f) => ({ ...f, no: f.no.filter((n) => n.rule !== rule || n.until !== undefined) })));

  return {
    /** A session starts. Its first words say what to make, so they are no correction; a start by a button has none to skip. */
    began: (session: string, text: string) => {
      try { const t = correctionIn(text); shelf.change((k) => ({ ...k, seen: [...k.seen, `${session} began`, ...(t ? [key(session, t)] : [])].slice(-MOST.seen) })); } catch { /* the same as below */ }
    },
    /** What the person typed in a session, once its agent stands still: all of it, every time. */
    heard: (info: Pick<SessionInfo, 'id' | 'project' | 'title' | 'card'>, typed: string[]): Promise<unknown> => {
      try {
        const f = shelf.look();
        const seen = new Set(f.seen);
        const fresh = typed.slice(info.card || seen.has(`${info.id} began`) ? 0 : 1).flatMap((t): Said[] => {
          const text = correctionIn(t), mark = text && key(info.id, text);
          if (!text || !mark || seen.has(mark)) return [];
          seen.add(mark);
          return [{ text, session: info.id, project: info.project, title: info.title, at: now() }];
        });
        if (!fresh.length) return turn;
        shelf.change((k) => ({ ...k, seen: [...k.seen, ...fresh.map((s) => key(s.session, s.text))].slice(-MOST.seen), said: k.still ? [] : [...k.said.filter((s) => now() - s.at < KEPT), ...fresh].slice(-MOST.said) }));
        // off: it came by and doesn't count, also not once it is on again
        if (!f.still) for (const s of fresh) turn = turn.then(() => read(s)).catch(() => undefined);
      } catch { /* a line that wasn't kept is no reason to bother anyone */ }
      return turn;
    },
    /** For every agent that starts in this project. */
    hint: (project: string): string => rulesHint(shelf.look().rules.filter((r) => r.on && (r.all || r.project === project))),
    /** The project is gone from this computer. A rule for all projects stays. */
    forget: (project: string) => act((f) => {
      const { open, ...k } = f, mine = <T extends HabitIdea>(r: T): T => ({ ...r, said: r.said.filter((s) => s.project !== project) });
      return { ...k, ...(open && open.project !== project ? { open: mine(open) } : {}), said: k.said.filter((s) => s.project !== project), rules: k.rules.filter((r) => r.all || r.project !== project).map(mine) };
    }),
  };
}
export type Habits = ReturnType<typeof handleHabits>;
