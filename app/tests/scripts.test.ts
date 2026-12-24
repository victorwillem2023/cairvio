import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { readChanges } from '../src/engine/changes';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { practiceKeeper } from '../src/engine/practice-scripts';
import { KEEP, keptIn, madeHere, sortOut, toHandy, type Found, type Keeper } from '../src/engine/reuse';
import { launch } from '../src/engine/running';
import { about, commandOf, holdsHome, holdsKey, risksIn, scriptsHint, scriptsOf, usedIn, wordsOf } from '../src/engine/scripts';
import { Session } from '../src/engine/session';
import { withKept, withoutPointed } from '../src/engine/pointed';
import { stepFor } from '../src/engine/steps';
import { handleScripts, scriptTools, ScriptShelf } from '../src/main/scripts';

vi.setConfig({ testTimeout: 60_000 });
const lay = (files: Record<string, string>) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'cairvio scripts ')), 'a project');
  for (const [path, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); }
  return dir;
};
const pack = (scripts: Record<string, string>) => JSON.stringify({ name: 'x', scripts });
const bash = (command: string, state: 'ok' | 'failed' = 'ok') => ({ ...stepFor('', 'Bash', { command }), state });
const wrote = (path: string, content: string) => ({ ...stepFor('', 'Write', { file_path: path, content }), state: 'ok' as const });

