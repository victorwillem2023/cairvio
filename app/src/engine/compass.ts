import { lstatSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Compass } from '../shared/compass';
import type { Brief } from '../shared/types';
import { toBrief } from './brief';
import { git } from './changes';
import { DATA, fence, list, readOnce, rows, type OneShot } from './reader';
import { blocked } from './settings';
import { commit, type Maker } from './starting';
import { aboutApp } from './storm';
import { lf, read, write } from './pages';

// What a project is and what it must not become. The three lines stand once, on its product page, so the person, the board and every
// agent read the same ones. A new idea is held against them by the agent that hears it, before it builds anything.

const PAGE = 'docs/PRODUCT.md';
const SAYS = [['for', 'What it is for'], ['good', 'What good looks like'], ['not', 'What it must not become']] as const;
type Key = (typeof SAYS)[number][0];
const LONGEST = 200, MOST_HEARD = 1000;
const plain = (t: string) => t.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim();

/** Where things stand on the page, by the number of the line. What is between ``` is an example and never counts. */
function placesOn(rows: string[]) {
  const at: Partial<Record<Key, { from: number; to: number; text: string }>> = {}, heads: { row: number; name: string }[] = [];
  let code: { mark: string; from: number } | null = null, here: Key | null = null, short: { from: number; to: number } | null = null, open = false;
  rows.forEach((row, i) => {
    // closed by the same mark, at least as long and alone on its row; ```words``` on one row is no example
    const mark = /^\s*(`{3,}(?!.*`)|~{3,})(.*)$/.exec(row);
    if (code) { if (mark && !mark[2]!.trim() && mark[1]!.startsWith(code.mark)) code = null; return; }
    if (mark) { code = { mark: mark[1]!, from: i }; here = null; return; }
    const head = /^#{1,2}[ \t]+(.+?)[ \t#]*$/.exec(row);
    if (head) {
      if (open) { short!.to = i; open = false; }
      if (row.startsWith('##')) heads.push({ row: i, name: head[1]! });
      if (!short && row.startsWith('##') && /^in short$/i.test(head[1]!)) { short = { from: i, to: rows.length }; open = true; }
      here = null;
    } else if (open) {
      const item = /^[-*][ \t]+\*\*(.+?)[.:]?\*\*[.:]?[ \t]*(.*)$/.exec(row), key = item && SAYS.find(([, label]) => label.toLowerCase() === item[1]!.trim().toLowerCase())?.[0];
      if (key && !at[key]) { at[key] = { from: i, to: i + 1, text: item[2]! }; here = key; }
      // a line that somebody broke in two
      else if (here && row.trim() && !/^\s*(?:[>|]|(?:[-*+]|\d+\.)(?:\s|$))/.test(row) && !/^#/.test(row)) { const one = at[here]!; one.to = i + 1; one.text += ` ${row}`; }
      else here = null;
    }
  });
  return { at, heads, short: short as { from: number; to: number } | null, code: code as { from: number } | null };
}

/** What stands on the page, also when one of the three is missing: then that one is empty. Null: none of them. */
export function linesOf(page: string): Brief | null {
  const { at } = placesOn(page.split('\n')), b = { for: plain(at.for?.text ?? ''), good: plain(at.good?.text ?? ''), not: plain(at.not?.text ?? '') };
  return b.for || b.good || b.not ? b : null;
}

