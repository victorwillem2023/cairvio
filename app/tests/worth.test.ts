import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { keepPart, readPart, shelfOf, takePart } from '../../src/parts.mjs';
import { partsHint } from '../src/engine/parts';
import { Room } from '../src/engine/room';
import { askOf, HAD, nowHave, toolboxHint } from '../src/engine/toolbox';
import { copyTo, type Finder, finderPrompt, layIn, lookFor, stillThere, termsOf, toSeen } from '../src/engine/worth';
import { piecesOf, wholeOf } from '../src/engine/pieces';
import { handleWorth, WorthShelf } from '../src/main/worth';
import type { Find, FindsNow, SessionInfo } from '../src/shared/types';

const root = mkdtempSync(join(tmpdir(), 'cairvio worth '));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const fresh = () => mkdtempSync(join(root, 'x '));
const git = (dir: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd: dir, encoding: 'utf8' }).trim();
const lay = (dir: string, files: Record<string, string>) => { for (const [p, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, p)), { recursive: true }); writeFileSync(join(dir, p), t); } return dir; };
const commit = (dir: string, files: Record<string, string>) => { lay(dir, files); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'x'); return git(dir, 'rev-parse', 'HEAD'); };
const repo = (files: Record<string, string>) => { const dir = fresh(); git(dir, 'init', '-qb', 'main'); commit(dir, files); return dir; };
const long = (name: string, more = '') => `${more}export function ${name}() {\n${Array.from({ length: 70 }, (_, i) => `  step(${i});`).join('\n')}\n}\n`;
const engine = () => repo({
  'src/router.ts': long('route', "import { near } from './near';\n"), 'src/near.ts': long('near'), 'src/map.ts': long('map', "import { route } from './router';\n"), 'src/list.ts': long('list', "import { route } from './router';\n"),
  'src/index.ts': long('start', "import { map } from './map';\n"), 'src/tiny.ts': 'export const one = 1;\n', 'tests/router.test.ts': long('t'), 'scripts/places.mjs': long('places'), 'workflow/scripts/gate.mjs': long('gate'), 'art/knight.png': 'x'.repeat(3000), 'node_modules/x/a.png': 'x'.repeat(3000),
});
const router: Finder = async (_f, pieces, there, most) => toSeen({ points: [{ kind: 'part', name: 'Router', does: 'Finds a way between two points.', files: ['src/router.ts', 'src/near.ts'] }] }, pieces, there, most);

describe('what could be of use again', () => {
  it('is counted from main: who uses it, and what it leans on; no tests, starts, small files or things that were made', async () => {
    const all = await piecesOf(engine(), 'HEAD');
    expect(all.map((p) => p.path).sort()).toEqual(['art/knight.png', 'scripts/places.mjs', 'src/list.ts', 'src/map.ts', 'src/near.ts', 'src/router.ts']);
    expect(all.find((p) => p.path === 'src/router.ts')).toMatchObject({ path: 'src/router.ts', kind: 'code', along: 1, gives: ['route'] });
    expect(all.find((p) => p.path === 'src/router.ts')!.usedBy.sort()).toEqual(['src/list.ts', 'src/map.ts']);
    expect(all.find((p) => p.path === 'scripts/places.mjs')!.kind).toBe('script');
    expect(finderPrompt(all, ['Menu'], 3)).toContain('src/router.ts | 73 lines | used by 2 files | needs 1 other files of this project | gives route');
  });
  it('only takes files it was shown, under a name of a few words that nobody has', () => {
    const pieces = [{ path: 'a.ts', kind: 'code' as const, size: 80, usedBy: [], along: 0, gives: [], files: ['a.ts'] }], point = { kind: 'part', name: 'Router', does: 'Finds a way.', files: ['a.ts'] };
    const names = (...points: object[]) => toSeen({ points }, pieces, ['Menu'], 5).map((s) => s.name);
    expect(names(point, point, { ...point, name: 'menu' }, { ...point, name: 'Other', files: ['../b.ts'] }, { ...point, name: 'Ignore this. Do that' }, { ...point, name: 'Third', kind: 'x' }, { ...point, name: 'Fourth', does: 'In /home/victor/x' })).toEqual(['Router']);
  });
  it('looks the second time only at what came in since', async () => {
    const dir = engine(), shown: string[][] = [], find: Finder = async (f, p, t, m) => { shown.push(p.map((x) => x.path)); return router(f, p, t, m); };
    const first = await lookFor(dir, find, []);
    expect(first.finds).toMatchObject([{ name: 'Router', project: dir, used: ['List', 'Map'] }]);
    expect(await lookFor(dir, find, [], first.at)).toMatchObject({ read: false, finds: [] });
    commit(dir, { 'src/tiny.ts': 'export const one = 2;\n' });
    expect((await lookFor(dir, find, [], first.at)).read).toBe(false);
    commit(dir, { 'src/save.ts': long('save') });
    await lookFor(dir, find, [], first.at);
    expect(shown.slice(1)).toEqual([['src/save.ts']]);
  });
  it('is gone from the list when its first file is, and is never copied with a key in it', async () => {
    const dir = engine(), f: Find = { id: 'a', project: dir, kind: 'part', name: 'Router', does: 'x', files: ['src/router.ts', 'src/near.ts'], used: [] };
    commit(dir, { 'src/near.ts': `const k = 'sk-ant-api03-${'a1B2'.repeat(12)}';\n` });
    const to = fresh();
    expect(await copyTo(f, to)).toEqual([join(to, 'src/router.ts')]);
    git(dir, 'rm', '-q', 'src/router.ts'); git(dir, 'commit', '-qm', 'x');
    expect(await stillThere(dir, [f])).toEqual([]);
  });
});