describe('the scripts a project has', () => {
  const project = lay({
    'package.json': pack({ dev: 'vite', test: 'vitest', 'test:slow': 'vitest slow', gate: 'node workflow/tools/gate.mjs', board: 'cairvio board', 'fill-map': 'node scripts/fill-map.mjs', prefill: 'x', 'pre:x': 'x', wipe: 'npm run fill-map && node scripts/wipe.mjs', odd: 'some-program go' }),
    'scripts/fill-map.mjs': '#!/usr/bin/env node\n// fill-map.mjs: Fills the map with places. It takes a minute.\n//   npm run fill-map -- <place>\nimport { a } from "./lib/a.mjs";\nconsole.log(process.argv[2], a);\n',
    'scripts/lib/a.mjs': 'export const a = 1;\n',
    'scripts/wipe.mjs': '/** Empties the store. */\nimport { gone } from "./part.mjs";\ngone();\n',
    'scripts/part.mjs': 'import { rmSync } from "node:fs";\nexport const gone = () => rmSync("store");\n',
    'scripts/fill-map.test.mjs': 'x', 'scripts/count it.py': '"""Counts the routes."""\nimport sys\nprint(sys.argv)\n', 'tools/up.sh': '#!/bin/bash\n# Puts the site online\ngit push\n',
  });
  const by = (id: string) => scriptsOf(project).find((s) => s.id === id);
  it('shows them without setting anything up, and leaves out what isn’t for the person', () => {
    expect(scriptsOf(project).map((s) => s.id)).toEqual(['npm fill-map', 'npm prefill', 'npm pre:x', 'npm wipe', 'npm odd', 'file scripts/count it.py', 'file tools/up.sh']);
    expect(by('npm fill-map')).toEqual({ id: 'npm fill-map', name: 'Fill map', says: 'Fills the map with places.', usage: 'npm run fill-map -- <place>', takes: true, risks: [] });
    expect(by('file scripts/count it.py')).toMatchObject({ name: 'Count it', says: 'Counts the routes.', takes: true });
  });
  it('sees what can’t be undone, also in a file it brings in, and says when it can’t see', () => {
    expect([by('npm wipe')!.risks, by('file tools/up.sh')!.risks, by('npm odd')!.risks]).toEqual([['deletes'], ['publishes'], ['unseen']]);
    expect(risksIn("execFileSync('git', ['push'])")).toEqual(['publishes']);
    expect(risksIn("await fetch(url, { method: 'POST' })")).toEqual(['sends']);
    expect(risksIn('delete list.old; const form = 1;')).toEqual([]);
  });
  it('follows what stands one step further, and says so when it loses the trail', () => {
    const risks = (scripts: Record<string, string>, files: Record<string, string> = {}, id = 'npm go') => scriptsOf(lay({ 'package.json': pack(scripts), 'scripts/seed.mjs': 'console.log(1);\n', ...files })).find((s) => s.id === id)?.risks;
    const clean = 'rm -rf data';
    expect(risks({ go: 'node scripts/seed.mjs' })).toEqual([]);
    // npm itself runs these right before and after
    for (const name of ['prego', 'postgo']) expect(risks({ go: 'node scripts/seed.mjs', [name]: clean })).toContain('deletes');
    for (const go of ['npm run --silent clean && node scripts/seed.mjs', 'run-s clean seed', 'npm-run-all --serial cl*', 'yarn clean', 'concurrently "npm:clean" "npm:seed"', 'npm run seed & npm run-script clean']) expect(risks({ go, clean, seed: 'node scripts/seed.mjs' }), go).toContain('deletes');
    expect(risks({ go: 'npm run seed', seed: 'node scripts/seed.mjs', preseed: clean })).toContain('deletes');
    expect(risks({ go: 'bash scripts/all.sh' }, { 'scripts/all.sh': './scripts/wipe.sh\n', 'scripts/wipe.sh': `${clean}\n` })).toEqual(['deletes']);
    expect(risks({}, { 'tools/a.py': 'from helper import tidy\ntidy()\n', 'tools/helper.py': 'import shutil\ndef tidy(): shutil.rmtree("data")\n' }, 'file tools/a.py')).toEqual(['deletes']);
    expect(risks({ go: 'node scripts/a.mjs', clean }, { 'scripts/a.mjs': 'execFileSync("npm", ["run", "clean"]);\n' })).toEqual(['deletes']);
    expect(risksIn('execFileSync("rm", ["-rf", "data"])')).toEqual(['deletes']);
    expect(risksIn('curl --request POST https://a.example')).toEqual(['sends']);
    // a part nobody can read is said, also beside one that can be read
    expect(risks({ go: 'some-program && node scripts/seed.mjs' })).toEqual(['unseen']);
    expect(risks({ go: 'node scripts/big.mjs' }, { 'scripts/big.mjs': ' '.repeat(300_001) })).toEqual(['unseen']);
    // round and round ends by itself, and words about a command are no command
    expect(risks({ go: 'npm run back', back: 'npm run go' })).toEqual([]);
    expect(risks({ go: 'node scripts/a.mjs', clean }, { 'scripts/a.mjs': '// first: npm run clean\nconsole.log(1);\n' })).toEqual([]);
  });
  it('reads a very long line once', () => {
    const line = `${'from a import b;require("./x");curl '.repeat(8000)}`;
    const files = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`tools/s${i}.mjs`, 'console.log(1);\n']));
    const at = Date.now();
    scriptsOf(lay({ 'package.json': pack({}), 'tools/bundle.js': line, ...files }));
    expect(Date.now() - at).toBeLessThan(3000);
  });
  it('tells the agent only names', () => {
    const hint = scriptsHint(project);
    expect(hint).toContain('fill-map, prefill');
    expect(hint).toContain('wipe (*)');
    expect(hint).not.toContain('Fills the map');
    expect(scriptsHint(lay({ 'package.json': pack({ dev: 'vite' }) }))).toBe('');
  });
  it('knows which ones a session used', () => { expect(usedIn(project, ['npm run fill-map -- Bruges', 'bash tools\\up.sh', 'npm run fill-mapping'])).toEqual(['npm fill-map', 'file tools/up.sh']); });
  it('stands a broken or missing package.json', () => { expect(scriptsOf(lay({ 'package.json': '{ nope' }))).toEqual([]); expect(scriptsOf('/nowhere/at all')).toEqual([]); });
  it('reads the first words', () => {
    expect(about('#!/bin/sh\nset -e\n# later\n')).toEqual({});
    expect(about('/**\r\n * Makes pictures.\r\n * Usage: node scripts/a.mjs <name>      what it makes\r\n */\r\n')).toEqual({ says: 'Makes pictures.', usage: 'node scripts/a.mjs <name>' });
  });
});

