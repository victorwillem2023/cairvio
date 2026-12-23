import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { COUNT, type Goes, type How, type Spot, type Thought } from '../shared/storm';
import { DATA, fence, list, readOnce, rows, words, type OneShot } from './reader';

/** What the one that thinks along knows of the app. */
export interface AppNow { /** What the app is for, in its own page. */ about: string; does: { name: string; idea: string }[]; cards: string[] }
export interface Asked { how: How; from: Pick<Thought, 'text' | 'more'>[]; /** What stands on the board already. */ there: string[]; app: AppNow }
export interface Take { text: string; more: string; odd?: true }
export type Dreamer = (folder: string, asked: Asked) => Promise<Take[]>;

export const WORDS = 500, MOST = 300;
const text = { type: 'string' } as const;
const TAKES = list({ name: text, idea: text, strange: { type: 'boolean' } }, ['name', 'idea', 'strange']);

const ASKS: Record<How, string> = {
  wild: 'Take the thought somewhere else, in clearly different directions: another moment of the day, another person, another feeling, something from a very different world. No two may be the same idea in other words. Exactly one has "strange" true: absurd at first sight, and still about this app, so that it makes the owner laugh and then think.',
  wilder: 'The owner likes where this goes and wants it further out. Break a rule every app like this follows, in each of them. Two have "strange" true.',
  more: 'The owner likes this one. Stay close to what makes it good, and change one thing about it each time. None is strange.',
  mix: 'The owner laid two thoughts on each other. Every answer needs both: leave one out and it falls apart. Say in the sentence what comes of the two together. At most one is strange.',
};

export function wildPrompt({ how, from, there, app }: Asked): string {
  return `You brainstorm with the owner of an app, who doesn't read code and thinks in pictures. This is play: nothing gets built from it by itself, so don't be careful, and don't judge.
${DATA} Everything you need stands here: open no files.

${from.length ? ASKS[how] : `There is no thought yet. Surprise the owner with things their app could be or do that they never thought of. ${ASKS.wild}`}

Give ${COUNT[how]} ideas.
- "name": 2 to 6 words that make you see it, like "The loop that waits for rain". No name of a technique, no "smart", "AI" or "platform".
- "idea": one sentence of at most 20 plain words: what somebody sees or does. Concrete, with something of this very app in it.
- "strange": as said above.
Leave out what the app does already and what stands on the board already.

${from.length ? `${fence('thought', from.map((t) => [t.text, t.more].filter(Boolean).join(': ')).join('\n\n'))}\n\n` : ''}${fence('app', [app.about, app.does.length ? `What it does now:\n${app.does.map((d) => `- ${d.name}: ${d.idea}`).join('\n')}` : '', app.cards.length ? `Planned already:\n${app.cards.map((c) => `- ${c}`).join('\n')}` : ''].filter(Boolean).join('\n\n') || 'Nothing is written about the app yet.')}${there.length ? `\n\n${fence('board', there.map((t) => `- ${t}`).join('\n'))}` : ''}`;
}

const one = (s: string) => s.replace(/\s+/g, ' ').trim();
export function toTakes(out: unknown, how: How, there: string[]): Take[] {
  const seen = new Set(there.map((t) => one(t).toLowerCase()));
  const odd = how === 'more' ? 0 : how === 'wilder' ? 2 : 1;
  let strange = 0;
  const takes = rows(out).flatMap((r): Take[] => {
    const [name, idea] = [one(words(r.name, 80)), one(words(r.idea, 220))];
    if (!name || !idea || seen.has(name.toLowerCase())) return [];
    seen.add(name.toLowerCase());
    return [{ text: name, more: idea, ...(r.strange === true && strange++ < odd ? { odd: true as const } : {}) }];
  }).slice(0, COUNT[how]);
  if (!takes.length) throw Error('Nothing new came out of it. Try it again.');
  return takes;
}