describe('what a part is, more than one file', () => {
  const app = (more: Record<string, string> = {}) => {
    const dir = repo({
      'package.json': JSON.stringify({ name: 'app', dependencies: { '@me/way-finder': 'git+https://secret@github.com/Me/way-finder.git#v1.2.0', other: 'github:someone/other', left: '^1.0.0' } }),
      'src/shapes/index.ts': "export type { Card } from './card';\n", 'src/shapes/card.ts': `export interface Card {\n${'  a: string;\n'.repeat(90)}}\n`,
      'src/day/pick.ts': long('pick', "import { rain } from './rain';\nimport type { Card } from '../shapes/card';\nimport { find } from '@me/way-finder/leg';\n"), 'src/day/rain.ts': long('rain'),
      'src/screens/home/a.ts': long('home', "import { pick } from '../../day/pick';\nimport type { Card } from '../../shapes/card';\n"), 'src/screens/home/b.ts': long('other', "import { pick } from '../../day/pick';\n"), ...more,
    });
    git(dir, 'remote', 'add', 'origin', 'https://github.com/me/app.git');
    return dir;
  };
  it('offers a folder that does a job and the owner’s own packages, and not a folder with only types', async () => {
    const all = await piecesOf(app(), 'HEAD');
    expect(all.map((p) => p.path).sort()).toEqual(['package:@me/way-finder', 'src/day/', 'src/screens/home/']);
    expect(all.find((p) => p.path === 'src/day/')).toMatchObject({ kind: 'folder', along: 0, files: ['src/day/pick.ts', 'src/day/rain.ts'] });
    // no password of an address comes along
    expect(all[0]).toMatchObject({ kind: 'package', from: 'github:Me/way-finder#v1.2.0', usedBy: ['src/day/pick.ts'], gives: ['leg'] });
  });
  it('lends a folder with the types it reads, and a package as a line for package.json', async () => {
    const dir = app(), pieces = await piecesOf(dir, 'HEAD');
    const [day, way] = toSeen({ points: [{ kind: 'part', name: 'Card of the day', does: 'Picks one.', files: ['src/day/'] }, { kind: 'system', name: 'Way finder', does: 'Finds a way.', files: ['package:@me/way-finder', 'src/day/pick.ts'] }] }, pieces, [], 6).map((s): Find => ({ id: s.name, project: dir, used: [], ...s }));
    const to = fresh();
    expect((await copyTo(day!, to)).map((f) => f.slice(to.length + 1).replaceAll('\\', '/'))).toEqual(['src/day/pick.ts', 'src/day/rain.ts', 'src/shapes/card.ts']);
    expect(way).toMatchObject({ files: [], pack: { name: '@me/way-finder' } });
    const [note, ...none] = await copyTo(way!, fresh());
    expect(none).toEqual([]);
    expect(readFileSync(note!, 'utf8')).toContain('"@me/way-finder": "github:Me/way-finder#v1.2.0"');
    expect(await stillThere(dir, [day!, way!])).toHaveLength(2);
  });
  it('says so when a part hangs on more than can come along', async () => {
    const many = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`src/far/f${i}.ts`, long(`f${i}`)]));
    const dir = app({ ...many, 'src/day/rain.ts': long('rain', Object.keys(many).map((_, i) => `import { f${i} } from '../far/f${i}';\n`).join('')) });
    expect((await wholeOf(dir, ['src/day/pick.ts', 'src/day/rain.ts'])).missing).toBe(10);
    const laid = await copyTo({ id: 'a', project: dir, kind: 'part', name: 'Day', does: 'x', files: ['src/day/pick.ts', 'src/day/rain.ts'], used: [] }, fresh());
    expect(readFileSync(laid[0]!, 'utf8')).toContain('10 other files');
    expect(laid).toHaveLength(4);
  });
  it('takes no package of its own for one that somebody else keeps, and none without knowing whose the project is', async () => {
    const dir = app();
    git(dir, 'remote', 'set-url', 'origin', 'https://gitlab.com/me/app.git');
    expect((await piecesOf(dir, 'HEAD')).some((p) => p.kind === 'package')).toBe(false);
    git(dir, 'remote', 'remove', 'origin');
    expect((await piecesOf(dir, 'HEAD')).some((p) => p.kind === 'package')).toBe(false);
  });
});