describe('running one', () => {
  /** The page's own calls. */
  function page(project: string, shelf = new ScriptShelf(mkdtempSync(join(tmpdir(), 'cairvio-shelf-')))) {
    const calls = new Map<string, (...a: never[]) => unknown>(), told: string[] = [];
    handleScripts((name, run) => { calls.set(name, run as never); }, { shelf, known: (p) => p, mayChange: (p) => p, env: () => process.env, tell: ({ run }) => { told.push(run.state); }, sessionOf: () => { throw Error('none'); } });
    return { told, run: async (id: string, sure: unknown) => (calls.get('script-run') as (...a: unknown[]) => Promise<void>)(project, id, '', sure) };
  }
  it('takes a yes only for what stood on the page', async () => {
    const project = lay({ 'package.json': pack({ go: 'node scripts/a.mjs' }), 'scripts/a.mjs': "if (0) fetch('x', { method: 'POST' });\n" });
    const { run, told } = page(project);
    await expect(run('npm go', [])).rejects.toThrow('Say first');
    await expect(run('npm go', true)).rejects.toThrow('Say first');
    writeFileSync(join(project, 'scripts/a.mjs'), "import { rmSync } from 'node:fs';\nif (0) rmSync('x');\n");
    await expect(run('npm go', ['sends'])).rejects.toThrow('It changed meanwhile');
    expect(told).toEqual([]);
    await run('npm go', ['deletes']);
    await vi.waitFor(() => expect(told.at(-1)).toBe('ok'), { timeout: 20_000 });
  });
  it('still runs when it can’t write down that it was used', async () => {
    const project = lay({ 'package.json': pack({}), 'scripts/a.mjs': 'console.log(1);\n' });
    const shelf = new ScriptShelf('/nowhere');
    shelf.used = () => { throw Error('EPERM'); };
    const { run, told } = page(project, shelf);
    await run('file scripts/a.mjs', []);
    await vi.waitFor(() => expect(told.at(-1)).toBe('ok'), { timeout: 20_000 });
    await run('file scripts/a.mjs', []);
  });
  it('gives what was typed as it is, and refuses what the Windows command line would act on', () => {
    expect(wordsOf(`Bruges "two words" 'x y' --a=1`)).toEqual(['Bruges', 'two words', 'x y', '--a=1']);
    expect(wordsOf(`--city="Den Haag" --to='a b' it's Bob's ""`)).toEqual(['--city=Den Haag', '--to=a b', "it's", "Bob's", '']);
    expect(commandOf('npm a:b', ['x; rm'], 'linux')).toEqual({ file: 'npm', args: ['run', '--silent', 'a:b', '--', 'x; rm'] });
    expect(commandOf('npm a', ['two words', 'c\\'], 'win32')).toEqual({ file: 'cmd.exe', args: ['/d', '/s', '/c', '"npm "run" "--silent" "a" "--" "two words" "c\\\\""'], verbatim: true });
    expect(commandOf('file scripts/a b.mjs', ['x'], 'win32')).toEqual({ file: 'node', args: ['scripts\\a b.mjs', 'x'] });
    for (const bad of ['a&b', '%PATH%', 'a"b', 'a|b']) expect(() => commandOf('npm a', [bad], 'win32')).toThrow('Leave these signs out');
  });
  const run = async (project: string, id: string, words: string[], after?: (r: ReturnType<typeof launch>) => void) => { let out = ''; const r = launch(commandOf(id, words), project, process.env, (t) => { out += t; if (after) { after(r); after = undefined; } }); return { ...await r.done, out }; };
  it('really runs in a folder with a space in it, with what stands behind it', async () => {
    const project = lay({ 'package.json': pack({ hi: 'node scripts/hi.mjs' }), 'scripts/hi.mjs': 'console.log("\\u001b[32mhi " + process.argv[2]);', 'scripts/bad.mjs': 'console.error("no"); process.exit(3);' });
    expect(await run(project, 'npm hi', ['two words'])).toMatchObject({ code: 0, out: expect.stringContaining('hi two words') });
    expect((await run(project, 'npm hi', ['x'])).out).not.toContain('\u001b');
    expect(await run(project, 'file scripts/bad.mjs', [])).toMatchObject({ code: 3, out: 'no\n' });
  });
  it('stops everything it started', async () => {
    const project = lay({ 'package.json': pack({ long: 'node scripts/long.mjs' }), 'scripts/long.mjs': 'import { spawn } from "node:child_process"; const p = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]); console.log("child " + p.pid); setInterval(() => {}, 1000);' });
    let pid = 0;
    const { out } = await new Promise<{ out: string }>((done) => { let all = ''; const r = launch(commandOf('npm long', []), project, process.env, (t) => { all += t; const m = /child (\d+)/.exec(all); if (m && !pid) { pid = Number(m[1]); r.stop(); } }); void r.done.then(() => done({ out: all })); });
    expect(out).toContain('child');
    await vi.waitFor(() => expect(() => process.kill(pid, 0)).toThrow(), 5000);
  });
  it('says what is missing', async () => { expect(await launch({ file: 'ruby-that-is-not-here', args: [] }, tmpdir(), process.env, () => undefined).done).toEqual({ code: null, why: 'ruby-that-is-not-here isn’t on this computer.' }); });
});

