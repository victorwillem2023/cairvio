import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { labels } from './intent';
import { DATA, fence, list, numbered, readOnce, rows, words, type OneShot } from './reader';
import { pointsOf } from '../shared/planpoints';
import type { Guarded, Point, Promised, Promises, PromiseRow, PromiseView, Shown, Swap, TryTest } from '../shared/types';

/**
 * What a piece of work promises the person, and how far each promise is: planned, built, or proven by something they can look at.
 * The promises come from the plan and from the person's own words, never from the code: code can't say what it should have done.
 */
export type Promiser = (folder: string, plan: string, asked: string) => Promise<Promised[]>;

const MOST = 8;
const text = { type: 'string' } as const;
const PROMISES = list({ say: text, point: { type: 'integer' }, from: { type: 'string', enum: ['plan', 'asked'] } }, ['say', 'point', 'from']);

export const promisesPrompt = (plan: string, asked: string) => `Someone asked for a change to their app${plan ? ', and got a plan for it' : ''}. Say what will be different for the people who use the app when it is done, as short promises that can be checked later one by one. Everything you need stands below: open no files.
${DATA}
${plan ? `- "from": "plan" when the plan says it. "asked" when the person asked for it in their own words and the plan doesn't have it, also not in other words. An example with names or numbers filled in counts as having it: with 'you add "lemon" under Hot while you sip' the plan has "tastes can be written under Hot". When the plan says why it leaves something out, or the person took it back, it is no promise.
- "point": the number of the point of the plan it comes from, or 0.` : '- "from": "asked", and "point": 0. Give 1 to 3 promises.'}
- "say": one short sentence of plain words, at most 12 words, about what a person notices in the app, like "The best route stands on top". No file names, function names or code. Keep every number and every limit that was named.
Never a promise about how the work is done: no tests, commits, files, tidying up or steps to take. One promise per thing, and nothing that nobody said.
At most ${MOST}, the most important first.

${fence('asked', asked.slice(0, 20_000))}
${plan ? `\n${fence('plan', plan.slice(0, 20_000))}\n\n${fence('points', pointsOf(plan).map((p, i) => `${i + 1}. ${p}`).join('\n'))}` : ''}`;

/** For each promise, when it must still be true. Read before the person says yes, so what is easily forgotten is agreed and not found afterwards. */
export type Sturdy = (folder: string, plan: string, asked: string, promises: Promised[]) => Promise<string[][]>;

const MOST_ALSO = 3;
const ALSO = list({ promise: { type: 'integer' }, also: { type: 'array', items: text } }, ['promise', 'also']);

export const alsoPrompt = (plan: string, asked: string, promises: Promised[]) => `Someone is about to say yes to a plan for their app. Below is what they will get, as numbered promises. For each promise, say when it must still be true in cases the plan is easily silent about, so these are built and tested from the start instead of found afterwards.
${DATA}
The folder you are in holds the app as it is now. When it has code, first open the parts this plan touches, and look for what works there now and could break. When there is none yet, go by the plan alone. The code never decides what is promised: change no promise and add none.
Think of what a real person will do: something very big, empty or odd put in; saved, closed and opened again; done twice; open in two windows; stopped or left halfway; no internet or a full disk; what they made before this change.
- "promise": the number of the promise.
- "also": 0 to ${MOST_ALSO} short sentences of plain words, at most 14 words each, each something a person can notice and somebody can check, like "Your list is complete again, also after the battery died halfway". Name a size or a number only when the plan, the request or the code gives one, or when it is an ordinary one for this app.
Only cases that are likely, or that lose somebody's work. Nothing the promise or the plan says already, nothing that asks for a new feature, and nothing about code, files or tests. Many promises need none: leave those out.

${numbered(promises)}

${fence('asked', asked.slice(0, 20_000))}

${fence('plan', plan.slice(0, 20_000))}`;

export function toAlso(out: unknown, promises: Promised[]): string[][] {
  const all = promises.map((): string[] => []);
  for (const r of rows(out)) {
    const mine = typeof r.promise === 'number' ? all[r.promise - 1] : undefined;
    for (const x of mine && Array.isArray(r.also) ? r.also : []) { const say = words(x, 160); if (say && mine!.length < MOST_ALSO && !mine!.includes(say)) mine!.push(say); }
  }
  return all;
}

export const sturdy = (query: OneShot, env?: Record<string, string | undefined>): Sturdy => async (folder, plan, asked, promises) =>
  toAlso(await readOnce(query, folder, alsoPrompt(plan, asked, promises), ALSO, { maxTurns: 25, ...(env ? { env } : {}) }, 4), promises);