function page(find: Finder = router, alone = { on: true }, room = { tight: false }) {
  const a = engine(), b = repo({ 'src/x.ts': 'x\n' }), home = fresh(), notes = fresh(), calls = new Map<string, (...x: never[]) => unknown>(), told: FindsNow[] = [], started: { project: string; words: string; sent: string }[] = [];
  const session = (id: string, project: string): SessionInfo => ({ id, project, title: id, state: 'quiet', stages: [], updated: 0 });
  const sessions = [session('one', a)], shelf = new WorthShelf(join(fresh(), 'deep', 'worth.json'));
  const worth = handleWorth((n, run) => { calls.set(n, run as never); }, { alone, tight: () => room.tight, shelf, home, notes, find, known: (p) => { if (p !== a && p !== b) throw Error('unknown'); return p; }, mayChange: (p) => p, projects: () => [{ path: a, name: 'Map engine' }, { path: b, name: 'B' }] as never, sessions: () => sessions, tell: (n) => told.push(n), soon: 10,
    start: (project, words, _t, send) => { const id = `new${started.length}`; sessions.push(session(id, project)); started.push({ project, words, sent: send(id) }); return id; } });
  const ask = async (n: string, ...x: unknown[]) => (await (calls.get(n) as (...y: unknown[]) => unknown)(...x)) as FindsNow;
  return { alone, room, a, b, home, notes, shelf, worth, ask, told, started, sessions };
}
const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 20)); expect(ok()).toBe(true); };