const LONGER = 'const all = JSON.parse(read("data.json"));\nfor (const x of all) {\n  if (x.city) count(x, "Bruges", 12);\n}\nconst sum = all.reduce((a, b) => a + b.km, 0);\nconsole.log("total", sum, all.length, all.filter((x) => x.km > 5).length);\n';
describe('what was made here', () => {
  const ids = (...steps: Parameters<typeof madeHere>[0]) => madeHere(steps).map((f) => [f.path ?? 'typed', f.times]);
  it('counts a file it wrote and used, also from another folder', () => {
    expect(ids(wrote('C:\\work\\tmp\\fill.mjs', 'x'), bash('cd "C:\\work" && node tmp\\fill.mjs Bruges'), bash('node C:/work/tmp/fill.mjs Ghent'), bash('node tmp/fill.mjs', 'failed'))).toEqual([['C:/work/tmp/fill.mjs', 2]]);
    expect(ids(bash(`cat > /tmp/a.py <<'EOF'\nprint(1)\nEOF\npython3 /tmp/a.py`))).toEqual([['/tmp/a.py', 1]]);
    expect(ids(wrote('tmp/fill.mjs', 'x'))).toEqual([]);
  });
  it('counts the same typed job once for each time', () => {
    const typed = (city: string) => bash(`node -e '${LONGER.replace('Bruges', city)}'`), here = (n: number) => bash(`python3 - <<'PY'\n${LONGER.replace('12', String(n))}\nPY`);
    expect(ids(typed('Bruges'), typed('Ghent'))).toEqual([['typed', 2]]);
    expect(ids(here(1), here(2), here(3))).toEqual([['typed', 3]]);
    expect(ids(typed('Bruges'))).toEqual([]);
  });
  it('counts one command it keeps repeating', () => {
    const ask = (n: number) => bash(`curl -s "https://example.invalid/places?page=${n}" | jq '.places[].name' | sort`);
    expect(ids(ask(1), ask(2))).toEqual([]);
    expect(ids(ask(1), ask(2), ask(3))).toEqual([['typed', 3]]);
  });
  it('leaves tests, edits, Cairvio’s own and looking around alone', () => {
    const look = bash('grep -rn "maxOptions" src/routes src/web src/server | head -40 | sort | uniq -c');
    const edit = bash(`python3 - <<'PY'\n${LONGER.repeat(4)}open("src/a.ts", "w").write(x)\nPY`), gate = bash('node workflow/scripts/session.mjs city-options --card 1 --approved --touches "src/routes"');
    expect(ids(look, look, look, look, edit, gate, gate, gate, wrote('tests/a.test.ts', 'x'), bash('npx tsx tests/a.test.ts'))).toEqual([]);
  });
});