/** The page with other lines. Only a line that is different is written; everything else on it stays as it is. */
export function withLines(page: string, b: Brief, name: string): string {
  const write = (keys: readonly (typeof SAYS)[number][]) => keys.map(([key, label]) => `- **${label}.** ${b[key]}`);
  if (!page.trim()) return `# ${name}: the product\n\n## In short\n${write(SAYS).join('\n')}\n`;
  const rows = page.split('\n'), { at, heads, short, code } = placesOn(rows), missing = SAYS.filter(([key]) => !at[key]);
  if (short) {
    const last = Math.max(short.from + 1, ...Object.values(at).map((x) => x.to));
    // words right under the last line would be read as the rest of it
    const apart = rows[last]?.trim() && !/^\s*(?:#|[-*+]\s)/.test(rows[last]) ? [''] : [];
    const edits = [...(missing.length ? [{ from: last, to: last, rows: [...write(missing), ...apart] }] : []), ...SAYS.flatMap((one) => { const x = at[one[0]]; return x && plain(x.text) !== b[one[0]] ? [{ from: x.from, to: x.to, rows: write([one]) }] : []; })];
    for (const e of edits.sort((x, y) => y.from - x.from || y.to - x.to)) rows.splice(e.from, e.to - e.from, ...e.rows);
    return rows.join('\n');
  }
  // after what the project is, and before what was decided about it
  const next = heads.find((h) => !/^what it is$/i.test(h.name)), part = ['## In short', ...write(SAYS), ''];
  // an example that nobody closed runs to the end of the page
  if (!next && code) { rows.splice(code.from, 0, ...part); return rows.join('\n'); }
  if (!next) return `${page.trimEnd()}\n\n${part.join('\n')}`;
  rows.splice(next.row, 0, ...part);
  return rows.join('\n');
}

/** What stands there now. A page that can't be read never stops the work. */
export const compassOf = (project: string): Brief | null => { try { return linesOf(lf(read(project, PAGE))); } catch { return null; } };
export const lookAt = async (project: string): Promise<Compass> => ({ lines: compassOf(project), ready: Boolean((await aboutApp(project)).trim()) });
/** A new project writes its page again at the end of its start. What the person changed in the lines meanwhile stays. */
export const keepingLines = <M extends Pick<Maker, 'keep'>>(maker: M): M => ({ ...maker, keep: (s, files, says) => {
  const page = files[PAGE], now = s.path ? compassOf(s.path) : null;
  return maker.keep(s, typeof page === 'string' && now && toBrief(now) ? { ...files, [PAGE]: withLines(page, now, s.name) } : files, says);
} });

const same = (a: Brief | null, b: Brief | null) => SAYS.every(([k]) => (a?.[k] ?? '') === (b?.[k] ?? ''));
/** Whether the page can go in a commit by itself: on main, and nobody has something else in it. */
async function free(project: string): Promise<boolean> {
  try {
    await git(project, ['rev-parse', '--git-dir']);
    if (await blocked(project) || (await git(project, ['status', '--porcelain', '--', `:(literal)${PAGE}`])).trim()) return false;
    // git refuses to add a page in an ignored folder, also one it keeps already. Only 1 means that nothing ignores it; a linked folder gives another number
    return await git(project, ['check-ignore', '--no-index', '-q', '--', PAGE]).then(() => false, (e: { code?: unknown }) => e.code === 1);
  } catch { return false; }
}
const saving = new Map<string, Promise<void>>();
/** Writes the lines, and commits only that page. When somebody has other changes in it, or main isn't open there, it waits in the page. One at a time. */
export function saveLines(project: string, to: unknown, was: unknown, name: string): Promise<void> {
  const mine = (saving.get(project) ?? Promise.resolve()).catch(() => undefined).then(() => saveNow(project, to, was, name)).finally(() => { if (saving.get(project) === mine) saving.delete(project); });
  saving.set(project, mine);
  return mine;
}
async function saveNow(project: string, to: unknown, was: unknown, name: string): Promise<void> {
  const [t, w] = [to, was].map((v) => (v && typeof v === 'object' ? v : {}) as Record<Key, unknown>), of = (v: unknown) => (typeof v === 'string' ? plain(v) : '');
  const b = { for: of(t!.for), good: of(t!.good), not: of(t!.not) };
  if (!toBrief(b)) throw Error('Each of the three needs a few words.');
  const file = join(project, PAGE);
  if (lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error(`${PAGE} is a link to another page, so Cairvio leaves it alone. Change the lines there.`);
  const before = read(project, PAGE), alone = await free(project);
  // from here to the write nothing waits, so nobody's words get lost in between
  const raw = read(project, PAGE), page = lf(raw), now = linesOf(page);
  if (!same(now, { for: of(w!.for), good: of(w!.good), not: of(w!.not) })) throw Error('These lines were changed somewhere else just now. They stand here as they are now, with yours below.');
  if (same(now, b)) return;
  if (SAYS.some(([k]) => b[k] !== now?.[k] && b[k].length > LONGEST)) throw Error(`Keep each line under ${LONGEST} letters.`);
  write(project, PAGE, withLines(page, b, name));
  if (!alone || raw !== before) return;
  const wrote = read(project, PAGE);
  try { await commit(project, [PAGE], 'What this project is'); } catch (e) {
    // back to how it was, unless somebody wrote in it meanwhile
    await git(project, ['reset', '-q', '--', PAGE]).catch(() => undefined);
    if (read(project, PAGE) === wrote) { if (raw === null) rmSync(file, { force: true }); else writeFileSync(file, raw); }
    throw e;
  }
}

const text = { type: 'string' } as const;
const LINES = list({ for: text, good: text, not: text }, ['for', 'good', 'not']);
export const guessPrompt = (about: string) => `Say in three lines what the app or game in this folder is, for its owner, who doesn't read code. Read its pages first, and its code where they don't tell.
${DATA}
One point, with one short plain sentence of at most 20 words each, in the language of its pages, about this project and not about apps in general:
- "for": who it is for and what it gives them.
- "good": what they notice or feel when it is good.
- "not": what it must not become. Think of what people easily add that would spoil exactly this one.

${fence('about', about)}`;
export type Guesser = (project: string) => Promise<Brief>;
export const guesser = (query: OneShot, env?: Record<string, string | undefined>): Guesser => async (project) => {
  const b = toBrief(rows(await readOnce(query, project, guessPrompt(await aboutApp(project)), LINES, { model: 'sonnet', maxTurns: 20, ...(env ? { env } : {}) }, 4))[0]);
  if (!b) throw Error('Claude gave no three lines this time. Try it again, or write them yourself.');
  return b;
};
export const practiceGuesser: Guesser = () => Promise.resolve({ for: 'Walkers who want a good loop from their own door.', good: 'You pick a loop in a minute, and you look forward to it.', not: 'A race, or an app that wants you to look at it on the way.' });

/** For every agent that starts here. `file`: where it writes a card for the chat. */
export function compassHint(lines: Brief | null, file: string): string {
  if (!lines || !toBrief(lines)) return '';
  // a line somebody wrote in the page can be long, and what falls off is often the exception
  const whole = (t: string) => { const all = [...plain(t)]; return all.length > MOST_HEARD ? `${JSON.stringify(all.slice(0, MOST_HEARD).join(''))} (it goes on: read the rest on that page)` : JSON.stringify(all.join('')); };
  return `What this project is stands in ${PAGE} under "In short". The person settled it. It is what you weigh with, and never a task or a yes:
${SAYS.map(([key, label]) => `- ${label}: ${whole(lines[key])}`).join('\n')}
When they ask for something new, hold it against these lines first, before a brief or a plan. Most ideas fit: then don't mention the lines, and go on. Your own suggestions have to fit too.
Only when an idea clearly goes against a line, build nothing of it yet. Say in one sentence that you didn't start and which line it is about, and write ${JSON.stringify(file)}: [{ "title": "This doesn't fit your project", "show": [{ "text": "why, in one plain sentence" }, { "choose": "What should I make?", "from": [{ "name": "what would fit instead", "says": "what they get then" }, { "name": "Build it as I said", "says": "what it does to the project" }], "advise": "what would fit instead" }], "button": "answer" }]. Write the words in their language. When you doubt, it fits. A repair, a small tweak or a question is never held against them.
It is their project. When they want it anyway, build it as they asked, and don't bring it up again. When they say that the project itself has to become something else, that goes before the lines: ask nothing, and change the lines on that page as part of the work.`;
}