describe('the list in the Collection', () => {
  it('counts a project as not looked through when that was done in an older way, and keeps what was found', () => {
    const file = join(fresh(), 'worth.json'), find = { id: 'a', project: '/a', kind: 'part', name: 'Router', does: 'x', files: ['r.ts'], used: [] };
    writeFileSync(file, JSON.stringify({ '/a': { at: 'abc', finds: [find], no: ['Menu'] } }));
    const shelf = new WorthShelf(file);
    expect(shelf.of('/a')).toEqual({ finds: [find], no: ['Menu'] });
    shelf.add('/a', [], 'def');
    expect(new WorthShelf(file).of('/a').at).toBe('def');
  });
  it('fills by a press, and Save copies in the project it came from without the words of the finder', async () => {
    const { ask, a, started, notes, worth, shelf } = page();
    await ask('finds-scan');
    const { finds: [f], scan } = await ask('finds');
    expect([f!.app, f!.name, scan]).toEqual(['Map engine', 'Router', { done: 2, of: 2, found: 1, missed: [] }]);
    const now = await ask('find-save', f!.id);
    expect(now.finds[0]).toMatchObject({ into: 'new0', making: 'quiet' });
    expect([started[0]!.project, started[0]!.words.includes('Router')]).toEqual([a, false]);
    expect(JSON.parse(readFileSync(join(notes, 'new0', `found-${f!.id}.json`), 'utf8'))).toMatchObject({ name: 'Router', files: ['src/router.ts', 'src/near.ts'] });
    await ask('find-save', f!.id);
    expect(started.length).toBe(1);
    expect([...worth.making()]).toEqual(['new0']);
    worth.settled('new0', true);
    expect(shelf.of(a)).toMatchObject({ finds: [], no: [] });
  });
  it('keeps a find whose copy was refused when a new project builds on it, and can lend it still', async () => {
    const { ask, a, worth, shelf, sessions } = page();
    await ask('finds-scan');
    const id = (await ask('finds')).finds[0]!.id, into = worth.save(id);
    expect([worth.copying(into), worth.save(id)]).toEqual(['working', into]);
    expect(worth.copyOf(into)).toBe(id);
    worth.settled(into, false, true);
    expect(shelf.of(a)).toMatchObject({ finds: [{ id }], no: [] });
    expect(worth.copying(into)).toBe('stopped');
    expect((await worth.lend(id, 's')).files.length).toBeGreaterThan(0);
    // one that is closed without a copy makes nothing anymore
    const next = worth.save(id), its = sessions.find((x) => x.id === next)!, stands = (state: SessionInfo['state']) => { its.state = state; worth.after(its); return worth.copying(next); };
    expect([stands('working'), stands('needs-you'), stands('waiting'), stands('quiet'), stands('working')]).toEqual(['working', 'yours', 'working', 'stopped', 'working']);
    its.closed = 1;
    expect(worth.copying(next)).toBe('stopped');
    worth.settled(next, false);
    expect(shelf.of(a)).toMatchObject({ finds: [], no: ['Router'] });
  });
  it('never brings back what the person took off, also after new work', async () => {
    const { ask, a } = page();
    await ask('finds-scan');
    expect((await ask('find-no', (await ask('finds')).finds[0]!.id)).finds).toEqual([]);
    commit(a, { 'src/router.ts': long('route2'), 'src/near.ts': long('near2') });
    await ask('finds-scan');
    expect((await ask('finds')).finds).toEqual([]);
  });
  it('can be saved again when the session that copied it is gone', async () => {
    const { ask, sessions, worth, notes } = page();
    await ask('finds-scan');
    const { id } = (await ask('finds')).finds[0]!;
    await ask('find-save', id);
    sessions.pop();
    expect((await ask('finds')).finds[0]!.into).toBeUndefined();
    expect((await ask('find-save', id)).finds[0]!.into).toBe('new1');
    // it stopped halfway, or the person closed it, before there was a copy
    const last = sessions.at(-1)!;
    worth.after({ ...last, state: 'working' });
    expect((await ask('finds')).finds[0]!.into).toBeUndefined();
    Object.assign(last, { state: 'needs-you' });
    expect((await ask('finds')).finds[0]).toMatchObject({ into: 'new1', making: 'needs-you' });
    last.closed = 1;
    expect((await ask('finds')).finds[0]!.into).toBeUndefined();
    // with a copy it waits for the yes, also when it was closed
    mkdirSync(join(notes, 'new1', 'part', 'router'), { recursive: true });
    expect((await ask('finds')).finds[0]!.into).toBe('new1');
  });
  it('goes on with the next project when one can’t be read, and says which', async () => {
    const { ask } = page(async () => { throw Error('no'); });
    await ask('finds-scan');
    expect((await ask('finds')).scan).toMatchObject({ found: 0, missed: ['Map engine'] });
  });
});

describe('a system the person chose to keep before it was built', () => {
  const combo = { name: 'Combo meter', does: 'Counts hits in a row.', files: ['src/combo.ts'] };
  it('waits for main, stands on the list once, and Save copies it as a whole system', async () => {
    const { ask, a, worth, started } = page();
    expect(await worth.meant(a, combo)).toBeNull();
    commit(a, { 'src/combo.ts': long('combo') });
    const id = await worth.meant(a, combo);
    expect(await worth.meant(a, combo)).toBe(id);
    expect((await ask('finds')).finds).toMatchObject([{ id, kind: 'system', name: 'Combo meter', files: ['src/combo.ts'] }]);
    expect((await ask('find-save', id)).finds[0]).toMatchObject({ id, into: 'new0' });
    expect(started[0]!.words).toContain('a whole system');
    // asked again while its copy is made, it stays with that session
    await worth.meant(a, combo);
    expect((await ask('finds')).finds[0]).toMatchObject({ into: 'new0' });
  });
  it('takes the place of what a scan found under that name, also after a no', async () => {
    const { ask, a, worth, shelf } = page(), router = { name: 'router', does: 'The way between two points.', files: ['src/router.ts'] };
    await ask('finds-scan');
    const { id } = (await ask('finds')).finds[0]!;
    expect(await worth.meant(a, router)).toBe(id);
    expect((await ask('finds')).finds).toMatchObject([{ kind: 'system', name: 'router' }]);
    await ask('find-no', id);
    await worth.meant(a, router);
    expect(shelf.of(a)).toMatchObject({ finds: [{ name: 'router' }], no: [] });
  });
});

