import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import type { FirstCard, MadeWith, QuickLook, QuickWay, StackPick, Start, StartIn } from '../shared/types';
import { promisesIn, wayOfLook } from '../shared/quick';
import { git } from './changes';
import { boardPart } from './given';
import { whatIsItLine } from './starting-heard';
import { DATA, fence, readOnce, rows, words, type OneShot } from './reader';

/**
 * A first version of an app in one go. While the person plays with it nothing is planned, promised or reviewed; only what the agent may
 * do stays as it always is. When they want to build on it, a fresh agent reads it once: what the person said or liked becomes a
 * promise, what nobody asked for is put to them, and what is weak in quick code gets a name.
 */

/** What the agent has to know, in a file, because these are not the person's words. */
export const firstRules = ({ folder, topic, sees, others, made, game, start, stack }: { folder: string; made?: MadeWith | undefined; /** What a plugin started it with. */ start?: StartIn | undefined; /** What code stack was picked for an app. */ stack?: StackPick | undefined; game?: boolean | undefined; topic: string; sees: boolean; /** The folders of the versions before this one. */ others: string[] }) => `# How we work on this first version

I want something to try as soon as possible. What I wrote is all there is: make a first version of the whole idea in one go.

- Work only in this folder: \`${folder}\` (branch \`${topic}\`). It is a new project that holds nothing yet but its settings.
- Ask me no questions and show me no plan. Where I didn't say something, choose the simplest thing that makes it nice to use.
- For now this goes before what CLAUDE.md or AGENTS.md says about plans, cards, specs, tests, docs and reviews. All of that comes when I say I want to build on this version. What you may do on this computer stays as it is.
- Don't commit or push, and don't ask me about it.
${start && !start.shown ? `- It opens in a window of its own, so it is not beside this talk. When it is done, say with which one command I start it.\n` : stack === 'python' ? `- It runs in Python without a browser preview beside this talk. When it is done, say with which one command I start it.\n` : `- The app opens beside this talk by itself, as soon as package.json has a "dev" script and its packages are there. That script starts all of it with one command, listens on 127.0.0.1, on the port in the environment variable PORT, and takes in changes by itself while it runs. Don't start or stop it yourself.
`}- Do that early: first the smallest screen that runs, then the rest, so I can watch it grow.
${start ? `- It is ${start.kind === 'game' ? 'a game' : 'an app'} in ${start.title}, and it stays that.${start.folder ? ` Its own code is in the folder \`${start.folder}\`.` : ''} What starts it and what checks it is there already: leave that as it is, and add no other engine. The plugin \`${start.plugin}\` has a skill that says how work in it goes, when it is on.\n` : ''}${start ? '' : made === 'godot' ? '- It is a game in Godot, in the folder `game`, and it stays that. package.json has its "dev" script already: leave that and tools/preview.mjs as they are. Make real scenes with nodes in them, so I can move things by hand in Godot, and draw nothing from code that can be a node.\n' : stack === 'python' ? '- Follow docs/STACK.md: it is a Python project managed with uv and tested with pytest. Add packages in pyproject.toml only, and leave npm out.\n' : stack === 'expo' ? '- Follow docs/STACK.md: build it as an Expo (React Native) phone app in TypeScript, keeping core logic cleanly separated. You may add well-known packages with npm, and only in this folder.\n' : '- You may add well-known packages with npm, and only in this folder. Follow docs/STACK.md for the chosen framework and language.\n'}${game ? `${made === 'godot' || start ? '' : '- It is made from code and plays in a browser, also where my words name another program.\n'}- Keep the numbers that decide how it plays, such as speeds, sizes and places, together in one JSON file. Then I can have the same made in another way.\n` : ''}- What I fill in is still there after a restart. Keep that in a folder called \`data\`, and put that one in .gitignore. Never use real accounts, keys or money.
- It works on a phone and on a computer, and it looks cared for: real words and a few good examples in it, no placeholders.
${sees ? '- `look` (a tool of `cairvio`) shows you the app, and `use` presses, types and turns things in a copy of it. Use them before you say it is done: press through what I asked for.\n' : ''}${others.length ? `- There is an earlier version in ${others.map((o) => `\`${o}\``).join(' and ')}. Change nothing there. This one starts anew: do what I asked to be different, and don't copy its code.\n` : ''}- When it is done, say so in one line. Then a line "You didn’t say, so I chose:" with at most five short points, in plain words, of what I could want differently. No technical words, and no list of files.
- After that I say what should change, and you change it directly, in small steps.
`;

/** What the person said about it, and what the agent told them. */
export interface Talked { said: string[]; told: string }

const text = { type: 'string' } as const;
const FOUND = {
  type: 'object', additionalProperties: false, required: ['points', 'base', 'because'],
  properties: {
    points: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'say', 'quote', 'why', 'fix', 'size'], properties: {
      kind: { type: 'string', enum: ['said', 'liked', 'extra', 'weak', 'next'] }, say: text, quote: text, why: text, fix: text, size: { type: 'string', enum: ['Small', 'Medium', 'Large'] },
    } } },
    base: { type: 'string', enum: ['good', 'wrong'] }, because: text,
  },
};

export const lookPrompt = ({ said, told }: Talked, measured: string) => `Someone let an agent make a first version of their app in one go, quickly and without a plan. They played with it, and now they want to build on it. Read the code in this folder, and say what they have to know.
${DATA}
Write for someone who doesn't read code: short, everyday words in the language they wrote in. No file names, function names or technical words, also not in "why" and "because".

