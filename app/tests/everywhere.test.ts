import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { boards, looks } from '../src/engine/meeting';
import { addressOf, bring, fetchable, keyOfAddress, keysOf, listOnline, makeKeys, putOnline, secretIn, stepsOf } from '../src/engine/online';
import { PrivatePlace, type Paper } from '../src/engine/private-place';
import type { Kept } from '../src/engine/storm';
import { StyleShelf } from '../src/engine/style-words';
import { STYLES, type Style } from '../src/shared/style';
import { sendAlong, takeOver, unfinishedIn } from '../src/engine/unfinished';
import type { Drawing, SessionInfo } from '../src/shared/types';

/** GitHub, made up: a folder with bare projects. git goes there for every address on github.com. */
let hub = '', top = '';
const rows = new Map<string, { private: boolean }>();
const before = process.env.GIT_CONFIG_GLOBAL;
afterAll(() => { if (before === undefined) delete process.env.GIT_CONFIG_GLOBAL; else process.env.GIT_CONFIG_GLOBAL = before; });
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const make = (repo: string, open = false) => { mkdirSync(join(hub, repo), { recursive: true }); git(join(hub, repo), 'init', '-q', '--bare', '-b', 'main'); execFileSync('mv', [join(hub, repo), join(hub, `${repo}.git`)]); rows.set(repo, { private: !open }); };
const row = (repo: string) => ({ full_name: repo, name: repo.split('/')[1], clone_url: `https://github.com/${repo}.git`, pushed_at: '2026-12-24T10:00:00Z', ...rows.get(repo) });
const hubAsk = async (_at: string, args: string[]) => {
  const path = args.find((a) => /^(?:user|repos)/.test(a))!;
  if (args.includes('POST')) { const repo = `me/${args.find((a) => a.startsWith('name='))!.slice(5)}`; make(repo); return JSON.stringify(row(repo)); }
  if (path === 'user') return '{"login":"me"}';
  if (path.startsWith('user/repos')) return JSON.stringify([...rows.keys()].map(row));
  const repo = path.split('/').slice(1, 3).join('/');
  if (!rows.has(repo)) throw Error('gh: Not Found (HTTP 404)');
  return path.endsWith('/branches') ? JSON.stringify(git(join(hub, `${repo}.git`), 'branch').split('\n').filter(Boolean)) : JSON.stringify(row(repo));
};
const project = (at: string, files: Record<string, string>, repo?: string) => {
  mkdirSync(at, { recursive: true });
  git(at, 'init', '-q', '-b', 'main');
  for (const [f, t] of Object.entries(files)) writeFileSync(join(at, f), t);
  git(at, 'add', '-A'); git(at, 'commit', '-qm', 'first');
  if (repo) { make(repo); git(at, 'remote', 'add', 'origin', `https://github.com/${repo}.git`); git(at, 'push', '-q', '-u', 'origin', 'main'); }
  return at;
};
beforeEach(() => {
  top = mkdtempSync(join(tmpdir(), 'cairvio-every-')); hub = join(top, 'hub'); mkdirSync(hub); rows.clear();
  const config = join(top, 'gitconfig');
  writeFileSync(config, `[user]\n name = Me\n email = me@example.com\n[init]\n defaultBranch = main\n[url "file://${hub.replaceAll('\\', '/')}/"]\n insteadOf = https://github.com/\n`);
  process.env.GIT_CONFIG_GLOBAL = config;
});

describe('the address of a project', () => {
  it('is the same one by any way in', () => {
    for (const a of ['https://github.com/Me/App.git', 'https://me:secret@github.com/me/app/', 'git@github.com:me/app.git', 'ssh://git@github.com:22/me/app']) expect(keyOfAddress(a)).toBe('github.com/me/app');
    expect(keyOfAddress('https://dev.azure.com/me/app/_git/app')).toBe('dev.azure.com/me/app/_git/app');
    expect(keyOfAddress('C:\\work\\app')).toBeNull(); expect(keyOfAddress('/home/me/app')).toBeNull(); expect(keyOfAddress('https://x.com/../y')).toBeNull();
  });
  it('is refused when it would start something, and loses a password', () => {
    for (const a of ['ext::sh -c x', '--upload-pack=x', '-oProxyCommand=x@h:y', 'ssh://-oProxyCommand=x/y', 'file:///etc', '/etc', 'http://a.b/c d', '']) expect(() => fetchable(a), a).toThrow('not an address');
    expect(fetchable(' https://me:pw@gitlab.com/me/app/ ')).toBe('https://gitlab.com/me/app');
  });
});