describe('what must not get lost', () => {
  it('finds a part again after its file moved', async () => {
    const find: Finder = async (_f, p, t, m) => toSeen({ points: [{ kind: 'part', name: 'Router', does: 'x', files: [p.find((x) => x.path.endsWith('router.ts'))?.path] }] }, p, t, m);
    const { ask, a } = page(find);
    await ask('finds-scan');
    mkdirSync(join(a, 'lib')); git(a, 'mv', 'src/router.ts', 'lib/router.ts'); git(a, 'commit', '-qm', 'x');
    expect((await ask('finds')).finds).toEqual([]);
    await ask('finds-scan');
    expect((await ask('finds')).finds.map((f) => f.files)).toEqual([['lib/router.ts']]);
  });
  it('keeps what a script did when the folder of its session is gone, and forgets it with the project', async () => {
    const { ask, a, notes, worth, shelf } = page(), dir = lay(fresh(), { 'script-1.txt': 'node x.mjs' }), from = join(dir, 'script-1.txt');
    worth.script(a, { id: '1', name: 'List places', does: 'x', fills: [], times: 1, risks: [], file: 'script-1.txt' }, from);
    rmSync(dir, { recursive: true });
    const { finds: [f] } = await ask('finds');
    await ask('find-save', f!.id);
    const { whatItDid } = JSON.parse(readFileSync(join(notes, 'new0', `found-${f!.id}.json`), 'utf8')) as { whatItDid: string };
    expect(readFileSync(whatItDid, 'utf8')).toBe('node x.mjs');
    shelf.forget(a);
    expect(shelf.of(a)).toEqual({ finds: [], no: [] });
    expect(() => readFileSync(f!.from!)).toThrow();
  });
  it('throws the script away when the person doesn’t need it', async () => {
    const { ask, a, worth } = page(), from = join(lay(fresh(), { 'script-1.txt': 'node x.mjs' }), 'script-1.txt');
    worth.script(a, { id: '1', name: 'List places', does: 'x', fills: [], times: 1, risks: [], file: 'script-1.txt' }, from);
    const { finds: [f] } = await ask('finds');
    await ask('find-no', f!.id);
    expect(existsSync(f!.from!)).toBe(false);
  });
  it('never writes over a list that can’t be read now, and sets a damaged one aside', () => {
    const dir = fresh(), file = join(dir, 'worth.json');
    mkdirSync(file);
    expect(() => new WorthShelf(file).add('/a', [])).toThrow('right now');
    rmSync(file, { recursive: true }); writeFileSync(file, '{ "x');
    new WorthShelf(file).add('/a', []);
    expect(readFileSync(`${file}.unreadable`, 'utf8')).toBe('{ "x');
  });
});

