import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import type { Actor, Challenge, CodeAt, Decision, Idea, Ideas, IdeaStep, Option, Way } from '../shared/types';
import { git } from './changes';
import { movedSince } from './docs';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';
import { saveFile } from './save';

/** Said when the person wants a choice made in another way. The choice and the other way stand in a file: an agent wrote them. */
export const CHANGE = '/work I want one choice in my app made in another way. Make a plan for it first, change nothing else, and write the new choice with its reason in docs/decisions.';

/** An agent that reads an app for its ideas, and one that weighs a choice the person doubts. Both only read. */
export interface Minds {
  ideas(folder: string, written: string[]): Promise<Idea[]>;
  challenge(folder: string, idea: Idea, d: Decision, doubt: string): Promise<Omit<Challenge, 'at' | 'doubt'>>;
}

const text = { type: 'string' } as const;
const KINDS: Actor[] = ['you', 'screen', 'rule', 'data', 'outside', 'result'];
const many = (properties: Record<string, unknown>) => ({ type: 'array', items: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties } });
const IDEAS = list({
  name: text, idea: text,
  steps: many({ who: text, kind: { type: 'string', enum: KINDS }, say: text, gives: text, where: text }),
  decisions: many({ about: text, page: text, where: text, options: many({ what: text, good: text, bad: text, chosen: { type: 'boolean' } }) }),
}, ['name', 'idea', 'steps', 'decisions']);
const WEIGHED = list({ side: { type: 'string', enum: ['keep', 'change', 'way', 'advice'] }, what: text, good: text, bad: text }, ['side', 'what', 'good', 'bad']);

const PLAIN = 'Write for the owner, who doesn’t read code and learns from pictures: plain words, short, no file names, function names or code in the sentences.';

export const ideasPrompt = (written: string[]) => `Read this app and tell its owner what it does and how. Each thing it does for a person becomes a picture: a row of steps from what the person does to what comes out. Under it stand the choices behind it, which the owner can challenge. The folder you are in holds the code; follow it, and tell only what really happens.
${DATA}
${PLAIN}
Give the 4 to 8 things that matter most to the people who use the app, the most important first. Leave out plumbing, tests and settings files.

For each one:
- "name": what it is called, 1 to 4 words, like "Find a loop".
- "idea": the thought behind it, at most 10 words, like "Three good loops beat a hundred to choose from".
- "steps": 3 to 6, in order.
  - "who": the box in the picture, 1 to 3 words. The first is "You", and the last is what comes out, like "Five loops".
  - "kind": "you" for the person, "screen" for something on the screen, "rule" for what the app works out, "data" for what it keeps, "outside" for something that isn't part of the app, "result" for the last one.
  - "say": what happens there, one sentence of at most 14 words.
  - "gives": what goes on to the next box, 1 to 3 words, and empty for the last one.
  - "where": the file and line that do it, like src/a.ts:12, and empty for "You".
- "decisions": 1 to 4 choices that shape this and could have gone another way: how it is built, where it keeps things, what it leans on, what it leaves out. Only real choices with a price, never a detail or a matter of taste.
  - "about": the question it answers, at most 7 words, like "How many loops do you see?".
  - "options": what was chosen, with "chosen" true, and 1 or 2 others that would really work here, with "chosen" false. "what" in at most 7 words, "good" what it gives and "bad" what it costs, each in at most 8 words. Be honest: what was chosen has a price too.
  - "page": the page below that says this was chosen, exactly as it is listed. Empty when no page says it.
  - "where": the file and line that show the choice.

${written.length ? `The project's own pages about its choices and how it works. Open them first.\n${fence('pages', written.map((p) => `- ${p}`).join('\n'))}` : 'The project has no pages about its choices.'}`;

