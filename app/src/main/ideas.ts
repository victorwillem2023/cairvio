import { CHANGE, codeAt, withAge, writtenIn, type IdeaShelf, type Minds } from '../engine/ideas';
import { withLines } from '../engine/idea-lines';
import type { Decision, Idea, Ideas } from '../shared/types';

type Handle = <A extends unknown[], R>(name: string, run: (...args: A) => R) => void;

const MEANWHILE = 'This was read again meanwhile. Open it again.';
const chosen = (d: Decision) => d.options.find((o) => o.chosen)?.what;
/** A doubt that was answered stays with its choice, as long as the same way is taken. */
const withDoubts = (now: Idea[], before: Idea[]): Idea[] => now.map((i) => ({
  ...i, decisions: i.decisions.map((d) => {
    const challenge = before.find((x) => x.name === i.name)?.decisions.find((x) => x.about === d.about && chosen(x) === chosen(d))?.challenge;
    return challenge ? { ...d, challenge } : d;
  }),
}));

/** The ideas behind a project: kept, read again only when the person asks, and a choice of them weighed or changed. */
export function handleIdeas(handle: Handle, shelf: IdeaShelf, minds: Minds, known: (project: string) => string, start: (project: string, words: string, title: string, about: unknown) => string) {
  /** Going on also when the person looks at something else meanwhile. */
  const reading = new Map<string, Promise<void>>();
  const once = (key: string, run: () => Promise<void>) => {
    const busy = reading.get(key) ?? run().finally(() => reading.delete(key));
    reading.set(key, busy);
    return busy;
  };

  const view = async (project: string): Promise<Ideas> => {
    const kept = shelf.get(project);
    const { choices } = await writtenIn(project);
    return { ...(kept ? { at: kept.at } : {}), ideas: kept ? await withLines(project, await withAge(project, kept.at, kept.ideas)) : [], written: choices, ...(reading.has(project) ? { reading: true } : {}) };
  };
  const find = (project: string, idea: string, about: string): { idea: Idea; d: Decision } => {
    const i = shelf.get(known(project))?.ideas.find((x) => x.name === idea);
    const d = i?.decisions.find((x) => x.about === about);
    if (!i || !d) throw Error(MEANWHILE);
    return { idea: i, d };
  };
  /** Looked up again when it is written: the reading before it can have taken minutes. */
  const put = (project: string, idea: string, { about, ...rest }: Decision, change: (d: Decision) => Decision) => {
    const taken = chosen({ about, ...rest });
    const kept = shelf.get(project);
    if (!kept?.ideas.some((i) => i.name === idea && i.decisions.some((d) => d.about === about && chosen(d) === taken))) throw Error(MEANWHILE);
    shelf.keep(project, kept.at, kept.ideas.map((i) => (i.name === idea ? { ...i, decisions: i.decisions.map((d) => (d.about === about ? change(d) : d)) } : i)));
  };

  handle('ideas', (project: string) => view(known(project)));
  handle('ideas-read', async (project: string) => {
    known(project);
    await once(project, async () => {
      const at = Date.now(); // the code can move on while it is read
      const { pages } = await writtenIn(project);
      const ideas = await minds.ideas(project, pages);
      shelf.keep(project, at, withDoubts(ideas, shelf.get(project)?.ideas ?? [])); // looked up now: a doubt can have been answered meanwhile
    });
    return view(project);
  });
  handle('idea-code', (project: string, where: string) => codeAt(known(project), String(where)));
  handle('idea-challenge', async (project: string, idea: string, about: string, said: string) => {
    const doubt = String(said).trim().slice(0, 1000);
    if (!doubt) throw Error('Say first what bothers you.');
    const at = find(project, idea, about);
    await once(`${project}\n${idea}\n${about}`, async () => {
      const found = await minds.challenge(project, at.idea, at.d, doubt);
      put(project, idea, at.d, (d) => ({ ...d, challenge: { at: Date.now(), doubt, ...found } }));
    });
    return view(project);
  });
  handle('idea-keep', (project: string, idea: string, about: string) => {
    put(project, idea, find(project, idea, about).d, (d) => (d.challenge ? { ...d, challenge: { ...d.challenge, kept: true } } : d));
    return view(project);
  });
  handle('idea-change', (project: string, idea: string, about: string, to: string) => {
    const { d } = find(project, idea, about);
    const instead = String(to).trim().slice(0, 1000);
    if (!instead) throw Error('Say first how you want it.');
    const now = d.options.find((o) => o.chosen)!.what;
    return start(project, CHANGE, `Change a choice: ${about}`.slice(0, 80), { partOf: idea, question: about, now, instead, ...(d.challenge ? { myDoubt: d.challenge.doubt } : {}), ...(d.page ? { writtenIn: d.page } : {}), ...(d.where ? { where: d.where } : {}) });
  });
}