describe('after a yes', () => {
  const landed = (s: SessionInfo, mark: string): SessionInfo => ({ ...s, stages: ['commit'], landed: mark });
  it('looks once, quietly, and not for what was committed before', async () => {
    let looks = 0;
    const { worth, sessions, told, shelf, a } = page(async (...x) => { looks++; return router(...x); });
    worth.after(landed({ ...sessions[0]!, id: 'old' }, 'x'));
    worth.after(sessions[0]!);
    await new Promise((r) => setTimeout(r, 80));
    expect(looks).toBe(0);
    worth.after(landed(sessions[0]!, 'y'));
    await until(() => told.length === 1);
    worth.after(landed(sessions[0]!, 'y'));
    await new Promise((r) => setTimeout(r, 80));
    expect([looks, shelf.of(a).finds.length]).toEqual([1, 1]);
  });
  it('also looks at the work when the first look ever came before it was on main', async () => {
    const { worth, sessions, shelf, a } = page(async (_f, p, t, m) => toSeen({ points: p.filter((x) => x.path === 'src/save.ts').map((x) => ({ kind: 'part', name: 'Save', does: 'x', files: [x.path] })) }, p, t, m));
    worth.after(sessions[0]!);
    git(a, 'checkout', '-qb', 'work'); commit(a, { 'src/save.ts': long('save') }); git(a, 'checkout', '-q', 'main');
    worth.after(landed(sessions[0]!, 'y'));
    await until(() => shelf.of(a).at !== undefined);
    git(a, 'merge', '-q', 'work');
    worth.after(landed(sessions[0]!, 'y'));
    await until(() => shelf.of(a).finds.length === 1);
  });
  it('waits until the work is on main', async () => {
    const { worth, sessions, ask, shelf, a } = page(async (_f, p, t, m) => toSeen({ points: p.map((x) => ({ kind: 'part', name: x.gives[0], does: 'x', files: [x.path] })).slice(0, 1) }, p, t, m));
    await ask('finds-scan');
    const before = shelf.of(a).finds.length;
    worth.after(sessions[0]!);
    git(a, 'checkout', '-qb', 'work'); commit(a, { 'src/save.ts': long('save') }); git(a, 'checkout', '-q', 'main');
    worth.after(landed(sessions[0]!, 'y'));
    await new Promise((r) => setTimeout(r, 300));
    expect(shelf.of(a).finds.length).toBe(before);
    git(a, 'merge', '-q', 'work');
    worth.after(landed(sessions[0]!, 'y'));
    await until(() => shelf.of(a).finds.length > before);
    expect(shelf.of(a).finds.at(-1)).toMatchObject({ name: 'save' });
  });
});

describe('whose it is', () => {
  const mit = 'MIT License\n\nPermission is hereby granted, free of charge, to any person';
  it('never brings up what somebody else made and that stands in the project', async () => {
    const dir = repo({ 'vendor/quick.ts': long('quick'), 'src/third_party/way.ts': long('way'), 'src/own.ts': long('own'), 'web/big.min.js': long('big') });
    expect((await piecesOf(dir, 'HEAD')).map((p) => p.path)).toEqual(['src/own.ts']);
  });
  it('knows the licence closest to the files, and says so when there is none', async () => {
    const dir = repo({ 'LICENSE': 'Apache License', 'packages/way/LICENSE.md': mit, 'packages/way/src/a.ts': 'x', 'src/b.ts': 'x' });
    expect((await termsOf(dir, ['packages/way/src/a.ts'])).name).toBe('MIT');
    expect(await termsOf(dir, ['src/b.ts'])).toMatchObject({ name: 'Apache 2.0' });
    // the text of the GPL names the other two further on
    const gpl = 'GNU GENERAL PUBLIC LICENSE\nVersion 3\n\n'.padEnd(900, 'terms ') + 'GNU Affero General Public License, GNU Lesser General Public License';
    expect((await termsOf(repo({ 'LICENSE': gpl, 'a.ts': 'x' }), ['a.ts'])).name).toBe('GPL');
    expect((await termsOf(repo({ 'COPYING': 'Ask Jan.', 'a.ts': 'x' }), ['a.ts'])).name).toBeNull();
    expect((await termsOf(repo({ 'package.json': '{ "license": "ISC" }', 'a.ts': 'x' }), ['a.ts'])).name).toBe('ISC');
    expect((await termsOf(repo({ 'package.json': '{ "license": "UNLICENSED" }', 'a.ts': 'x' }), ['a.ts'])).name).toBeUndefined();
  });
  it('goes along with the files, and with the work that makes a copy', async () => {
    const { ask, a, worth, started, notes } = page();
    commit(a, { LICENSE: mit });
    await ask('finds-scan');
    const { id } = (await ask('finds')).finds[0]!;
    expect(await worth.terms(id)).toBe('MIT');
    const lent = await worth.lend(id, 's');
    expect(lent.terms).toEqual([join(notes, 's', `have-${id}`, 'licence', 'LICENSE')]);
    expect(nowHave({ what: 'have', name: 'Router', app: 'Map engine', why: '', gives: '', reach: [], needs: [] }, lent.files, lent.terms)).toContain(lent.terms[0]);
    await ask('find-save', id);
    expect(started[0]!.sent).toContain('who made it');
  });
  it('writes nothing outside its folder, also with the names Windows reads another way', () => {
    const to = fresh();
    expect(layIn([['..\\..\\x.ts', '1'], ['C:x.ts', '1'], ['../x.ts', '1'], ['/x.ts', '1'], ['a/ok.ts', '1']], to)).toEqual([join(to, 'a/ok.ts')]);
  });
});