export const withAlso = (list: Promised[], also: string[][]): Promised[] => list.map((p, i) => (also[i]?.length ? { ...p, also: also[i]! } : p));

const LEFT_OUT = /\b(?:not|no|never|without|later|instead|skip|leave|leaves|left)\b|n['’]t\b/i;
const bigWords = (s: string) => s.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? [];
/** One line of the plan has all its words, and leaves nothing out: then the plan does have it, whatever the reader said. */
function standsIn(plan: string, say: string): boolean {
  const mine = bigWords(say);
  return mine.length > 2 && !LEFT_OUT.test(say) && plan.split('\n').some((l) => { const has = new Set(bigWords(l)); return !LEFT_OUT.test(l) && mine.every((w) => has.has(w)); });
}

/** Only promises that say something, each once. Without a plan nothing can be missing from it. */
export function toPromises(out: unknown, plan: string): Promised[] {
  const points = pointsOf(plan);
  const seen = new Set<string>();
  return rows(out).flatMap((r): Omit<Promised, 'id'>[] => {
    const say = words(r.say, 140);
    if (!say || seen.has(say.toLowerCase())) return [];
    seen.add(say.toLowerCase());
    const point = typeof r.point === 'number' ? points[r.point - 1] : undefined;
    return [{ say, ...(plan && r.from === 'asked' && !standsIn(plan, say) ? { asked: true as const } : point ? { point } : {}) }];
  }).slice(0, plan ? MOST : 3).map((p, i) => ({ id: `p${i + 1}`, ...p }));
}

const FOUND = list({ wish: { type: 'integer' }, words: text }, ['wish', 'words']);
export const foundPrompt = (plan: string, wishes: Promised[]) => `Someone asked for a few things, and got a plan. Somebody else says that the plan leaves out the wishes below. Check that, because it is often wrong: a plan says a wish in other words, as an example with names filled in, as steps one after the other, or as a scene. Everything you need stands below: open no files.
${DATA}
Give only the wishes that somebody gets when exactly this plan is built.
- "wish": the number of the wish.
- "words": the words of the plan that say it, copied letter by letter, one line at most.
Leave a wish out when the plan has only a part of it, or says that it comes later or not at all.

${numbered(wishes)}

${fence('plan', plan.slice(0, 20_000))}`;
const flatly = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** A wish that turns out to stand in the plan is no gap. Only words that are really there count. */
export function withFound(all: Promised[], out: unknown, plan: string): Promised[] {
  const gaps = all.filter((p) => p.asked), there = flatly(plan);
  const found = new Set(rows(out).flatMap((r) => { const said = flatly(words(r.words, 400)), p = typeof r.wish === 'number' ? gaps[r.wish - 1] : undefined; return p && said.length > 11 && there.includes(said) ? [p.id] : []; }));
  return all.map(({ asked, ...p }) => (asked && !found.has(p.id) ? { ...p, asked } : p));
}

export const promiser = (query: OneShot, env?: Record<string, string | undefined>): Promiser => async (folder, plan, asked) => {
  const read = (prompt: string, form: typeof PROMISES) => readOnce(query, folder, prompt, form, { model: 'sonnet', maxTurns: 6, ...(env ? { env } : {}) }, 3);
  const all = toPromises(await read(promisesPrompt(plan, asked), PROMISES), plan), gaps = all.filter((p) => p.asked);
  // "your plan misses this" holds the person up, so it is looked at twice
  return gaps.length ? withFound(all, await read(foundPrompt(plan, gaps), FOUND).catch(() => null), plan) : all;
};

/** The promises of a spec are written down already, each with the name of its test. */
export function inSpec(spec: string): Promised[] {
  const part = /^## What the user sees\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(spec.replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, ''))?.[1] ?? '';
  return [...part.matchAll(/^[-*] +(.+(?:\n +.+)*)/gm)].flatMap((m) => {
    const line = m[1]!.replace(/\s+/g, ' ');
    const test = /\bTest:\s*["“]([^"”]+)["”]/.exec(line)?.[1];
    const say = line.replace(/\s*\(?\bTest:.*$/, '').replace(/[*_`]/g, '').trim();
    return say.length > 3 && !say.startsWith('<') ? [{ say, ...(test ? { test } : {}) }] : [];
  }).slice(0, 14).map((p, i) => ({ id: `p${i + 1}`, ...p }));
}

/** The spec this session wrote or follows, when its folder has one. */
export async function specIn(folder: string, topic: string): Promise<string> {
  const specs = join(folder, '.cairvio', 'specs');
  const file = (await readdir(specs).catch(() => [])).find((f) => f === `${topic}.md`);
  return file ? readFile(join(specs, file), 'utf8') : '';
}

/** When nobody could turn the plan into promises, its own points are the promises. */
export const asWritten = (plan: string): Promised[] => pointsOf(plan).slice(0, MOST).map((p, i) => ({ id: `p${i + 1}`, say: p, point: p }));

export const markOf = (from: string) => createHash('sha256').update(from).digest('hex').slice(0, 16);

/** The promises as they count now. One the person changed after their yes is another promise, so proof of the old one doesn't count for it.
 * A spec has its own words, so nobody can say which of its promises a changed point of the plan is: there the agent writes the change into the spec. */
export function inForce({ list, spec }: Pick<Promises, 'list' | 'spec'>, swaps: Swap[] = []): Promised[] {
  if (spec) return list;
  const out = [...list];
  for (const s of swaps) {
    const at = out.findIndex((p) => p.point === s.point || (!p.point && p.say === s.point));
    const now: Promised = { id: `s${markOf(`${s.point}\n${s.to}`).slice(0, 8)}`, say: s.to, point: s.point };
    if (at < 0) out.push(now); else out[at] = now;
    for (let i = out.length - 1; i > at && at >= 0; i--) if (out[i]!.point === s.point) out.splice(i, 1);
  }
  return out;
}

const WORST: Record<Point['state'], number> = { differs: 3, extra: 2, same: 1, missing: 0 };
/** One answer per promise when the work stands in more than one folder: it is missing only when it is in none of them, and one that can be shown goes first. */
export function perPromise(points: Point[]): Point[] {
  const rank = (p: Point) => WORST[p.state] + (p.where ? 0.5 : 0);
  return points.filter((p, i) => !p.promise || !points.some((o, n) => o.promise === p.promise && n !== i && (rank(o) > rank(p) || (rank(o) === rank(p) && n < i))));
}

export interface Known {
  promises: Promised[];
  /** What the reader found. `current`: about the code and the plan as they are now. */
  read?: { points: Point[]; current: boolean };
  reading: boolean;
  finding: boolean;
  failed: boolean;
  /** Work that can be looked at. */
  built: boolean;
  /** Built in the project's own folder, where nothing is read back. */
  inPlace?: boolean;
  /** The plan waits for a yes. */
  waits: boolean;
  /** The agent isn't done yet, so what isn't there is no mistake. */
  still?: boolean;
  /** The project's tests ran on this code, and passed. */
  passed: boolean;
  tests: TryTest[];
  /** Whether the test of each promise notices broken code. */
  guards?: Guarded | undefined;
  /** The ones the person looked at in the app by themselves. */
  mine?: string[];
  /** The one the person is being asked about. */
  asking?: Point | undefined;
}

const WEAK = 'All tests also pass when this is broken.';
const READ = 'It stands in the code. Cairvio has no proof yet that it works.';
const IN_PLACE = 'This small change was made in the project itself, and Cairvio doesn’t read that back. Look at it in your app.';
const DECIDED = { asked: 'It is being changed', code: 'You said this is fine' } as const;

function rowOf(p: { id: string; say: string; also?: string[] }, k: Known, point: Point | undefined, extra: boolean): PromiseRow {
  const row = { id: p.id, say: p.say, ...(p.also ? { also: p.also } : {}), ...(extra ? { extra: true as const } : {}), ...(point && point === k.asking ? { asking: true as const } : {}) };
  const tests = extra ? [] : k.tests.map((t, n) => ({ t, n })).filter(({ t }) => t.proves?.includes(p.id));
  const code: Shown[] = point?.where ? [{ by: 'code', where: point.where }] : [];
  if (point && point.state !== 'same') {
    if (point.right === 'code') return { ...row, stage: 'settled', proof: code, says: point.does && !extra ? `${point.does} ${DECIDED.code}.` : `${labels(point)[1]}, you said.` };
    if (k.still && point.state === 'missing' && !point.right && !extra) return { ...row, stage: 'planned', proof: [], says: 'Still to build.' };
    return { ...row, stage: 'look', proof: code, says: point.right ? `${DECIDED.asked}.` : extra ? 'You didn’t ask for this.' : point.does ? `The app does this: ${point.does}` : 'This isn’t in the app yet.' };
  }
  const bad = tests.find(({ t }) => t.run?.state === 'bad');
  if (bad) return { ...row, stage: 'look', proof: [{ by: 'film', test: bad.n, of: bad.t }], says: 'It went wrong when Cairvio tried it.' };
  const good = tests.find(({ t }) => t.run?.state === 'good');
  const guard = k.guards?.[p.id];
  const test: Shown[] = point?.test && k.passed ? [{ by: 'test', name: point.test.name, at: point.test.at, ...(guard ? { guard } : {}) }] : [];
  const weak = test.length > 0 && guard?.state === 'missed';
  const proof: Shown[] = [...(point ? code : []), ...test, ...(good ? [{ by: 'film' as const, test: good.n, of: good.t }] : [])];
  const next = tests.find(({ t }) => !t.run || t.run.state === 'stuck');
  const watch = !good && next ? { watch: next.n } : {};
  const stuck = next?.t.run?.why ? `It couldn’t be tried. ${next.t.run.why}` : undefined;
  if (good || (test.length && !weak)) return { ...row, stage: 'proven', proof, ...(weak ? { says: WEAK } : {}), ...watch };
  if (k.mine?.includes(p.id)) return { ...row, stage: 'settled', mine: true, proof, says: 'You looked at this yourself.' };
  // a test that passes on broken code shows nothing, and stays there to look at; a place in the code is only where somebody read it
  if (proof.length) return { ...row, stage: 'built', proof, says: weak ? WEAK : stuck ?? READ, ...watch };
  const says = k.reading ? {} : k.inPlace ? { says: IN_PLACE } : stuck ? { says: stuck } : point ? { says: 'It reads as done, but nothing shows where.' } : k.read?.current ? { says: 'Cairvio hasn’t looked at this one yet.' } : k.read ? { says: 'The code changed, so this has to be looked at again.' } : {};
  return { ...row, stage: 'built', proof: [], ...says, ...watch };
}

/** Somebody found it in the code: nothing for the person to look at, and no proof either. */
export const wasRead = (r: PromiseRow) => r.stage === 'built' && r.proof.some((p) => p.by === 'code');
/** The person said yes to the work, so nothing is asked about it anymore. What was proven stays proven, and the rest is not called that. */
export const whenSaved = (view: PromiseView | null): PromiseView | null => view && {
  ...view, open: false,
  rows: view.rows.map(({ gap: _gap, watch: _watch, asking: _asking, ...r }): PromiseRow => (r.stage === 'proven' || r.stage === 'settled' ? r : { ...r, stage: 'settled', saved: true, says: 'You said yes to the work as it was.' })),
};

/** Every promise with how far it is, and what the code does that nobody asked. */
export function promised(k: Known): PromiseView | null {
  const points = k.read?.current ? k.read.points : [];
  const rows = k.promises.map((p): PromiseRow => (k.built ? rowOf(p, k, points.find((x) => x.promise === p.id), false)
    : { id: p.id, say: p.say, ...(p.also ? { also: p.also } : {}), stage: 'planned', proof: [], ...(p.asked && k.waits ? { gap: true, says: 'You asked this, the plan doesn’t have it.' } : {}) }));
  // what the reader compared outside the promises: asked in between, or never asked at all
  if (k.built) points.forEach((x, i) => { if (!x.promise || !k.promises.some((p) => p.id === x.promise)) rows.push(rowOf({ id: `x${i}`, say: x.asked || x.does }, k, x, x.state === 'extra')); });
  if (!rows.length && !k.reading && !k.finding) return null;
  const left = rows.some((r) => r.gap || (k.built && r.stage !== 'proven' && r.stage !== 'settled' && !wasRead(r)));
  return { rows, ...(k.reading ? { now: 'reading' as const } : k.finding ? { now: 'finding' as const } : {}), ...(k.failed ? { failed: true as const } : {}), open: left };
}

/** How many promises nobody has looked at, so nothing says all is well about them. */
export const unseen = (view: PromiseView | null) => view?.rows.filter((r) => r.stage === 'built' && !wasRead(r)).length ?? 0;

/** What the promises of a session are taken from now: its spec, or else its plan, or else the request. Of a spec only the promises count: the agent also writes down in it how its tests went. */
export const sourceOf = (spec: string, plan: string): string => (inSpec(spec).length ? markOf(JSON.stringify(inSpec(spec))) : plan ? markOf(plan) : 'request');