Give points of these kinds. Leave a field empty when nothing is said about it here.
- "said": something they asked for in their own words, as one short sentence of at most 12 words about what a person notices in the app. "quote": the exact words of theirs it comes from, copied letter for letter from <said>.
- "liked": something they said is good as it is, in the same way, with its "quote".
  At most 8 of these two together, the most important first. What they took back later is none. Never one that comes from the code or from what the agent chose: code can't say what it should do.
- "extra": something the app does that a person notices and that they never asked for. At most 5. "say": what it does, in at most 12 words.
- "weak": what will break or get in the way when more is built on this, only what you saw in the code. At most 4, the worst first. "say": what is wrong, in at most 14 words. "why": what the person would notice of it, in one sentence. "fix": the piece of work that repairs it, starting with a verb, at most 7 words. "size": how big that is.
- "next": exactly one: the piece of work that adds most for them after that, from what they asked for and isn't there yet, or else a small step that follows from it. "fix": its title, starting with a verb. "say": what they can do when it is finished.

"base": "good" when the weak spots can be repaired one by one while the app keeps working. "wrong" only when most of the code would have to change for it, for example because how things are kept, or what it is built with, doesn't fit what they want.
"because": one sentence that says why, for the person.

${fence('said', said.join('\n\n').slice(0, 20_000))}

${fence('agent', told.slice(0, 6000))}

${fence('measured', measured)}`;

const flat = (s: string) => s.toLowerCase().replace(/[“”"]/g, '"').replace(/[‘’`]/g, '\'').replace(/\s+/g, ' ').trim();
type Found = Pick<QuickLook, 'keeps' | 'extras' | 'weak' | 'next' | 'advice' | 'because'>;