describe('bringing a project here', () => {
  it('lists what is online, and says when nobody is signed in', async () => {
    make('me/app'); make('other/open', true);
    expect(await listOnline(hubAsk)).toMatchObject({ state: 'in', who: 'me', list: [{ name: 'app', open: false }, { name: 'open', open: true }] });
    expect((await listOnline(async () => { throw Error('spawn gh ENOENT'); })).state).toBe('none');
    expect((await listOnline(async () => { throw Error('To get started with GitHub CLI, please run:  gh auth login'); })).state).toBe('out');
    expect((await listOnline(async () => { throw Error('error connecting to api.github.com'); })).state).toBe('away');
  });
  it('comes with what it is built on, and leaves the keys to the person', async () => {
    project(join(top, 'pc/engine'), { a: '1' }, 'me/engine');
    project(join(top, 'pc/app'), { 'package.json': '{"dependencies":{"engine":"github:me/engine#v1.0.0","lost":"github:me/lost#v1.0.0"}}', 'package-lock.json': '{}', '.gitignore': '.env\n', '.env.example': '# a name\nPORT=1\n# AI_KEY=\n' }, 'me/app');
    const put: string[] = [], into = join(top, 'mac'), packages = async (f: string) => { put.push(f); return null; };
    const came = await bring('https://github.com/me/app.git', { into, own: true, packages });
    expect(came).toEqual({ path: join(into, 'app'), name: 'app', parts: ['engine'], missed: ['lost'], packages: 'in', keys: { names: ['PORT', 'AI_KEY'] } });
    expect(put).toEqual([join(into, 'app')]);
    expect(existsSync(join(into, 'engine/a'))).toBe(true);
    // pressed again it is the same one, and from an address nothing runs by itself
    expect((await bring('git@github.com:me/app.git', { into, own: false, packages })).packages).toBe('wait');
    expect(put).toHaveLength(1);
    expect(readFileSync(await makeKeys(came.path), 'utf8')).toContain('PORT=1');
    expect(await keysOf(came.path)).toBeUndefined();
  });
  it('never writes in a folder that is something else, and leaves nothing behind', async () => {
    make('me/app'); mkdirSync(join(top, 'mac/app'), { recursive: true }); writeFileSync(join(top, 'mac/app/mine'), 'x');
    const how = { into: join(top, 'mac'), own: false, packages: async () => null };
    await expect(bring('https://github.com/me/app.git', how)).rejects.toThrow('already another folder');
    await expect(bring('https://github.com/me/gone.git', how)).rejects.toThrow();
    expect(existsSync(join(top, 'mac/gone'))).toBe(false); expect(existsSync(join(top, 'mac/.gone.coming'))).toBe(false);
  });
});

