import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { chosenIn, LOOK_AGAIN, WRITE_DOWN } from '../engine/choices';
import { isShared } from '../../../payload/workflow/tools/lib/decided.mjs';
import { checked, DECIDE_AGAIN, decisionsHint, heard, layDown, newsText, SHARE_DECIDED, tell, WHERE_HINT } from '../engine/decisions';
import { MOMENT } from '../shared/decisions';
import type { Settled, SessionInfo } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;
interface Needs {
  sessions: () => SessionInfo[];
  known: (project: string) => string;
  notes: string;
  start: (project: string, words: string, title: string) => string;
  startAbout: (project: string, words: string, title: string, about: unknown) => string;
}
/** An agent uses many tools in a row, and what the others decided is looked at once in so many milliseconds. */
const EVERY = 5000;

/** Whether the team hears what was decided, and a session that starts that. */
function handleTeam(handle: Handle, { known, start }: Pick<Needs, 'known' | 'start'>) {
  handle('decided-shared', (project: string) => isShared(known(project)));
  handle('decided-share', (project: string) => start(known(project), SHARE_DECIDED, 'Share what was decided with the team'));
}

/** The choices of a project: the big ones on its page, and what the person decided in its talks. */
export function handleDecisions(handle: Handle, { sessions, known, notes, start, startAbout }: Needs) {
  const of = (project: string) => sessions().filter((s) => s.project === project);
  const fileOf = (id: string) => join(notes, id, 'decided-elsewhere.md');
  const looked = new Map<string, Settled[]>(), last = new Map<string, number>();
  /** What came in since this talk heard of it. A try-out stands apart from the project, so it hears nothing. */
  const news = (id: string) => {
    const s = sessions().find((x) => x.id === id);
    // before its first start it hears all of them
    if (!s || s.spike || !last.has(id)) return [];
    last.set(id, Date.now());
    return tell(heard(s.project, of(s.project)), id, fileOf(id));
  };
  handle('choices', (project: string) => chosenIn(known(project)));
  handle('choices-look', (project: string, about?: string) => {
    if (about === undefined) return start(project, WRITE_DOWN, 'Write down the big choices');
    const one = chosenIn(known(project)).big.find((c) => c.about === about);
    if (!one) throw Error('This choice isn’t on the page anymore.');
    return startAbout(project, LOOK_AGAIN, `Look again: ${one.about}`, one);
  });
  handle('decided', (project: string) => { const all = of(known(project)); return checked(project, all, heard(project, all)); });
  handleTeam(handle, { known, start });
  handle('decided-again', (project: string, session: string, about: string) => {
    const one = heard(project, of(known(project))).find((d) => d.session === session && d.about === about);
    if (!one) throw Error('You decided this again already.');
    return startAbout(project, DECIDE_AGAIN, `Look again: ${one.about}`.slice(0, 80), { decided: one.about, chose: one.chose, ...(one.by ? { by: one.by } : { inTheTalk: one.talk }), on: new Date(one.at).toISOString().slice(0, 10) });
  });
  return {
    /** Asks git before a talk starts, so its hint can say what changed since. */
    ready: async ({ id, project, spike }: SessionInfo) => { if (!spike) { const all = of(project); looked.set(id, await checked(project, all, heard(project, all))); } },
    /** `file`: one in the notes of that talk. */
    hint: (file: string): string => {
      const id = basename(dirname(file)), all = looked.get(id);
      looked.delete(id);
      if (!all) return '';
      const project = sessions().find((s) => s.id === id)?.project ?? '';
      tell(all, id, fileOf(id));
      last.set(id, Date.now());
      return [existsSync(join(project, 'cairvio.json')) ? WHERE_HINT : '', decisionsHint(all, id, fileOf(id))].filter(Boolean).join('\n\n');
    },
    /** Something happened in these talks. */
    changed: (some: { info: SessionInfo }[]) => { for (const p of new Set(some.map((s) => s.info.project))) void layDown(p, of(p)).catch(() => undefined); },
    /** For an agent in the middle of its work. */
    meanwhile: (id: string): string | null => {
      if (Date.now() - (last.get(id) ?? Infinity) < EVERY) return null;
      const some = news(id);
      return some.length ? newsText(some) : null;
    },
    /** For one that gets a message. A short yes and a command go as they are. */
    filesFor: (id: string, words: string): string[] => {
      if (MOMENT.test(words.trim()) || words.trim().startsWith('/')) return [];
      const some = news(id);
      if (!some.length) return [];
      const file = join(notes, id, `elsewhere-${Date.now()}.md`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${newsText(some)}\n`);
      return [file];
    },
  };
}