/** A promise only counts with words of the person behind it. What the reader made up itself is left out. */
export function toFound(out: unknown, said: string[]): Found {
  const all = flat(said.join('\n\n')), seen = new Set<string>();
  const found = rows(out).flatMap((r) => {
    const kind = words(r.kind), say = words(r.say, 160);
    if (!say || seen.has(`${kind} ${say.toLowerCase()}`)) return [];
    seen.add(`${kind} ${say.toLowerCase()}`);
    const size = (['Small', 'Medium', 'Large'] as const).find((s) => s === r.size) ?? 'Medium';
    return [{ kind, say, quote: words(r.quote, 300), why: words(r.why, 300), fix: words(r.fix, 80), size }];
  });
  const of = (...kinds: string[]) => found.filter((f) => kinds.includes(f.kind));
  const o = out as { base?: unknown; because?: unknown };
  const next = of('next').find((n) => n.fix);
  return {
    keeps: of('said', 'liked').filter((k) => flat(k.quote).length > 2 && all.includes(flat(k.quote))).slice(0, 8).map((k, i) => ({ id: `k${i + 1}`, say: k.say, from: k.kind as 'said' | 'liked', quote: k.quote })),
    extras: of('extra').slice(0, 5).map((e, i) => ({ id: `e${i + 1}`, say: e.say })),
    weak: of('weak').filter((w) => w.fix).slice(0, 4).map(({ say, why, fix, size }) => ({ say, why, fix, size })),
    ...(next ? { next: { title: next.fix, what: next.say, size: next.size } } : {}),
    advice: o.base === 'wrong' ? 'again' : 'repair', because: words(o.because, 300),
  };
}

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|gd|css|html)$/, TEST = /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.\w+$/;
async function codeIn(folder: string) {
  const files = (await git(folder, ['ls-files', '--cached', '--others', '--exclude-standard'])).split('\n').filter((f) => CODE.test(f) && !/^(?:\.claude|\.codex|\.cairvio|workflow|docs)\//.test(f) && existsSync(join(folder, f)));
  return { files, tall: files.filter((f) => !TEST.test(f)).map((f) => ({ f, lines: readFileSync(join(folder, f), 'utf8').split('\n').length })).sort((a, b) => b.lines - a.lines) };
}
/** A file with more lines than this is a package that was copied in. */
const MOST_OWN = 5000;
/** The lines of code of a version, without its tests, copied packages and the preview that Cairvio put there. */
export const linesIn = async (folder: string) => (await codeIn(folder)).tall.reduce((n, x) => n + (x.f === 'tools/preview.mjs' || x.lines > MOST_OWN || /(?:^|\/)(?:vendor|libs?)\/|\.min\./.test(x.f) ? 0 : x.lines), 0);
/** What can be counted without reading: how much there is, what is big, and whether anything tests it. */
export async function measure(folder: string): Promise<string> {
  const { files, tall } = await codeIn(folder);
  return `${tall.length} files with code, ${tall.reduce((n, x) => n + x.lines, 0)} lines together. ${files.length - tall.length} files with tests.\nThe biggest: ${tall.slice(0, 5).map((x) => `${x.f} (${x.lines} lines)`).join(', ') || 'none'}.`;
}

export type Judge = (folder: string, talked: Talked) => Promise<Found>;
export const judgeVersion = (query: OneShot, env?: Record<string, string | undefined>): Judge => async (folder, talked) =>
  toFound(await readOnce(query, folder, lookPrompt(talked, await measure(folder)), FOUND, { model: 'sonnet', maxTurns: 40, ...(env ? { env } : {}) }), talked.said);

/** The code and the words a look was about: with either of them changed, it has to be done again. */
export const lookKey = (tree: string, said: string[]) => createHash('sha256').update(`${tree}\n${said.join('\n\n')}`).digest('hex').slice(0, 16);

const NO_NAME = new Set(['a', 'an', 'the', 'i', 'we', 'want', 'make', 'build', 'app', 'application', 'website', 'site', 'game', 'that', 'which', 'for', 'to', 'my', 'our', 'me', 'us', 'need', 'would', 'like', 'please', 'with', 'something', 'where', 'can', 'you', 'of', 'and', 'in', 'on', 'is', 'it', 'een', 'ik', 'wil', 'maak', 'die', 'dat', 'voor', 'onze', 'mijn', 'met', 'de', 'het']);
/** A working name out of the person's own words, for when nobody could think of one. */
export function nameFrom(wanted: string): string {
  const all = wanted.split('\n')[0]!.match(/[\p{L}\d]+/gu) ?? [], own = all.filter((w) => !NO_NAME.has(w.toLowerCase())).slice(0, 2).join(' ');
  const name = (own || 'First version').slice(0, 30);
  return name[0]!.toUpperCase() + name.slice(1);
}

const cell = (t: string) => t.replace(/\s+/g, ' ').trim();
/** The page every later plan starts from. */
export function firstPage(s: Start, look: QuickLook, example: string): string {
  const keeps = promisesIn(look), out = look.extras.filter((e) => e.choice === 'out'), open = look.extras.filter((e) => !e.choice);
  const list = (title: string, about: string, all: string[]) => (all.length ? `## ${title}\n${about}\n\n${all.map((x) => `- ${x}`).join('\n')}\n\n` : '');
  const from = { said: 'asked by the owner', liked: 'liked by the owner', kept: 'kept by the owner' };
  return `# ${cell(s.name)}: the product

What this app is for. Every plan starts from this page, and it changes when what we learn changes it.

## What it is
${s.words.trim().split('\n').map((l) => `> ${l}`).join('\n')}

${whatIsItLine(s)}

${list('What it must keep doing', 'Promises: a change that breaks one of these needs the owner’s yes first.', keeps.map((k) => `${cell(k.say)} (${from[k.from]})`))}${list('What has to go', 'The first version did this and the owner doesn’t want it.', out.map((e) => cell(e.say)))}${list('Not decided', 'The first version does this and nobody asked for it. It is no promise.', open.map((e) => cell(e.say)))}## How it began
${wayOfLook(look) === 'repair' ? 'A first version was made in one go, without a plan or tests. The project goes on from that code, and its weak spots come first.' : `A first version was made in one go, without a plan or tests. It is only the example of how the app looks and works: branch \`${example}\`. It is built again here, and no code is copied from it.`}

${list('What was weak in the first version', wayOfLook(look) === 'repair' ? 'Each of these is a card.' : 'The new one has to do this better.', look.weak.map((w) => `**${cell(w.say)}** ${cell(w.why)}`))}`.trimEnd() + `\n${boardPart(s)}`;
}

/** The first pieces of work when the version itself is the start: what the person doesn't want goes, what is weak is repaired, and then something new. */
export function repairCards(look: QuickLook): FirstCard[] {
  const out = look.extras.filter((e) => e.choice === 'out');
  const cards: FirstCard[] = [
    ...(out.length ? [{ title: 'Take out what you didn’t want', what: `This goes: ${out.map((e) => e.say.replace(/[.\s]+$/, '')).join('; ')}.`, size: 'Small' as const }] : []),
    ...look.weak.map((w): FirstCard => ({ title: w.fix, what: [w.say.replace(/[.\s]+$/, ''), w.why].filter(Boolean).join('. '), size: w.size })),
    ...(look.next ? [look.next] : []),
  ];
  return cards.length ? cards : [{ title: 'Put tests around what it does', what: 'Everything it must keep doing gets a test, so nothing breaks unnoticed.', size: 'Medium' }];
}

const quoted = (t: string) => t.replace(/[“”\s]+/g, ' ').trim();
/** Starts one of the first cards. */
export const firstCardWords = (title: string, way: QuickWay, example: { topic: string }) =>
  `/work Build “${quoted(title)}”, one of the first cards of this new project. It has no number on the board. docs/PRODUCT.md says what the app must keep doing.${way === 'again' ? ` The first version is only the example of how it looks and works: look at it in the folder of its branch ${example.topic}, and copy no code from it.` : ''} The project isn’t on GitHub yet, so show me the plan here.`;

/** Saves everything of a version on its own branch. What was saved already stays as it is, so it can be done again after a stop halfway. */
export async function saveVersion(folder: string, says: string, env: Record<string, string> = {}): Promise<void> {
  await git(folder, ['add', '-A']);
  if ((await git(folder, ['status', '--porcelain'])).trim()) await git(folder, ['commit', '-m', says], env);
}
/** Brings the branch of a version into the project itself. When the two can't go together, the project stays as it was. */
export async function takeVersion(project: string, topic: string, env: Record<string, string> = {}): Promise<void> {
  try { await git(project, ['merge', '--no-edit', topic], env); } catch (e) {
    const clash = (await git(project, ['ls-files', '--unmerged']).catch(() => '')).trim();
    await git(project, ['merge', '--abort']).catch(() => undefined);
    throw clash ? Object.assign(Error(), { stderr: 'the project has other changes in the same places. Nothing of it was changed' }) : e;
  }
}
/** What the person filled in while they played stays with the version they keep. Git leaves it out, so it is copied, and never over something that is there. */
export async function takeData(from: string, project: string): Promise<void> {
  if (existsSync(join(from, 'data'))) await cp(join(from, 'data'), join(project, 'data'), { recursive: true, force: false });
}