describe('putting a project online', () => {
  const place = (at: string) => async (address: string) => { git(at, 'remote', 'add', 'origin', address); };
  it('sends main to a private place, and nothing that holds a key, also not one from before', async () => {
    const at = project(join(top, 'pc/My game'), { a: '1' });
    expect(await putOnline(hubAsk, at, place(at))).toBe('https://github.com/me/My-game');
    expect(rows.get('me/My-game')).toEqual({ private: true });
    expect(git(join(hub, 'me/My-game.git'), 'log', '--format=%s', 'main')).toBe('first');
    const bad = project(join(top, 'pc/bad'), { key: `ghp_${'a1'.repeat(20)}\n` }); // not a secret
    git(bad, 'rm', '-q', 'key'); git(bad, 'commit', '-qm', 'gone');
    await expect(putOnline(hubAsk, bad, place(bad))).rejects.toThrow('GitHub token');
    expect(rows.has('me/bad')).toBe(false);
    const env = project(join(top, 'pc/env'), { '.env': 'A=1' });
    await expect(putOnline(hubAsk, env, place(env))).rejects.toThrow('.env');
  });
  it('stops at a name that is taken, and goes on with an empty one it made before', async () => {
    project(join(top, 'pc/x'), { a: '1' }, 'me/taken'); make('me/half');
    const taken = project(join(top, 'pc/taken'), { a: '1' }), half = project(join(top, 'pc/half'), { a: '1' });
    await expect(putOnline(hubAsk, taken, place(taken))).rejects.toThrow('already have');
    await putOnline(hubAsk, half, place(half));
    expect(await addressOf(half)).toBe('https://github.com/me/half');
  });
  it('finds a key in a file git takes for no text, and in what was said about a step', async () => {
    const key = `ghp_${'a1'.repeat(20)}`; // not a secret
    const wide = project(join(top, 'pc/wide'), { a: '1' });
    writeFileSync(join(wide, 'keys.txt'), Buffer.from(`\ufeffTOKEN=${key}\r\n`, 'utf16le')); git(wide, 'add', '-A'); git(wide, 'commit', '-qm', 'two');
    await expect(putOnline(hubAsk, wide, place(wide))).rejects.toThrow('keys.txt');
    const told = project(join(top, 'pc/told'), { a: '1' }); git(told, 'commit', '-q', '--allow-empty', '-m', `uses ${key}`);
    await expect(putOnline(hubAsk, told, place(told))).rejects.toThrow('GitHub token');
  });
  it('can be tried again when the sending failed', async () => {
    const at = project(join(top, 'pc/later'), { a: '1' }), hook = join(hub, 'me/later.git/hooks/pre-receive');
    make('me/later'); writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    await expect(putOnline(hubAsk, at, place(at))).rejects.toThrow('sending didn’t work');
    expect(await stepsOf(at)).toBe(1);
    execFileSync('rm', [hook]);
    await putOnline(hubAsk, at, place(at));
    expect([await stepsOf(at), git(join(hub, 'me/later.git'), 'log', '--format=%s', 'main')]).toEqual([null, 'first']);
  });
  it('makes no file for keys through a link', async () => {
    const at = project(join(top, 'pc/link'), { '.gitignore': '.env\n', '.env.example': 'A=1\n' });
    symlinkSync(join(top, 'elsewhere'), join(at, '.env'));
    expect(await keysOf(at)).toBeUndefined(); await expect(makeKeys(at)).rejects.toThrow('something else');
    expect(existsSync(join(top, 'elsewhere'))).toBe(false);
    const caps = project(join(top, 'pc/caps'), { '.gitignore': '.env\n', '.env.example': 'A=1\n', '.ENV': 'x' });
    await expect(makeKeys(caps)).rejects.toThrow('Git would take');
  });
  it('finds a key in a very long line', () => { expect(secretIn('board.json', `${'x '.repeat(3000)}ghp_${'a1'.repeat(20)}`)).toBe('a GitHub token'); }); // not a secret
});

const thought = (id: string, text = id, x = 0) => ({ id, text, by: 'you' as const, from: [], x, y: 0, at: 1 });
const board = (...thoughts: ReturnType<typeof thought>[]): Kept => ({ thoughts, spots: {} });

describe('one board changed on two computers', () => {
  it('keeps what each added, moved and dropped', () => {
    const was = board(thought('a'), thought('b'), thought('c'));
    const now = boards(was, board(thought('a', 'a', 50), thought('b'), thought('new here')), board(thought('a', 'other words'), thought('c'), thought('new there')));
    expect(now.thoughts.map((t) => [t.id, t.text, t.x])).toEqual([['a', 'other words', 50], ['new there', 'new there', 0], ['new here', 'new here', 0]]);
  });
  it('keeps both when the words differ, the same way round again', () => {
    const [was, h, t] = [board(thought('a')), board(thought('a', 'mine')), board(thought('a', 'yours'))], now = boards(was, h, t);
    expect(now.thoughts.map((x) => x.text)).toEqual(['mine', 'yours']);
    expect(boards(was, now, t).thoughts).toHaveLength(2);
  });
  it('throws no look away when both have many', () => {
    const many = (n: string) => Array.from({ length: 20 }, (_, i) => ({ ...STYLES[1]!, id: `${n}${i}` }));
    expect(looks([], many('a'), many('b'))).toHaveLength(40);
  });
  it('keeps what was changed here when it was dropped there', () => { expect(boards(board(thought('a')), board(thought('a', 'mine')), board()).thoughts.map((t) => t.text)).toEqual(['mine']); });
});