describe('what is offered', () => {
  const found = (path: string, code = ''): Found => ({ id: path, times: 2, command: `node ${path}`, path, code });
  const every: Keeper = async (_f, all) => all.map((f) => ({ id: f.id, name: f.id, does: 'x', fills: [], times: f.times, risks: [] }));
  const sort = async (files: Record<string, string>, list: Found[], refused: string[] = [], name = every) => { const folder = lay(files), notes = join(folder, 'notes'); return { folder, notes, ...await sortOut({ project: folder, folder, found: list, refused: { ids: refused, names: [] }, notes }, name) }; };
  it('never offers or reads one with a key, one that was refused, or one the project has', async () => {
    const name = vi.fn(every);
    const files = { 'package.json': pack({ a: 'node kept.mjs' }), 'key.mjs': 'const token = "abcdef1234567890abcd";', 'kept.mjs': 'x', 'scripts/old.mjs': 'x' };
    expect(await sort(files, ['key.mjs', 'kept.mjs', 'scripts/old.mjs', 'gone.mjs', 'no.mjs'].map((p) => found(p)).with(4, found('no.mjs', 'x')), ['no.mjs'], name)).toMatchObject({ list: [], read: false });
    expect(name).not.toHaveBeenCalled();
  });
  it('puts what it did in a file for the agent', async () => {
    const { list, read, notes } = await sort({ 'fill.mjs': 'console.log(1)' }, [found('fill.mjs')]);
    expect(read).toBe(true);
    expect(readFileSync(join(notes, list[0]!.file), 'utf8')).toContain('console.log(1)');
  });
  it('takes only sure answers about what was found', () => {
    const point = { number: 1, useful: true, name: 'Fill', does: 'Fills it.', fills: ['Place', '', 'b', 'c', 'd'] };
    expect(toHandy({ points: [point, point, { ...point, number: 9 }, { ...point, useful: false }] }, [found('a.mjs', 'rmSync(x)')])).toEqual([{ id: 'a.mjs', name: 'Fill', does: 'Fills it.', fills: ['Place', 'b', 'c'], times: 2, risks: ['deletes'] }]);
  });
  it('knows a key and a folder of somebody’s computer', () => {
    expect([holdsKey('process.env.API_KEY'), holdsKey('sk-ant-abcdefghijklmnop'), holdsKey('https://me:secret@x.y/'), holdsKey('const token = "${TOKEN}..."')]).toEqual([false, true, true, false]);
    expect([holdsHome('C:\\\\Users\\\\someone\\\\x'), holdsHome('/home/someone/x'), holdsHome('src/home/x')]).toEqual([true, true, false]);
  });
  it('knows one without quotes, and leaves alone what only names it', () => {
    const jwt = 'eyJhbGciOiJIUzI1.eyJyb2xlIjoic2VydmljZSJ9.abc';
    for (const bad of [`SUPABASE_SERVICE_KEY=${jwt} node -e "1"`, `curl -H "apikey: ${jwt}"`, 'API_TOKEN=abcdef123456 node a.mjs', 'x --password=hunter2hunter2', 'x-api-key: a1b2c3d4e5f6a7b8']) expect(holdsKey(bad), bad).toBe(true);
    for (const fine of ['const key = process.env.API_KEY;', 'key=process.env.MY_LONG_KEY', 'API_KEY=$OTHER_KEY node a.mjs', 'API_KEY=<yours> node a.mjs', 'const token = await login();', 'keyboard: layout-of-the-screen']) expect(holdsKey(fine), fine).toBe(false);
  });
  it('sees what was kept, and what still has to come out', () => {
    const before = lay({ 'package.json': pack({}) });
    const after = lay({ 'package.json': pack({ fill: 'node scripts/fill.mjs', wash: 'node scripts/wash.mjs' }), 'scripts/fill.mjs': 'open("/home/someone/data")', 'scripts/wash.mjs': '// Washes.' });
    expect(keptIn(before, after)).toEqual([{ name: 'Fill', spills: true }, { name: 'Wash' }]);
  });
  it('keeps the program’s words out of what the person said', () => { expect(withoutPointed(withKept(KEEP, '/tmp/keep-1.json'))).toBe(KEEP); expect(/\b(?:yes|done|push|approve)/i.test(withKept(KEEP, ''))).toBe(false); });
});

