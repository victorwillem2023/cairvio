import { createHash } from 'node:crypto';
import type { Changes, Example, Examples, Outcome, Promised, PromiseView, Ran, Verdict, VerdictLine } from '../shared/types';
import type { Gave } from './play';
import { wasRead } from './promises';
import { DATA, fence, list, numbered, patchOf, readOnce, rows, words, type OneShot, type ReadWork } from './reader';
import type { Pair } from './replay';

/** A fresh agent that only reads picks the input. It never runs anything: Cairvio does that itself. `agreed`: all the person asked and said yes to. */
export type Caser = (w: ReadWork, agreed: string) => Promise<Example[]>;

/** Said by the buttons under an example. The file holds an agent's words and the project's own data. */
export const UNDO_RAN = 'This changed, and I never asked for it. Put it back the way it was, keep the rest of your work, and hand it over again.';
export const FIX_RAN = 'This gives something else than we agreed. Find out why, solve it, and hand it over again.';
export const MEANT_RAN = 'I asked for a change here, but this isn’t what I meant. Read my request again, ask me when it isn’t clear, and hand it over again.';

const MOST = 6;
const text = { type: 'string' } as const;
const FIELDS = { input: text, file: text, function: text, args: text, look: text, of: text, limit: { type: 'string', enum: ['', 'under', 'on', 'over'] }, promise: { type: 'integer' }, same: { type: 'boolean' }, expect: text, agreed: text, asked: text };
const CASES = list(FIELDS, Object.keys(FIELDS));

export const casesPrompt = (w: Pick<ReadWork, 'patch' | 'files' | 'promises'>, agreed: string) => `Someone changed an app. Its owner doesn't read code, and wants to see what the change does with real input. A program will run the same input through the old code and the new code, and show both results beside each other. Pick at most ${MOST} examples for it.
${DATA}
Choose functions that are exported from a JavaScript or TypeScript file (never .tsx or .jsx), that hold the changed logic or call it, and that give a result back. The program closes the internet, other programs and all writing, so take functions that work without those. When there is no such function, give an empty list.
Where the change has a limit, take one example just under it, one on it and one just over it. Take at least one that should stay the same. Use the input a real person would have.

- "input": what goes in, for the owner, at most 8 plain words, like "Bruges, with 12 loops". No code or names of functions.
- "file" and "function": the path of the file and the name it is exported by, or "default".
- "args": the arguments as one JSON list, like [{"city": true}, 12]. Only what JSON can hold, and small.
- "look": when the result is large, the path to the part this is about, like "length" or "0.name"; otherwise empty.
- "of": when the result is a number, what it counts, in one or two words, like "routes"; otherwise empty.
- "limit": where the input is beside a limit, or empty.
- "promise": the number of the promise it shows, or 0.
- "same": true when nobody asked for this result to change, so it should give the same as before, also when you see that it doesn't.
- "asked": when this result was meant to change, the words that ask for that, copied letter by letter from what the person said or from the plan, at least three in a row, also when they don't tell the exact result. Leave it empty when you find no such words.
- "expect": what has to come out, as JSON, and "agreed": the words that say so, copied in the same way. Take it only from there, never from the code: the code is what is being checked. It is a number or a text, never true or false. When those words don't tell the exact result, leave both empty. That is fine.

Changed files:
${w.files.map((f) => `- ${f}`).join('\n')}

${fence('agreed', agreed.slice(0, 40_000))}
${w.promises?.length ? `\n${numbered(w.promises)}\n` : ''}
${patchOf(w.patch)}`;

const RUNS = /\.(?:[cm]?js|m?ts)$/, NOT = /\.d\.[cm]?ts$|(?:^|[/.])(?:tests?|specs?|e2e|node_modules)(?:[/.]|$)|\.config\.|(?:^|\/)\.\.?(?:\/|$)|^\//i;
const SCREEN = /\.(?:[jt]sx|vue|svelte|astro)$/, OTHER = /\.(?:py|go|rs|rb|php|java|kt|cs|swift|dart|c|cc|cpp|ex|exs|scala|sh|sql)$/;
const runs = (path: string) => RUNS.test(path) && !NOT.test(path);

/** Whether there is changed code this can run, why not, or null when no logic changed at all. Where everything is new there is no old code to lay it beside. */
export function runnable(changes: Changes[]): 'yes' | 'language' | 'screens' | null {
  const all = changes.flatMap((c) => c.areas.flatMap((a) => a.files)).filter((f) => !NOT.test(f.path));
  if (all.every((f) => f.kind === 'new')) return null;
  const files = all.filter((f) => f.kind !== 'gone').map((f) => f.path);
  return files.some(runs) ? 'yes' : files.some((p) => OTHER.test(p)) ? 'language' : files.some((p) => SCREEN.test(p)) ? 'screens' : null;
}