/** A computer with its own notes and drawings. */
function computer(name: string) {
  const data = join(top, name), studio = join(data, 'studio'), kept = new Map<string, Kept>(), cards = new Map<string, string>(), all = new Map<string, Drawing>();
  const paths: string[] = [], busy = new Set<string>(), work: string[] = [];
  mkdirSync(studio, { recursive: true });
  const paper: Paper<Kept> = { name: 'board', called: 'the ideas board', read: (p) => kept.get(p) ?? null, write: (p, k) => { kept.set(p, k); }, meet: boards };
  const place = () => new PrivatePlace(join(data, 'everywhere'), { id: name, name }, hubAsk, {
    projects: async () => paths.map((path) => ({ path, name: basename(path), key: `github.com/me/${basename(path)}` })), papers: [paper as unknown as Paper<never>],
    drawings: { folder: studio, list: (p) => [...all.values()].filter((d) => d.project === p), busy: (id) => busy.has(id), take: (d) => { all.set(d.id, d); }, drop: (id) => { all.delete(id); execFileSync('rm', ['-r', join(studio, id)]); } },
    cards: { read: async (p) => cards.get(p) ?? null, write: async (p, t) => { cards.set(p, t); } },
    unfinished: async (_p, key) => work.map((topic) => ({ key, topic, title: topic, steps: 1, files: 0 })),
  });
  const draw = (path: string, id: string, called: string, page: string) => {
    const d = { id, project: path, name: called, shape: 'screen', at: 1, state: 'ready', rounds: [{ id: 'r', asked: 'x', three: false, versions: [{ id: 'v', letter: 'A', name: 'A', idea: '' }] }], notes: [] } as unknown as Drawing;
    all.set(id, d); mkdirSync(join(studio, id, 'a'), { recursive: true });
    writeFileSync(join(studio, id, 'v.html'), page); writeFileSync(join(studio, id, 'a', 'x.png'), Buffer.from([0, 255, 13, 10])); writeFileSync(join(studio, id, 'drawing.json'), JSON.stringify(d));
  };
  const page = (id: string) => readFileSync(join(studio, id, 'v.html'), 'utf8');
  return { kept, cards, all, paths, busy, work, studio, place, draw, page, path: (n: string) => { const p = join(top, name, n); if (!paths.includes(p)) paths.push(p); return p; } };
}
const ID = '11111111-1111-4111-8111-111111111111';
async function two() {
  const pc = computer('pc'), mac = computer('mac'), a = pc.path('app'), b = mac.path('app'), onPc = pc.place(), onMac = mac.place();
  pc.kept.set(a, board(thought('a'))); pc.draw(a, ID, 'Harbour', 'one'); pc.cards.set(a, 'cards 1');
  await onPc.turnOn(); await onPc.sync(); await onMac.turnOn(); await onMac.sync();
  expect([onPc.now.why, onMac.now.why]).toEqual([undefined, undefined]);
  return { pc, mac, a, b, onPc, onMac };
}

