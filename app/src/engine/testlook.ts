import { readFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';
import type { Point, Promised } from '../shared/types';
import { DATA, fence, list, reader, readOnce, rows, words, type OneShot, type Reader } from './reader';

/**
 * Whether the test beside a promise is about that promise. Who compares the code with the request tends to take the nearest test, and a
 * test about something near makes a promise look proven. So someone who sees only the test looks again, and has to point at two lines
 * of it. A test nobody can vouch for is left out, and the promise says that there is no proof yet.
 */
type Read = (folder: string, prompt: string, schema: Record<string, unknown>) => Promise<unknown>;
interface Beside { say: string; name: string; file: string; body: string }

const text = { type: 'string' } as const;
const LOOK = list({ pair: { type: 'integer' }, happens: text, result: text }, ['pair', 'happens', 'result']);
const LONGEST = 12_000;
/** Where the next test starts, in the languages Cairvio starts projects in. */
const NEXT = /^[ \t]*(?:(?:it|test)\b[\w.]*\s*[(`]|(?:async\s+)?def\s+test|func\s+(?:test|Test)|#\[(?:\w+::)?test\]|\[(?:Test|Fact|UnityTest)\b|@Test\b)/m;

/** One test out of its file: from its name up to the next test. Null when it isn't there. */
export function bodyOf(file: string, name: string): string | null {
  const at = file.indexOf(name);
  if (at < 0) return null;
  const from = file.lastIndexOf('\n', at) + 1, line = file.indexOf('\n', at);
  if (line < 0) return file.slice(from);
  const next = file.slice(line + 1).search(NEXT);
  return file.slice(from, next < 0 ? undefined : line + 1 + next).slice(0, LONGEST);
}

export const testsPrompt = (pairs: Beside[]) => `Below are pairs of a promise about an app and an automatic test. Somebody says that each test checks its promise. That is often wrong: the test is about something near it, such as another button of the same question. Look again, pair by pair.
${DATA}
The folder you are in holds the code. Open a file only when a test calls something whose name doesn't say what it does.
Give a pair only when both are true:
- In this test, the very thing the promise speaks of happens. For "Cancel keeps your list" somebody presses Cancel in it. Pressing twice, or opening the question, is something else.
- After that, the test checks the result that the promise names, and it would fail when that result is wrong.
"happens" and "result" are the two lines of the test that do this, copied letter by letter, one line each. They may be the same line.
Leave out every pair you aren't sure of: then the person reads that there is no proof yet, and that does no harm.

${pairs.map((p, i) => `Pair ${i + 1}\n${fence('promise', p.say)}\n${fence('test', p.body)}`).join('\n\n')}`;

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
/** The pairs, by number, that were vouched for with lines that really stand in the test. Its name alone is no such line. */
export function vouched(out: unknown, pairs: Beside[]): Set<number> {
  return new Set(rows(out).flatMap((r) => {
    const at = typeof r.pair === 'number' ? r.pair - 1 : -1, pair = pairs[at];
    if (!pair) return [];
    const body = flat(pair.body), names = flat(pair.name);
    return [r.happens, r.result].every((v) => { const said = flat(words(v, 1000)); return said.length > 3 && body.includes(said) && !names.includes(said); }) ? [at] : [];
  }));
}

export async function checkedTests(folder: string, points: Point[], promises: Promised[], read: Read): Promise<Point[]> {
  const pairs: (Beside & { point: Point })[] = [];
  for (const point of points) {
    const say = promises.find((p) => p.id === point.promise)?.say;
    if (!point.test || !say) continue;
    const file = normalize(point.test.at.replace(/:\d.*$/, '').trim());
    const body = bodyOf(await readFile(join(folder, file), 'utf8').catch(() => ''), point.test.name);
    if (body) pairs.push({ point, say, name: point.test.name, file, body });
  }
  // when nobody could look, no test counts as proof
  const sure = pairs.length ? vouched(await read(folder, testsPrompt(pairs), LOOK).catch(() => null), pairs) : new Set<number>();
  const good = new Set(pairs.flatMap((p, i) => (sure.has(i) ? [p.point] : [])));
  return points.map((p) => { if (!p.test || good.has(p)) return p; const { test: _test, ...rest } = p; return rest; });
}

/** The reader the window uses: one that lays the code beside the request, and believes in a test only after that second look. */
export function sureReader(query: OneShot, env?: Record<string, string | undefined>): Reader {
  const eyes = reader(query, env);
  const read: Read = (folder, prompt, schema) => readOnce(query, folder, prompt, schema, { model: 'sonnet', maxTurns: 25, ...(env ? { env } : {}) }, 4);
  return { ...eyes, work: async (w, known) => checkedTests(w.folder, await eyes.work(w, known), w.promises ?? [], read) };
}
