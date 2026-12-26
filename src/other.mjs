// A project made in anything Cairvio has no checks of its own for: another engine, or another language. What it is made with stands in
// its cairvio.json (`madeWith`), so it is the same on every computer. The checks that read any text hold for it, and the others say
// "not checked". The ones known by name stand in starter/others.json: that is data, and a project in none of them can say it itself.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { HEAD, onlyCommands } from './engines.mjs';

const LIST = join(import.meta.dirname, '..', 'starter', 'others.json');
const CHECK_FILE = 'tests/files.test.mjs';
/** Whether the only tests of a project are the ones Cairvio made, which look at its files and not at what it does. */
export const onlyFiles = test => test === `node --test "${CHECK_FILE}"`;
/** The languages whose functions can be told apart in their text (funclen.mjs). */
const FUNCTIONS = ['.gml', '.lua', '.luau', '.cs', '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.py', '.go', '.rs', '.gd'];
const WEB = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.html', '.css', '.py', '.go', '.rs'];

const isWords = (list, test) => Array.isArray(list) && list.length > 0 && list.length <= 20 && list.every(x => typeof x === 'string' && test.test(x));
/** Why this can't be what a project is made with, or null. It ends up in patterns and in sentences, so only plain names pass. */
export function wrongMadeWith(m) {
  if (m === null || typeof m !== 'object' || Array.isArray(m)) return 'expected { "title", "code" }';
  const odd = Object.keys(m).find(k => !['title', 'kind', 'code', 'in'].includes(k));
  if (odd) return `"${odd}" does not belong there`;
  if (typeof m.title !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} .+#'’_-]{0,39}$/u.test(m.title)) return '"title" should be its name';
  if (m.kind !== undefined && !['game', 'app'].includes(m.kind)) return '"kind" should be game or app';
  if (!isWords(m.code, /^\.[\w-]{1,20}$/)) return '"code" should be the endings of its code files, such as ".lua"';
  if (m.in !== undefined && !(isWords(m.in, /^(?:\*\.[\w-]+|[\w-][\w. -]*(?:\/[\w-][\w. -]*)*)$/))) return '"in" should be the files it is known by, such as "main.lua" or "*.yyp"';
  return null;
}

/** Whether a folder holds the files something is known by. `*.yyp` is any file with that ending. */
export const holds = (root, files) => files.every(f => {
  if (!f.startsWith('*')) return existsSync(join(root, f));
  try { return readdirSync(root).some(n => n.toLowerCase().endsWith(f.slice(1).toLowerCase())); } catch { return false; }
});

export const others = () => JSON.parse(readFileSync(LIST, 'utf8'));

/** How many files of each kind this project has, without what git passes over. */
function endingsIn(root) {
  const count = {};
  let files = [];
  try { files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0'); } catch { /* then nothing is known */ }
  for (const f of files) { const end = extname(f).toLowerCase(); if (end) count[end] = (count[end] ?? 0) + 1; }
  return count;
}

/** What this project is made with, when that is something Cairvio has no checks of its own for: `{ title, kind, code, in?, skip? }`, or null. */
export function otherIn(root, known = others()) {
  if (!onlyCommands(root)) return null;
  const engine = known.find(o => o.in && holds(root, o.in));
  if (engine) return engine;
  const count = endingsIn(root), sum = ends => ends.reduce((n, e) => n + (count[e] ?? 0), 0);
  const best = known.filter(o => !o.in && (!o.needs || sum(o.needs))).map(o => ({ o, n: sum(o.code) })).sort((a, b) => b.n - a.n)[0];
  return best?.n > sum(WEB) ? best.o : null;
}

/** The settings of its checks, in the shape of one language in starter/lang.json. */
export function otherConfig({ code }) {
  const globs = code.map(e => `**/*${e}`), read = code.filter(e => FUNCTIONS.includes(e)).map(e => `**/*${e}`);
  return {
    code: [...new Set([...code, '.mjs'])], tests: 'tests/**/*.test.mjs', testPicking: false,
    size: { maxLines: 400, include: globs }, functions: { maxLines: 60, include: read, maxDepth: 4 },
    copies: { minLines: 6, include: read, tests: ['tests/**/*.test.mjs'] },
    map: { out: 'docs/MAP.md', folders: [] }, untested: { include: [], ignore: [] }, boundaries: [], checks: [], ratchets: [], naming: { files: [], exports: [] },
  };
}

const checkOf = ({ title, code, in: known = [] }) => `// What can be checked without ${title}: its files are there and whole. Whether it works, only its own tests can say.
${HEAD.replace('GAME', "'.'").replace('SKIP', '/^$/')}
const files = under(game);

test('the files of the project are there', () => {
  for (const name of ${JSON.stringify(known)}) assert.ok(name.startsWith('*') ? files.some((f) => !f.includes('/') && f.toLowerCase().endsWith(name.slice(1))) : existsSync(join(game, name)), \`\${name} is not there\`);
  assert.ok(files.some((f) => ${JSON.stringify(code)}.some((e) => f.endsWith(e))), 'there is no code in it');
});

test('no file still holds both sides of a merge', () => {
  for (const file of files) {
    if (!${JSON.stringify([...code, '.json', ...known.filter(k => k.startsWith('*')).map(k => k.slice(1))])}.some((e) => file.endsWith(e)) || statSync(join(game, file)).size > 20_000_000) continue;
    assert.ok(!/^(?:<{7}|>{7}) /m.test(readFileSync(join(game, file), 'utf8')), \`\${file} has merge marks in it\`);
  }
});
`;

/** What goes in cairvio.json for this project, and the file with its checks when it has no tests that Cairvio can run. */
export function otherSetup(root, { title, kind = 'app', code, in: known, skip }, ownTest) {
  const madeWith = { title, kind, code, ...(known ? { in: known } : {}) };
  return {
    title, madeWith, commands: { test: ownTest ?? `node --test "${CHECK_FILE}"` },
    ...(skip ? { skipFiles: skip } : {}),
    files: ownTest || existsSync(join(root, CHECK_FILE)) ? [] : [{ kind: 'write', path: CHECK_FILE, owner: 'project', content: checkOf(madeWith) }],
  };
}