describe('the private place', { timeout: 60_000 }, () => {
  it('brings a board, a drawing with its files and the cards to the other computer', async () => {
    const { mac, b } = await two();
    expect(rows.get('me/cairvio-boards')).toEqual({ private: true });
    expect(mac.kept.get(b)!.thoughts.map((t) => t.id)).toEqual(['a']);
    expect(mac.all.get(ID)).toMatchObject({ project: b, name: 'Harbour' });
    expect(readFileSync(join(mac.studio, ID, 'a', 'x.png'))).toEqual(Buffer.from([0, 255, 13, 10]));
    expect(mac.cards.get(b)).toBe('cards 1');
  });
  it('sends nothing when nothing changed, also after two boards were joined', async () => {
    const { pc, mac, a, b, onPc, onMac } = await two();
    pc.kept.set(a, board(thought('a'), thought('pc'))); mac.kept.set(b, board(thought('a'), thought('mac')));
    for (let i = 0; i < 2; i++) { await onPc.sync(); await onMac.sync(); }
    const n = () => git(join(hub, 'me/cairvio-boards.git'), 'rev-list', '--count', 'main'), was = n();
    await onPc.sync(); await onMac.sync(); await onPc.sync();
    expect(n()).toBe(was);
  });
  it('joins what was changed on both, and keeps both drawings', async () => {
    const { pc, mac, a, b, onPc, onMac } = await two();
    pc.kept.set(a, board(thought('a'), thought('pc'))); mac.kept.set(b, board(thought('a'), thought('mac')));
    writeFileSync(join(pc.studio, ID, 'v.html'), 'two'); writeFileSync(join(mac.studio, ID, 'v.html'), 'three');
    await onPc.sync(); await onMac.sync(); await onPc.sync(); await onMac.sync();
    for (const [c, p] of [[pc, a], [mac, b]] as const) {
      expect(c.kept.get(p)!.thoughts.map((t) => t.id).sort()).toEqual(['a', 'mac', 'pc']);
      expect([...c.all.keys()].map((id) => c.page(id)).sort()).toEqual(['three', 'two']);
      expect(c.all.size).toBe(2);
    }
  });
  it('takes a thrown away drawing along, but not one of a project that is only closed here or stands elsewhere now', async () => {
    const { pc, mac, a, onPc, onMac } = await two();
    mac.paths.length = 0; mac.all.clear(); mac.kept.clear();
    await onMac.sync();
    const moved = mac.path('moved/app');
    await onMac.sync(); await onPc.sync();
    expect(pc.all.size).toBe(1); expect(pc.kept.get(a)!.thoughts).toHaveLength(1);
    expect(mac.kept.get(moved)!.thoughts).toHaveLength(1);
    pc.all.delete(ID); execFileSync('rm', ['-r', join(pc.studio, ID)]);
    await onPc.sync(); await onMac.sync();
    expect(mac.all.size).toBe(0);
  });
  it('asks which cards count when both changed them', async () => {
    const { pc, mac, a, b, onPc, onMac } = await two();
    pc.cards.set(a, 'cards pc'); mac.cards.set(b, 'cards mac');
    await onPc.sync(); await onMac.sync();
    expect(onMac.now.clash).toEqual([{ path: b, name: 'app' }]); expect(mac.cards.get(b)).toBe('cards mac');
    await onMac.choose(b, true); await onPc.sync();
    expect([onMac.now.clash, pc.cards.get(a)]).toEqual([[], 'cards mac']);
    pc.cards.set(a, 'x'); mac.cards.set(b, 'y');
    await onPc.sync(); await onMac.sync(); await onMac.choose(b, false);
    expect(mac.cards.get(b)).toBe('x');
    expect(git(join(hub, 'me/cairvio-boards.git'), 'show', 'main:projects/github.com~me~app/cards-before.json')).toBe('y');
  });
  it('sends no key, leaves a drawing alone that is being made, and stops when the place is public', async () => {
    const { pc, mac, a, b, onPc, onMac } = await two();
    pc.kept.set(a, board(thought('a', `ghp_${'a1'.repeat(20)}`))); pc.busy.add(ID); writeFileSync(join(pc.studio, ID, 'v.html'), 'half'); // not a secret
    await onPc.sync(); await onMac.sync();
    expect(onPc.now.stayed[0]).toContain('GitHub token'); expect(mac.kept.get(b)!.thoughts[0]!.text).toBe('a'); expect(mac.page(ID)).toBe('one');
    rows.get('me/cairvio-boards')!.private = false;
    await onPc.sync();
    expect(onPc.now.why).toContain('public');
  });
  it('says what is unfinished on the other computer, and goes on after a start', async () => {
    const { pc, onPc, onMac, mac } = await two();
    pc.work.push('loops');
    await onPc.sync(); await onMac.sync();
    expect(onMac.elsewhere).toMatchObject([{ computer: 'pc', topic: 'loops', key: 'github.com/me/app' }]);
    const again = mac.place(); await again.sync();
    expect([again.now.why, again.now.on, again.elsewhere.length]).toEqual([undefined, true, 1]);
  });
  it('sends a film that the person’s own git leaves out everywhere, and never loses it here', async () => {
    writeFileSync(join(top, 'ignore'), '*.mp4\n'); execFileSync('git', ['config', '--file', process.env.GIT_CONFIG_GLOBAL!, 'core.excludesFile', join(top, 'ignore')]);
    const { pc, mac, onPc, onMac } = await two();
    writeFileSync(join(pc.studio, ID, 'a', 'film.mp4'), 'film');
    await onPc.sync(); await onPc.sync(); await onMac.sync();
    for (const c of [pc, mac]) expect(readFileSync(join(c.studio, ID, 'a', 'film.mp4'), 'utf8')).toBe('film');
  });
  it('doesn’t take a drawing it can’t read for one that was thrown away', async () => {
    const { pc, mac, onPc, onMac } = await two();
    pc.all.clear(); writeFileSync(join(pc.studio, ID, 'drawing.json'), '{"id":');
    await onPc.sync(); await onMac.sync();
    expect(mac.all.size).toBe(1); expect(onPc.now.stayed.join()).toContain('can’t be read');
  });
  it('sends later what couldn’t be sent, and says so until then', async () => {
    const pc = computer('pc'), a = pc.path('app'), on = pc.place(); pc.kept.set(a, board(thought('a')));
    await on.turnOn();
    const there = join(hub, 'me/cairvio-boards.git'), hook = join(there, 'hooks/pre-receive');
    writeFileSync(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    await on.sync(); await on.sync(); expect(on.now.why).toBeTruthy(); expect(on.now.at).toBeUndefined();
    execFileSync('rm', [hook]); await on.sync();
    expect([on.now.why, git(there, 'rev-list', '--count', 'main')]).toEqual([undefined, '1']);
  });
  it('goes on when git was stopped halfway, and when one thing can’t be put here', async () => {
    const { pc, mac, a, onPc } = await two(), q = pc.path('quiz'), w = mac.path('quiz');
    writeFileSync(join(top, 'pc/everywhere/place/.git/index.lock'), '');
    pc.kept.set(q, board(thought('q'))); pc.cards.set(a, 'cards 2'); await onPc.sync(); expect(onPc.now.why).toBeUndefined();
    const put = mac.cards.set.bind(mac.cards); mac.cards.set = () => { throw Error('no'); };
    const again = mac.place(); await again.sync();
    expect(mac.kept.get(w)!.thoughts).toHaveLength(1); expect(again.now.why).toContain('the cards of app');
    mac.cards.set = put; await again.sync(); expect(again.now.why).toBeUndefined();
  });
  it('loses no drawing when the place was made anew at GitHub', async () => {
    const { pc, mac, a, onPc, onMac } = await two();
    execFileSync('rm', ['-r', join(hub, 'me/cairvio-boards.git')]); rows.delete('me/cairvio-boards');
    pc.all.clear(); onPc.turnOff(); pc.kept.set(a, board(thought('new')));
    await onPc.turnOn(); await onPc.sync(); await onMac.sync(); await onPc.sync();
    expect([onPc.now.why, onMac.now.why, mac.all.size, pc.all.size]).toEqual([undefined, undefined, 1, 1]);
    expect(pc.kept.get(a)!.thoughts.map((t) => t.id).sort()).toEqual(['a', 'new']);
  });
  it('takes the looks of the person along, and gives them back when the file here is gone', async () => {
    const shelf = (n: string) => new StyleShelf(join(top, `${n}.json`)), s1 = shelf('s1'), s2 = shelf('s2'), look = { ...STYLES[1]!, id: 'own-1', name: 'Mine' };
    const place = (n: string, s: StyleShelf) => new PrivatePlace(join(top, n), { id: n, name: n }, hubAsk, { projects: async () => [], papers: [], drawings: { folder: top, list: () => [], busy: () => false, take: () => undefined, drop: () => undefined }, cards: { read: async () => null, write: async () => undefined }, unfinished: async () => [],
      own: [{ name: 'looks', called: 'looks', read: () => s.shared(), write: (_p: string, k: Style[]) => s.share(k), meet: looks }] as unknown as Paper<never>[] });
    const one = place('p1', s1), other = place('p2', s2);
    s1.keep(look); await one.turnOn(); await one.sync(); await other.turnOn(); await other.sync();
    expect([one.now.why, other.now.why, s2.own.map((s) => s.name)]).toEqual([undefined, undefined, ['Mine']]);
    writeFileSync(join(top, 's2.json'), 'broken'); await other.sync(); expect(s2.own).toHaveLength(1);
    s2.forget('own-1'); await other.sync(); await one.sync(); expect(s1.own).toEqual([]);
  });
  it('two computers that send at once both get there', async () => {
    const { pc, mac, a, b, onPc, onMac } = await two();
    pc.kept.set(a, board(thought('a'), thought('pc'))); mac.kept.set(b, board(thought('a'), thought('mac')));
    await Promise.all([onPc.sync(), onMac.sync()]); await onPc.sync(); await onMac.sync();
    expect([onPc.now.why, onMac.now.why]).toEqual([undefined, undefined]);
    expect(mac.kept.get(b)!.thoughts).toHaveLength(3); expect(pc.kept.get(a)!.thoughts).toHaveLength(3);
  });
});

describe('unfinished work', () => {
  it('is found beside a main with another name, and a key in its title stays', async () => {
    const at = join(top, 'pc/old'), folder = join(top, 'pc/old-loops'); project(at, { a: '1' }, 'me/old');
    git(at, 'branch', '-m', 'main', 'master'); git(at, 'push', '-q', '-u', 'origin', 'master'); git(at, 'update-ref', '-d', 'refs/remotes/origin/main');
    git(at, 'worktree', 'add', '-q', '-b', 'loops', folder); writeFileSync(join(folder, 'b'), '2');
    const title = `Use ghp_${'a1'.repeat(20)}`; // not a secret
    expect(await unfinishedIn(at, 'k', [{ id: 's', project: at, title } as SessionInfo], () => ['loops'])).toMatchObject([{ files: 1, steps: 0, title: 'Work without a name' }]);
    await sendAlong(at, 'loops', title);
    expect(git(join(hub, 'me/old.git'), 'log', '-1', '--format=%s', 'unfinished/loops')).toBe('Unfinished: Work without a name');
  });
  it('goes along with what isn’t saved yet, and changes nothing here or on main', async () => {
    const at = project(join(top, 'pc/app'), { a: '1', '.gitignore': '.env\n' }, 'me/app'), folder = join(top, 'pc/app-loops');
    git(at, 'worktree', 'add', '-q', '-b', 'loops', folder);
    const s = { id: 's', project: at, title: 'Loops' } as SessionInfo, look = () => unfinishedIn(at, 'k', [s], () => ['loops']);
    expect(await look()).toEqual([]);
    writeFileSync(join(folder, 'b'), '2'); writeFileSync(join(folder, '.env'), 'KEY=1');
    expect(await look()).toMatchObject([{ topic: 'loops', steps: 0, files: 1 }]);
    const main = git(at, 'rev-parse', 'main'), head = git(folder, 'rev-parse', 'HEAD');
    await sendAlong(at, 'loops', 'Loops');
    expect((await look())[0]!.sent).toBe(true);
    const there = join(hub, 'me/app.git');
    expect(git(there, 'ls-tree', '--name-only', 'unfinished/loops').split('\n')).toEqual(['.gitignore', 'a', 'b']);
    expect([git(there, 'rev-parse', 'main'), git(folder, 'rev-parse', 'HEAD'), git(folder, 'status', '--porcelain')]).toEqual([main, head, '?? b']);
    writeFileSync(join(folder, 'b'), '3');
    expect((await look())[0]!.sent).toBeUndefined();
    await sendAlong(at, 'loops', 'Loops');
    git(top, 'clone', '-q', 'https://github.com/me/app.git', 'mac');
    expect(await takeOver(join(top, 'mac'), 'loops', 'Loops')).toContain('origin/unfinished/loops');
    expect(git(join(top, 'mac'), 'show', 'origin/unfinished/loops:b')).toBe('3');
    await expect(takeOver(join(top, 'mac'), '../x', 'x')).rejects.toThrow();
    writeFileSync(join(folder, 'c'), `ghp_${'a1'.repeat(20)}`); // not a secret
    await expect(sendAlong(at, 'loops', 'Loops')).rejects.toThrow('GitHub token');
  });
});