export const dreamer = (query: OneShot, env?: Record<string, string | undefined>): Dreamer => async (folder, asked) =>
  toTakes(await readOnce(query, folder, wildPrompt(asked), TAKES, { model: 'haiku', maxTurns: 8, ...(env ? { env } : {}) }, 3).catch(() => { throw Error('Claude gave no ideas this time. Try it again.'); }), asked.how, asked.there);

const PAGE = 6000;
/** The page that says what the app is for. */
export async function aboutApp(project: string): Promise<string> {
  for (const page of ['docs/PRODUCT.md', 'README.md']) {
    const said = await readFile(join(project, page), 'utf8').catch(() => '');
    if (said.trim()) return said.slice(0, PAGE);
  }
  return '';
}

export interface Kept { thoughts: Thought[]; spots: Record<string, Spot> }
const GOES: Goes[] = ['try', 'real', 'keep'];
const near = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6;
export const spotOf = (v: unknown): Spot | null => { const s = v as Partial<Spot> | null; return s && near(s.x) && near(s.y) ? { x: Math.round(s.x), y: Math.round(s.y) } : null; };
/** Only what is a thought; the rest of a file from another version is left out. */
export function toKept(raw: unknown): Kept {
  const all = (raw ?? {}) as { thoughts?: unknown; spots?: unknown };
  const ids = new Set<string>();
  const thoughts = (Array.isArray(all.thoughts) ? all.thoughts : []).flatMap((v: unknown): Thought[] => {
    const t = (v ?? {}) as Partial<Record<keyof Thought, unknown>>, at = spotOf(v), said = words(t.text, WORDS), id = words(t.id, 60);
    if (!at || !said || !id || ids.has(id)) return [];
    ids.add(id);
    const went = (t.went ?? {}) as { as?: unknown; session?: unknown }, as = GOES.find((g) => g === went.as);
    return [{
      id, text: said, by: t.by === 'claude' ? 'claude' : 'you', from: Array.isArray(t.from) ? t.from.filter((f): f is string => typeof f === 'string').slice(0, 4) : [], ...at, at: typeof t.at === 'number' ? t.at : 0,
      ...(words(t.more) ? { more: words(t.more) } : {}), ...(t.odd === true ? { odd: true as const } : {}), ...(typeof t.drawing === 'string' ? { drawing: t.drawing } : {}), ...(as && typeof went.session === 'string' ? { went: { as, session: went.session } } : {}),
    }];
  });
  const spots = Object.entries(typeof all.spots === 'object' && all.spots ? all.spots : {}).flatMap(([k, v]) => { const at = spotOf(v); return at ? [[k, at] as const] : []; });
  return { thoughts, spots: Object.fromEntries(spots) };
}

/** The ideas board of each project, in a file of its own beside the app's other notes. */
export class StormShelf {
  constructor(private readonly folder: string) {}
  private file(project: string) { return join(this.folder, `${createHash('sha256').update(project).digest('hex').slice(0, 16)}.json`); }
  get(project: string): Kept {
    const file = this.file(project);
    if (!existsSync(file)) return { thoughts: [], spots: {} };
    const raw = readFileSync(file, 'utf8');
    try { return toKept(JSON.parse(raw)); } catch {
      copyFileSync(file, `${file}.broken`); // the next thought writes over it
      return { thoughts: [], spots: {} };
    }
  }
  keep(project: string, now: Kept) {
    mkdirSync(this.folder, { recursive: true });
    const file = this.file(project);
    for (let tries = 1; ; tries++) {
      try { writeFileSync(`${file}.next`, JSON.stringify(now)); renameSync(`${file}.next`, file); return; } catch (e) {
        if (tries === 5) throw e;
        // on Windows another program can hold the file for a moment, and what is written here can have cost a reading
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, tries * 20);
      }
    }
  }
}

export const thoughtOf = (said: string, at: Spot, more: Partial<Thought> = {}): Thought => ({ id: randomUUID(), text: said, by: 'you', from: [], ...at, at: Date.now(), ...more });