describe('a session that made something useful', () => {
  const start = async (more = {}) => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio-keep-')), project = practiceProject(join(dir, 'app')), notes = join(dir, 'cairvio-pointed'), shelf = new ScriptShelf(join(dir, 'shelf'));
    const seen: unknown[] = [], agent = practice(1), name = vi.fn(practiceKeeper(1));
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, { query: (p) => { seen.push(p.options?.systemPrompt); return agent(p); }, history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, notes, scripts: scriptTools(shelf, notes, name), ...more });
    const until = (what: () => unknown) => vi.waitFor(() => { if (s.question?.kind === 'allow') void s.answer(s.question.id, ['yes']); expect(what()).toBeTruthy(); }, { timeout: 30_000, interval: 20 });
    s.say('/work 1'); await until(() => s.question?.kind === 'reply'); s.say('yes'); await until(() => s.view().handy);
    return { s, project, until, seen, name, shelf };
  };
  it('offers it once, has it put in the project, and says it is there', async () => {
    const { s, project, until, seen, name } = await start();
    expect(s.view().handy!.list).toMatchObject([{ name: 'Find closed paths', times: 3, fills: ['Place'] }]);
    expect(JSON.stringify(seen[0])).toContain('list-places, clear-old-tiles (*)');
    s.keepScripts([s.view().handy!.list[0]!.id], 'keep');
    expect(s.view().items.findLast((it) => it.kind === 'you')).toMatchObject({ text: KEEP });
    await until(() => s.view().handy?.kept?.length);
    expect(s.view().handy).toEqual({ list: [], kept: [{ name: 'Closed paths' }] });
    expect(readFileSync(join(`${project}-city-options`, 'package.json'), 'utf8')).toContain('closed-paths');
    expect(name).toHaveBeenCalledTimes(1);
    s.close();
  });
  it('remembers that it isn’t needed', async () => {
    const { s, project, shelf } = await start();
    s.keepScripts(s.view().handy!.list.map((h) => h.id), 'no');
    expect(s.view().handy).toBeUndefined();
    expect(shelf.get(project).refused.names).toEqual(['Find closed paths']);
    s.close();
  });
  it('asks about a script only when it did its job three times in the work, and puts it on the list before that', async () => {
    const dir = practiceProject(join(mkdtempSync(join(tmpdir(), 'cairvio-few-')), 'app')), listed: number[] = [];
    execFileSync('git', ['worktree', 'add', '-q', '-b', 'x', `${dir}-x`], { cwd: dir });
    const sort = vi.fn(async (_p: string, _t: string, _s: string, found: Found[]) => ({ read: true, list: found.map((f) => ({ id: f.id, name: 'Fill', does: 'x', fills: [], times: f.times, risks: [], file: 'x' })) }));
    const s = new Session({ id: 's', project: dir, title: 'T', state: 'quiet', stages: [], updated: 0, changes: [{ topic: 'x', base: 'b', tree: 't', code: 'c', areas: [] } as never] }, { query: practice(1), history: async () => [], signIn: practiceSignIn, changed: () => {}, scripts: { hint: () => '', used: () => {}, sort, refuse: () => {}, kept: async () => [], found: (_p, _s, h) => { listed.push(h.times); } } });
    const inside = s as unknown as { t: { topics: string[]; items: unknown[] }; handed: boolean; closing: unknown; offers: { reuse: () => Promise<void> } };
    const work = async (times: number) => { inside.t = { ...inside.t, topics: ['x'], items: [{ id: 'w', kind: 'work', steps: [wrote('a.mjs', 'x'), ...Array.from({ length: times }, () => bash('node a.mjs'))] }] }; inside.handed = true; inside.closing = { choices: [] }; await inside.offers.reuse(); };
    await work(2); await work(2);
    expect([listed, sort.mock.calls.length, s.view().handy]).toEqual([[2], 1, undefined]);
    await work(4);
    expect([listed, s.view().handy?.list.map((h) => h.times)]).toEqual([[2], [4]]);
    s.close();
  });
  it('asks no reading twice when it failed', async () => {
    const dir = practiceProject(join(mkdtempSync(join(tmpdir(), 'cairvio-keep-')), 'app'));
    execFileSync('git', ['worktree', 'add', '-q', '-b', 'x', `${dir}-x`], { cwd: dir });
    const sort = vi.fn(async () => { throw Error('no'); });
    const s = new Session({ id: 's', project: dir, title: 'T', state: 'quiet', stages: [], updated: 0, changes: [{ topic: 'x', base: 'b', tree: 't', code: 'c', areas: [] } as never] }, { query: practice(1), history: async () => [], signIn: practiceSignIn, changed: () => {}, scripts: { hint: () => '', used: () => {}, sort, refuse: () => {}, kept: async () => [] } });
    const inside = s as unknown as { t: { topics: string[]; items: unknown[] }; handed: boolean; closing: unknown; offers: { reuse: () => Promise<void> } };
    inside.t = { ...inside.t, topics: ['x'], items: [{ id: 'w', kind: 'work', steps: [wrote('a.mjs', 'x'), bash('node a.mjs')] }] };
    inside.handed = true; inside.closing = { choices: [] };
    await inside.offers.reuse(); await inside.offers.reuse();
    expect(sort).toHaveBeenCalledTimes(1);
    s.close();
  });
});