const flat = (s: string) => s.toLowerCase().replace(/[\s*_`"“”'’]+/g, ' ').trim();
const COUNT = [['zero', 'no', 'none', 'nul', 'geen'], ['one', 'een', 'één'], ['two', 'twee'], ['three', 'drie'], ['four', 'vier'], ['five', 'vijf'], ['six', 'zes'], ['seven', 'zeven'], ['eight', 'acht'], ['nine', 'negen'], ['ten', 'tien'], ['eleven', 'elf'], ['twelve', 'twaalf']];
/** What Cairvio itself puts above the parts of what was asked. Nobody said those words. */
export const PARTS = { card: 'The card: ', you: 'The person: ', plan: 'The plan they approved:\n', swaps: 'Later they changed this in the plan:\n', kept: 'They looked at these and want them this way:\n' };
const PART = new RegExp(`^(?=${Object.values(PARTS).map((p) => p.trim()).join('|')})`, 'm');
/** Only the person's own words and the plan, each apart. The title, a point they replaced and what an agent wrote about the code are left out. */
const ownWords = (agreed: string): string[] => agreed.split(PART).flatMap((part, i) => {
  if (!i && part.startsWith(PARTS.card)) return [part.replace(/^.*/, '')];
  if (part.startsWith(PARTS.kept)) return [part.replace(/^[\s\S]*?(?:\n\n|$)/, '')];
  if (part.startsWith(PARTS.swaps)) return part.slice(PARTS.swaps.length).split(/^- Instead of “.*”: /m);
  return [part.slice([PARTS.you, PARTS.plan].find((p) => part.startsWith(p))?.length ?? 0)];
});
/** Whether somebody really said this: three words in a row or more, or all of a first request that is shorter. It never proves that the words are about this result. */
function stands(quote: string, agreed: string): boolean {
  const said = flat(quote);
  if (said.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length < 3) {
    const first = agreed.split(PART).find((p) => p.startsWith(PARTS.you))?.slice(PARTS.you.length).trim() ?? '';
    return said !== '' && !first.startsWith('/') && flat(first) === said;
  }
  // whole words and whole numbers only
  return ownWords(agreed).some((own) => flat(own).split(said).some((after, i, all) => i > 0 && !/[\p{L}\p{N}]$|\d[.,:]$/u.test(all[i - 1]!) && !/^(?:[\p{L}\p{N}]|[.,:]\d)/u.test(after)));
}
/** An expected result counts only when the plan or the person said it: their words have to stand there, with that very value in them. */
export function fromPlan(value: unknown, quote: string, agreed: string): boolean {
  if (!stands(quote, agreed)) return false;
  const said = flat(quote);
  const all = said.split(/[^\p{L}\p{N}.,-]+/u).map((x) => x.replace(/^[.,-]+(?=\p{L})|[.,]+$/gu, ''));
  if (typeof value === 'number') return all.some((x) => x !== '' && Number(x.replace(',', '.')) === value) || (COUNT[value] ?? []).some((x) => all.includes(x));
  if (typeof value === 'string') return value.trim() !== '' && said.includes(flat(value));
  // no quote holds a yes or a no in a way that can be checked, so that would be the reader's own guess
  return false;
}

const json = (s: string): { value: unknown } | null => { try { return { value: JSON.parse(s) as unknown }; } catch { return null; } };

/** Only examples that can run. What it should give is left out when nobody but the reader says so. */
export function toCases(out: unknown, files: string[], promises: Promised[], agreed: string, topic: string): Example[] {
  const seen = new Set<string>();
  return rows(out).flatMap((r): Example[] => {
    const input = words(r.input, 90), file = words(r.file, 300).replaceAll('\\', '/').replace(/^\.\//, ''), fn = words(r.function, 80), args = words(r.args, 6000);
    const key = `${file} ${fn} ${args}`;
    if (!input || !files.includes(file) || !runs(file) || !/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(fn) || !Array.isArray(json(args)?.value) || seen.has(key)) return [];
    seen.add(key);
    const look = words(r.look, 80), of = words(r.of, 24), quote = words(r.agreed, 300), expect = json(words(r.expect, 500)), asked = words(r.asked, 300);
    const promise = typeof r.promise === 'number' ? promises[r.promise - 1]?.id : undefined;
    return [{
      input, topic, file, fn, args, ...(look ? { look } : {}), ...(of ? { of } : {}),
      ...(r.limit === 'under' || r.limit === 'on' || r.limit === 'over' ? { limit: r.limit } : {}),
      ...(r.same === true ? { same: true as const } : { ...(promise ? { promise } : {}), ...(expect && fromPlan(expect.value, quote, agreed) ? { expect: { value: expect.value, agreed: quote } } : {}), ...(stands(asked, agreed) ? { asked } : {}) }),
    }];
  }).slice(0, MOST);
}

export const caser = (query: OneShot, env?: Record<string, string | undefined>): Caser => async (w, agreed) =>
  toCases(await readOnce(query, w.folder, casesPrompt(w, agreed), CASES, { model: 'sonnet', maxTurns: 30, ...(env ? { env } : {}) }, 4), w.files, w.promises ?? [], agreed, '');

type Came = Extract<Gave, { state: 'gave' }>;
const holds = (v: unknown): v is { $: string; in?: unknown[] } => typeof v === 'object' && v !== null && '$' in v;
const short = (s: string) => (s.length > 60 ? `${s.slice(0, 59)}…` : s);
function read(v: unknown, of?: string): Outcome {
  if (typeof v === 'number') return { say: `${v}${of ? ` ${of}` : ''}`, ...(of && Number.isInteger(v) && v >= 0 && v <= 12 ? { count: v } : {}) };
  if (typeof v === 'boolean') return { say: v ? 'Yes' : 'No' };
  if (typeof v === 'string') return { say: v === '' ? 'An empty text' : short(v) };
  if (v === undefined || v === null || (holds(v) && v.$ === 'nothing')) return { say: 'Nothing' };
  const all = Array.isArray(v) ? v : holds(v) && v.in ? v.in : null;
  if (all) return read(all.length, of ?? (all.length === 1 ? 'item' : 'items'));
  return { say: short(holds(v) ? v.$ : JSON.stringify(v)) };
}
const name = (path: string[]) => path.map((p) => (/^\d+$/.test(p) ? `${Number(p) + 1}.` : p.replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' ').toLowerCase())).join(' ');
/** The first place where two results differ, so the person doesn't have to look for it. */
function apart(a: unknown, b: unknown, path: string[] = []): [unknown, unknown, string[]] {
  const list = (v: unknown) => Array.isArray(v), box = (v: unknown) => typeof v === 'object' && v !== null && !list(v) && !holds(v);
  if ((list(a) && list(b) && (a as unknown[]).length === (b as unknown[]).length) || (box(a) && box(b))) {
    const [x, y] = [a, b] as Record<string, unknown>[];
    const key = [...new Set([...Object.keys(x!), ...Object.keys(y!)])].find((k) => JSON.stringify(x![k]) !== JSON.stringify(y![k]));
    if (key !== undefined) return apart(x![key], y![key], [...path, key]);
  }
  // a map, a set or bytes: the place inside
  if (holds(a) && holds(b) && a.$ === b.$ && a.in?.length !== undefined && a.in.length === b.in?.length && JSON.stringify(a.in) !== JSON.stringify(b.in)) return apart(a.in, b.in, path);
  return [a, b, path];
}
/** Both results in words, and the place they stand. Where the part it is about is the same and something else isn't, that other thing is shown. */
function both(e: Example, a: Came, b: Came): [Outcome, Outcome, string[]] {
  const part = e.look !== undefined && (JSON.stringify(a.part) !== JSON.stringify(b.part) || a.whole === b.whole || e.expect !== undefined);
  const [x, y, path] = part ? apart(a.part, b.part) : apart(a.value, b.value);
  const at = path.length ? `${name(path)}: ` : '';
  const near = typeof x === 'string' && typeof y === 'string' && x !== y && short(x) === short(y) ? Math.max(0, [...x].findIndex((c, i) => c !== [...y][i]) - 15) : 0;
  const say = (v: unknown): Outcome => {
    if (near && typeof v === 'string') return { say: `${at}…${short([...v].slice(near).join(''))}` };
    const o = read(v, path.length ? undefined : e.of); return at ? { say: at + o.say } : o; };
  return [say(x), say(y), part ? [...e.look!.split('.'), ...path] : path];
}

const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : typeof v === 'object' && v !== null ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted((v as Record<string, unknown>)[k])])) : v);
/** The result without the part the example is about. How many there are is about the whole list. */
function without(v: unknown, path: string[]): unknown {
  const [first, ...more] = path;
  if (holds(v) && v.in) return without(v.in, path);
  if (first === undefined || typeof v !== 'object' || v === null || (Array.isArray(v) && (first === 'length' || first === 'size'))) return undefined;
  return Object.fromEntries(Object.entries(v).flatMap(([k, x]: [string, unknown]) => (k !== first ? [[k, x]] : more.length ? [[k, without(x, more)]] : [])));
}
const equal = (a: unknown, b: unknown) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
/** What changed beside the place that is shown, so that it never hides behind it. */
function beside(a: unknown, b: unknown, path: string[]): Pick<Ran, 'why'> {
  const [x, y] = [sorted(without(a, path)), sorted(without(b, path))];
  if (equal(x, y)) return {};
  const [was, now, at] = apart(x, y), [from, to] = [read(was).say, read(now).say];
  return { why: `More in the result changed too${at.length && from !== to ? `, like ${name(at)}: from ${from} to ${to}` : ''}` };
}

/** Everything both runs gave, not only what is shown of it: a yes to one change is none to the next. */
const markOf = (...both: Gave[]) => createHash('sha256').update(JSON.stringify(both)).digest('hex').slice(0, 16);

/** What two runs of one example say. Anything that isn't sure is "unknown". */
export function outcome(e: Example, { before, after }: Pair): Ran {
  const unknown = (why: string): Ran => ({ is: 'unknown', why });
  if (after.state === 'stuck') return unknown(after.why);
  if (before.state === 'stuck') return unknown(`${before.why}, in the old code`);
  if (after.state === 'absent') return unknown('This part isn’t in the code under that name');
  if (after.state === 'threw' && before.state !== 'gave') return unknown(before.state === 'threw' ? 'Both versions stop on this input, so it may not fit' : 'It stops on this input, and there is no old version of it');
  if (before.state === 'absent') {
    if (after.state !== 'gave') return unknown('It is new, and it gave nothing to show');
    const now = read(e.look ? after.part : after.value, e.of);
    if (!e.expect) return after.empty || after.vague ? unknown('It is new, and what it gives can’t be shown here') : { is: 'new', before: { say: 'Not there yet' }, after: now, why: 'The plan doesn’t say what this should give' };
    return { is: equal(e.look ? after.part : after.value, e.expect.value) ? 'agreed' : 'else', before: { say: 'Not there yet' }, after: now };
  }
  const stops: Outcome = { say: 'It stops with an error' };
  // only what should have stayed the same is a change nobody asked for; the rest is for the person to judge
  const kind = (of: Example): Pick<Ran, 'is' | 'asked'> => (of.same ? { is: 'also' } : { is: 'changed', ...(of.asked ? { asked: of.asked } : {}) });
  // nobody asks for a crash, whatever words were found for it
  if (after.state === 'threw') return { is: e.expect ? 'else' : kind(e).is, before: before.state === 'gave' ? read(e.look ? before.part : before.value, e.of) : stops, after: stops, mark: markOf(before, after) };
  const now = e.look ? after.part : after.value;
  if (before.state === 'threw') return { ...(e.expect ? { is: equal(now, e.expect.value) ? 'agreed' : 'else' } : kind(e)), before: stops, after: read(now, e.of), mark: markOf(before, after) };
  const changed = (of: Example): Ran => {
    const [was, is, path] = both(of, before, after);
    // the words are about one part, and another one changed
    const { asked, ...rest } = of, about = asked !== undefined && (of.look === undefined || !equal(before.part, after.part));
    return was.say === is.say ? unknown('It changed, but the difference can’t be shown here') : { ...kind(about ? of : rest), before: was, after: is, ...beside(before.value, after.value, path), mark: markOf(before, after) };
  };
  const [was, is] = both(e, before, after);
  if (e.expect && !equal(now, e.expect.value)) return { is: 'else', before: was, after: is };
  if (e.expect && before.whole !== after.whole) {
    // what was agreed was so already, and something nobody spoke about changed
    if (equal(e.look ? before.part : before.value, now)) { const { look: _look, expect: _expect, asked: _asked, ...whole } = e; return changed(whole); }
    return { is: 'agreed', before: was, after: is, ...beside(before.value, after.value, e.look?.split('.') ?? []) };
  }
  if (e.expect) return { is: 'agreed', before: was, after: is };
  if (before.whole !== after.whole) return changed(e);
  if (after.empty) return unknown('It gives nothing back to compare');
  if (after.vague || before.vague) return unknown('Part of what it gives can’t be compared');
  return { is: 'same', before: was, after: is };
}

/** It changed, and only the person can say whether that is right. */
export const judged = (ran: Ran | undefined) => ran?.is === 'also' || ran?.is === 'changed';

/** The outcomes with what the person decided earlier: a change they kept stays kept as long as it still gives the same. */
export const settled = (list: Example[], pairs: Pair[], was: Example[] = []): Example[] => list.map(({ ran: _ran, choice: _choice, ...e }, i) => {
  const ran = pairs[i] ? outcome(e, pairs[i]) : { is: 'unknown' as const, why: 'It didn’t run' };
  const old = was.find((o) => o.choice === 'keep' && o.file === e.file && o.fn === e.fn && o.args === e.args && o.look === e.look);
  return { ...e, ran, ...(judged(ran) && ran.mark !== undefined && old?.ran?.mark === ran.mark ? { choice: 'keep' as const } : {}) };
});

/** What went wrong, or had to go back, is run again with the same input, so the person sees it was solved. That needs no new reading. */
export const again = (was: Examples | undefined): Example[] | null => (was?.list.some((e) => e.choice === 'undo' || e.choice === 'fix') ? was.list : null);

/** Still for the person: it does something else, or it changed and they didn't say yet that this is right. */
export const open = (e: Example) => e.ran?.is === 'else' || (judged(e.ran) && e.choice !== 'keep');

/** A promise with a run that gave what was agreed is proven by it, and one that gave something else needs the person's eye. */
export function withRuns(view: PromiseView | null, list: Example[]): PromiseView | null {
  if (!view || !list.some((e) => e.promise)) return view;
  const rows = view.rows.map((r) => {
    const own = list.filter((e) => e.promise === r.id && !r.extra), bad = own.find((e) => e.ran?.is === 'else'), good = own.find((e) => e.ran?.is === 'agreed');
    if (r.stage !== 'built' && r.stage !== 'proven') return r;
    if (bad) return { ...r, stage: 'look' as const, proof: [], says: `With “${bad.input}” it gives: ${bad.ran!.after!.say}` };
    if (!good) return r;
    const { says: _says, ...rest } = r;
    return { ...rest, stage: 'proven' as const, proof: [...r.proof, { by: 'ran' as const, input: good.input, after: good.ran!.after!.say }] };
  });
  return { ...view, rows, open: rows.some((r) => r.gap || r.stage === 'look' || (r.stage === 'built' && !wasRead(r))) };
}

/** The light for it. What couldn't be checked is said out loud, and never makes it green. */
export function ranLine(list: Example[]): VerdictLine | null {
  if (!list.length) return null;
  const n = (is: Ran['is']) => list.filter((e) => e.ran?.is === is).length, left = list.filter(open), no = n('unknown');
  const more = no ? { more: `${no} of ${list.length} couldn’t be checked` } : {};
  if (n('else')) return { id: 'ran', tone: 'look', say: 'An example gives something else than you agreed', ...more };
  if (left.some((e) => e.ran!.is === 'also')) return { id: 'ran', tone: 'look', say: 'Something changed that you never asked for', ...more };
  // also with words that ask for it: they never say that this is what was meant, so it waits for the person
  if (left.length) return { id: 'ran', tone: 'look', say: 'Something changed. See if that is what you want', ...more };
  if (no) return { id: 'ran', tone: 'note', say: no === list.length ? 'No example could be checked' : 'Not every example could be checked', ...(no === list.length ? {} : more) };
  if (list.some((e) => e.ran?.is === 'agreed' && e.ran.why)) return { id: 'ran', tone: 'note', say: 'More changed than you agreed' };
  const fresh = n('new');
  if (fresh === list.length) return { id: 'ran', tone: 'note', say: 'The examples are all new, so there is nothing to compare them with' };
  if (fresh) return { id: 'ran', tone: 'good', say: n('agreed') ? 'What you agreed on comes out' : list.some((e) => e.choice === 'keep') ? 'What changed is what you kept' : 'What was there still gives the same', more: `${fresh} of ${list.length} ${fresh === 1 ? 'is' : 'are'} new, with nothing to compare` };
  return { id: 'ran', tone: 'good', say: 'Every example gives what it should', more: `${list.length} ${list.length === 1 ? 'example' : 'examples'} run on the old and the new code` };
}
export function withRan(v: Verdict, now: Examples | 'busy' | undefined): Verdict {
  const line: VerdictLine | null = now === 'busy' ? { id: 'ran', tone: 'busy', say: 'Running the old and the new code beside each other' } : now ? ranLine(now.list) : null;
  if (!line) return v;
  const lines = [...v.lines, line], look = lines.filter((l) => l.tone === 'look').length;
  return { ...v, state: look ? 'look' : lines.some((l) => l.tone === 'busy') ? 'busy' : 'good', look, lines };
}