export const challengePrompt = (idea: Idea, d: Decision, doubt: string) => `The owner of an app doubts one choice in it. Weigh it honestly. You didn't make the choice and nothing is gained by defending it, and nothing by agreeing with the owner either. The folder you are in holds the code; look there for what the choice really does, how much depends on it, and what changing it would touch.
${DATA}
${PLAIN}
Give points, each with a "side":
- "keep": a reason the choice is right for this app. 1 to 3, only what the code or its use shows.
- "change": a reason the owner's doubt is right. 0 to 3, and none when the doubt doesn't hold.
- "way": another way that would really work here, 2 or 3, the best first. "what" is the way, "good" what gets better, "bad" what it costs and what has to change for it.
- "advice": exactly one, what you would do and the reason that decides it, in one sentence of at most 22 words.
"what" is at most 14 words for the others. "good" and "bad" are at most 10 words each, and empty for everything but "way".

${fence('doubt', doubt)}

${fence('choice', JSON.stringify({ partOf: idea.name, idea: idea.idea, question: d.about, options: d.options }, null, 2))}`;

type Raw = Record<string, unknown>;
const inner = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((x): x is Raw => typeof x === 'object' && x !== null) : []);
/** A place inside the project, or nothing. */
const place = (v: unknown, most = 200) => { const w = words(v, most).replaceAll('\\', '/').replace(/^\.\//, ''); return /^(?:\/|[a-z]:)|(?:^|\/)\.\.(?:\/|$)/i.test(w) ? '' : w; };
const once = <T>(l: T[], key: (x: T) => string) => l.filter((x, i) => l.findIndex((y) => key(y) === key(x)) === i);

function toSteps(v: unknown): IdeaStep[] {
  const steps = inner(v).flatMap((r): IdeaStep[] => {
    const [who, say, gives, where] = [words(r.who, 40), words(r.say, 160), words(r.gives, 40), place(r.where)];
    const kind = KINDS.find((k) => k === r.kind);
    return who && say && kind ? [{ who, kind, say, ...(gives ? { gives } : {}), ...(where ? { where } : {}) }] : [];
  });
  // too many steps to draw: what comes out is worth more than what stands halfway
  return steps.length > 6 ? [...steps.slice(0, 5), steps.at(-1)!] : steps;
}

/** Only a choice with one side taken and another that wasn't. A page counts when the project really has it. */
function toDecisions(v: unknown, written: string[]): Decision[] {
  return once(inner(v).flatMap((r): Decision[] => {
    const about = words(r.about, 100);
    const options = inner(r.options).flatMap((o): Option[] => { const what = words(o.what, 120); return what ? [{ what, good: words(o.good, 120), bad: words(o.bad, 120), ...(o.chosen === true ? { chosen: true } : {}) }] : []; });
    const chosen = options.filter((o) => o.chosen);
    if (!about || chosen.length !== 1 || options.length < 2) return [];
    const [page, where] = [place(r.page), place(r.where)];
    return [{ about, options: [chosen[0]!, ...options.filter((o) => !o.chosen).slice(0, 2)], ...(written.includes(page) ? { page } : {}), ...(where ? { where } : {}) }];
  }), (d) => d.about).slice(0, 4);
}

export function toIdeas(out: unknown, written: string[]): Idea[] {
  const ideas = once(rows(out).flatMap((r): Idea[] => {
    const [name, idea, steps] = [words(r.name, 60), words(r.idea, 140), toSteps(r.steps)];
    return name && idea && steps.length >= 2 ? [{ name, idea, steps, decisions: toDecisions(r.decisions, written) }] : [];
  }), (i) => i.name).slice(0, 8);
  if (!ideas.length) throw Error('There was nothing in it to show.');
  return ideas;
}

export function toChallenge(out: unknown): Omit<Challenge, 'at' | 'doubt'> {
  const all = rows(out).map((r) => ({ side: r.side, what: words(r.what, 200), good: words(r.good, 160), bad: words(r.bad, 160) })).filter((r) => r.what);
  const said = (side: string) => all.filter((r) => r.side === side).map((r) => r.what).slice(0, 3);
  const ways = all.filter((r) => r.side === 'way').map(({ side: _side, ...w }): Way => w).slice(0, 3);
  const advice = said('advice')[0] ?? '';
  // one side only would be a push, not an answer
  if (!advice || (!said('keep').length && !ways.length)) throw Error('There was no answer in it.');
  return { keep: said('keep'), change: said('change'), ways, advice };
}

export function ideaReader(query: OneShot, env?: Record<string, string | undefined>): Minds {
  const how = (maxTurns: number) => ({ model: 'sonnet', maxTurns, ...(env ? { env } : {}) });
  return {
    async ideas(folder, written) { return toIdeas(await readOnce(query, folder, ideasPrompt(written), IDEAS, how(90), 12), written); },
    async challenge(folder, idea, d, doubt) { return toChallenge(await readOnce(query, folder, challengePrompt(idea, d, doubt), WEIGHED, how(40))); },
  };
}

/** What was read of each project, in a file of its own. */
export class IdeaShelf {
  constructor(private readonly folder: string) {}
  private file(project: string) { return join(this.folder, `${createHash('sha256').update(project).digest('hex').slice(0, 16)}.json`); }
  get(project: string): { at: number; ideas: Idea[] } | null {
    try {
      const kept = JSON.parse(readFileSync(this.file(project), 'utf8')) as { at: number; ideas: Idea[] };
      return Array.isArray(kept.ideas) ? kept : null;
    } catch { return null; }
  }
  keep(project: string, at: number, ideas: Idea[]) {
    saveFile(this.file(project), JSON.stringify({ at, ideas }));
  }
}

/** What an idea that was only tried taught has a place of its own. */
const CHOICES = /^docs\/(?:.*\/)?decisions\/(?!spike-)[^/]+\.md$/;
/** The project's own pages that tell why and how: what an agent opens before it reads the code. */
const TELLS = /^docs\/(?:.*\/)?(?:decisions|anatomy|architecture)\/.+\.md$|^docs\/(?:STACK|ARCHITECTURE|PRODUCT)\.md$|^README\.md$/;

export async function writtenIn(project: string): Promise<{ choices: Ideas['written']; pages: string[] }> {
  const files = (await git(project, ['ls-files', '-z', '--', 'docs', 'README.md']).catch(() => '')).split('\0').filter(Boolean);
  const choices = await Promise.all(files.filter((f) => CHOICES.test(f) && !/\/README\.md$/i.test(f)).slice(-60).map(async (path) => {
    const page = await readFile(join(project, path), 'utf8').catch(() => '');
    return { path, title: /^#\s+(.+?)\s*#*$/m.exec(page)?.[1]?.replace(/[*_`]/g, '') ?? '' };
  }));
  return { choices: choices.filter((c) => c.title), pages: files.filter((f) => TELLS.test(f)).slice(-60) };
}

/** Which ideas have code that was committed again after they were read. */
export const withAge = (project: string, at: number, ideas: Idea[]): Promise<Idea[]> => Promise.all(ideas.map(async ({ old: _old, ...i }): Promise<Idea> => {
  const at_ = [...i.steps, ...i.decisions].flatMap((s) => (s.where ? [{ asked: '', does: '', state: 'same' as const, where: s.where }] : []));
  return (await movedSince(project, at_, at)) ? { ...i, old: true } : i;
}));

const AROUND = 4, LINES = 16;
/** The lines a step points at, only out of a file the project keeps. */
export async function codeAt(project: string, where: string, also: string[] = [], lines = LINES): Promise<CodeAt> {
  const [, path = '', line] = /^(.+?)(?::(\d+).*)?$/.exec(place(where, 4000)) ?? [];
  if (!path || !(await git(project, ['ls-files', ...also, '--', `:(literal)${path}`])).trim()) throw Error('This code isn’t in the project anymore.');
  // a link in the project can point at anything on this computer, or at a file here that is kept out of it
  const [root, file] = await Promise.all([realpath(project), realpath(join(project, path))]), real = relative(root, file).replaceAll('\\', '/');
  if (real.startsWith('../') || isAbsolute(real) || (real !== path && !(await git(project, ['ls-files', ...also, '--', `:(literal)${real}`])).trim())) throw Error('This code isn’t in the project anymore.');
  const all = (await readFile(file, 'utf8')).split('\n');
  const from = Math.max(0, Math.min(Number(line ?? 1) - 1, all.length - 1) - AROUND);
  return { path, from: from + 1, text: all.slice(from, from + lines).join('\n').trimEnd(), ...(all.slice(from + lines).some(Boolean) ? { more: true as const } : {}) };
}