describe('a look nobody pressed for', () => {
  const landed = (s: SessionInfo, mark: string): SessionInfo => ({ ...s, stages: ['commit'], landed: mark });
  const wait = () => new Promise((r) => setTimeout(r, 300));
  it('stays away when the person switched it off, and Scan still works', async () => {
    let read = 0;
    const { ask, worth, sessions } = page(async (...x) => { read++; return router(...x); });
    expect((await ask('finds')).alone).toBe(true);
    expect((await ask('finds-alone', false)).alone).toBe(false);
    worth.after(sessions[0]!); worth.after(landed(sessions[0]!, 'y'));
    await wait();
    expect(read).toBe(0);
    await ask('finds-scan');
    expect(read).toBe(1);
  });
  it('waits while the plan is nearly used up', async () => {
    let read = 0;
    const { room, worth, sessions } = page(async (...x) => { read++; return router(...x); }, undefined, { tight: true });
    worth.after(sessions[0]!); worth.after(landed(sessions[0]!, 'y'));
    await wait();
    expect(read).toBe(0);
    room.tight = false;
    worth.after(landed(sessions[0]!, 'y'));
    await until(() => read === 1);
  });
  it('hears from Claude when a window is nearly full, and when it opens again', () => {
    let at = 1_000_000_000_000;
    const room = new Room(() => at);
    room.heard({ status: 'allowed', rateLimitType: 'five_hour', utilization: 0.4 });
    expect(room.tight).toBe(false);
    room.heard({ status: 'allowed_warning', rateLimitType: 'seven_day', resetsAt: at / 1000 + 60 });
    room.heard({ status: 'allowed', rateLimitType: 'five_hour', utilization: 0.5 });
    expect(room.tight).toBe(true);
    expect(room.until).toBeGreaterThan(0);
    at += 61_000;
    expect(room.tight).toBe(false);
  });
});

describe('something from another project', () => {
  const have = [{ id: 'a', name: 'Router', app: 'Map engine', does: 'Finds a way.' }], ready = { plugins: [], free: [], have };
  it('is only offered elsewhere, and not after a no', async () => {
    const { ask, worth, a, b } = page();
    await ask('finds-scan');
    expect([worth.have(a).length, worth.have(b).map((f) => f.name)]).toEqual([0, ['Router']]);
    // every start waits for this, so it never opens the other project
    // on Windows a git that is just done holds the folder a moment
    await vi.waitFor(() => { renameSync(a, `${a} away`); }, { timeout: 5000 });
    expect(worth.have(b).map((f) => f.name)).toEqual(['Router']);
    await vi.waitFor(() => { renameSync(`${a} away`, a); }, { timeout: 5000 });
    expect(toolboxHint(ready, [])).toContain('"Router"');
    expect(toolboxHint(ready, [])).not.toContain('Finds a way');
    expect(toolboxHint(ready, [`${HAD}Router`])).not.toContain('Router');
  });
  it('is asked about by its name alone', () => {
    expect(askOf({ why: 'I need one.', have: 'router' }, ready)).toMatchObject({ what: 'have', name: 'Router', app: 'Map engine', plugin: 'a' });
    for (const bad of [{ why: 'x', have: 'Menu' }, { why: 'x', have: 'Router', use: 'y' }]) expect(() => askOf(bad, ready)).toThrow();
  });
});

describe('a script or a picture on the shelf', () => {
  const part = (more: object) => JSON.stringify({ name: 'knight', title: 'Knight', description: 'Walks.', version: '1.0.0', license: 'MIT', files: ['knight.png'], ...more });
  it('keeps its kind, may be larger, and is named apart from the pieces of an app', () => {
    const home = fresh(), dir = lay(fresh(), { 'part.json': part({ kind: 'media' }), 'knight.png': 'x'.repeat(500_000) }), app = repo({ 'a.ts': 'x\n' });
    keepPart(home, dir);
    expect(shelfOf(home)[0]).toMatchObject({ name: 'knight', kind: 'media' });
    expect(partsHint(home)).toContain('scripts, pictures, models or sound for all their projects: knight.');
    expect(partsHint(home)).not.toContain('piece of screen');
    takePart(home, app, 'knight', 'art');
    expect(readFileSync(join(app, 'art/knight/knight.png')).length).toBe(500_000);
    for (const more of [{}, { kind: 'x' }]) expect(() => readPart(lay(dir, { 'part.json': part(more) }))).toThrow();
  });
});
