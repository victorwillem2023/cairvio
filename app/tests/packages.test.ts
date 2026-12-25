import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { asideOf, begunWith, isNews, Packages, practicePackages, TAKE, updatesOf, type World } from '../src/engine/packages';
import { handlePackages, oneLine } from '../src/main/packages';
import type { Update } from '../src/shared/types';

const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.invalid', ...a], { cwd });
function repo(files: Record<string, unknown>) {
  const at = mkdtempSync(join(tmpdir(), 'cairvio-packages-'));
  for (const [f, text] of Object.entries(files)) writeFileSync(join(at, f), typeof text === 'string' ? text : JSON.stringify(text));
  git(at, 'init', '-q', '-b', 'main'); git(at, 'add', '-A'); git(at, 'commit', '-qm', 'x'); git(at, 'remote', 'add', 'origin', 'https://github.com/me/app.git');
  return at;
}
const NOW = Date.parse('2026-12-23'), OLD = '2026-11-01', FRESH = '2026-12-21';
const R = 'https://registry.npmjs.org/x.tgz';
type Versions = Record<string, { at?: string; license?: string; deprecated?: string }>;
const doc = (versions: Versions, latest = Object.keys(versions).at(-1)!) => ({ 'dist-tags': { latest }, versions: Object.fromEntries(Object.entries(versions).map(([v, { license = 'MIT', deprecated }]) => [v, { license, ...(deprecated ? { deprecated } : {}) }])), time: Object.fromEntries(Object.entries(versions).map(([v, { at = OLD }]) => [v, at])) });

/** An npm with these packages, and holes in exactly these versions. */
function npm(all: Record<string, unknown>, holes: Record<string, string[]> = {}, tags: Record<string, string[]> = {}) {
  const asked: string[] = [];
  const w: World = {
    now: () => NOW,
    tags: async (_f, r) => { if (!tags[r]) throw Error('no access'); return tags[r]; },
    ask: async (path, body) => {
      if (body) return Object.fromEntries(Object.entries(body as Record<string, string[]>).flatMap(([n, v]) => (v.some((x) => holes[n]?.includes(x)) ? [[n, [{ id: 7, severity: 'low' }, { id: 5, severity: 'high', url: 'https://github.com/advisories/GHSA-1' }]]] : [])));
      asked.push(path);
      const name = path.replace('%2f', '/');
      if (!all[name]) throw Error('404');
      return all[name];
    },
  };
  return { w, asked };
}
const project = (dependencies: Record<string, string>, locked: Record<string, string> = {}, more: Record<string, unknown> = {}) => repo({
  'package.json': { dependencies }, 'package-lock.json': { packages: { '': {}, ...Object.fromEntries(Object.entries(locked).map(([n, version]) => [`node_modules/${n}`, { version, resolved: R }])) } }, ...more,
});
const brief = (l: Update[]) => l.map((u) => `${u.kind} ${u.name} ${u.from}>${u.to}${u.closes ? ` ${u.closes}` : ''}`);

// each project here is a real one with git in it, which starts some twenty programs: slow on a busy computer
describe('packages with a newer version', { timeout: 30_000 }, () => {
  it('offers the newest small step and the newest big one, from the version that is really used', async () => {
    const { w } = npm({ a: doc({ '1.0.0': {}, '1.2.0': {}, '1.3.0': {}, '2.0.0': {}, '2.1.0': {} }), same: doc({ '1.0.0': {} }), zero: doc({ '0.2.0': {}, '0.2.4': {}, '0.3.0': {} }) });
    expect(brief(await updatesOf(project({ a: '^1.0.0', same: '1.0.0', zero: '0.2.0' }, { a: '1.2.0', same: '1.0.0', zero: '0.2.0' }), {}, w)))
      .toEqual(['small a 1.2.0>1.3.0', 'big a 1.2.0>2.1.0', 'small zero 0.2.0>0.2.4', 'big zero 0.2.0>0.3.0']);
  });
  it('leaves out what is days old, a test version, withdrawn, or past what npm calls the latest', async () => {
    const { w } = npm({ a: doc({ '1.0.0': {}, '1.0.1': {}, '1.0.2': { deprecated: 'broken' }, '1.0.3': { at: FRESH }, '1.1.0-beta.1': {}, '1.2.0': {} }, '1.0.3') });
    expect(brief(await updatesOf(project({ a: '1.0.0' }), {}, w))).toEqual(['small a 1.0.0>1.0.1']);
  });
  it('takes a fresh version when it closes a security hole, and says so only on the step that closes it', async () => {
    const { w } = npm({ a: doc({ '1.0.0': {}, '1.0.1': { at: FRESH }, '2.0.0': {} }), b: doc({ '1.0.0': {}, '1.0.1': {}, '2.0.0': {} }) }, { a: ['1.0.0'], b: ['1.0.0', '1.0.1'] });
    expect(brief(await updatesOf(project({ a: '1.0.0', b: '1.0.0' }), {}, w))).toEqual(['small a 1.0.0>1.0.1 high', 'big b 1.0.0>2.0.0 high', 'big a 1.0.0>2.0.0', 'small b 1.0.0>1.0.1']);
  });
  it('names a hole in a package that another one brings along', async () => {
    const { w } = npm({ a: doc({ '1.0.0': {} }) }, { deep: ['3.0.0'] });
    expect(brief(await updatesOf(project({ a: '1.0.0' }, { a: '1.0.0', deep: '3.0.0' }), {}, w))).toEqual(['inside deep 3.0.0> high']);
  });
  it('asks for a look when the licence changes, also for a small step', async () => {
    const { w } = npm({ a: doc({ '1.0.0': {}, '1.1.0': { license: 'BUSL-1.1' } }) });
    expect(await updatesOf(project({ a: '1.0.0' }), {}, w)).toMatchObject([{ kind: 'big', licence: ['MIT', 'BUSL-1.1'] }]);
  });
  it('keeps to what the project holds back, and to the types of the Node it runs on', async () => {
    const { w } = npm({ a: doc({ '1.0.0': {}, '1.1.0': {} }), '@types/node': doc({ '24.1.0': {}, '24.2.0': {}, '26.0.0': {} }) });
    expect(brief(await updatesOf(project({ a: '1.0.0', '@types/node': '^24.1.0' }, { a: '1.0.0', '@types/node': '24.1.0' }, { 'cairvio.json': { updates: { hold: { a: 'on purpose' } } }, '.tool-versions': 'nodejs 24.3.0\n' }), {}, w))).toEqual(['small @types/node 24.1.0>24.2.0']);
  });
  it('never names a package at npm that comes from somewhere else', async () => {
    const { w, asked } = npm({ a: doc({ '1.0.0': {} }) });
    await updatesOf(project({ a: '1.0.0', '@work/secret': '1.0.0', near: 'file:../near', other: 'github:someone/other#v1.0.0' }, {}, { '.npmrc': '@work:registry=https://npm.work.example/\n' }), {}, w);
    expect(asked).toEqual(['a']);
  });
  it('keeps every private name at home: workspaces, another registry in the list of versions, and settings outside git', async () => {
    const all = { a: doc({ '1.0.0': {}, '1.0.1': {} }), ui: doc({ '1.0.0': {}, '9.0.0': {} }), far: doc({ '1.0.0': {}, '9.0.0': {} }), '@work/s': doc({ '1.0.0': {}, '9.0.0': {} }) };
    const sent: string[] = [], { w, asked } = npm(all), seen: World = { ...w, ask: async (path, body, short) => { if (body) sent.push(...Object.keys(body)); return w.ask(path, body, short); } };
    const p = repo({
      'package.json': { dependencies: { a: '1.0.0', ui: '^1.0.0', far: '1.0.0', '@work/s': '1.0.0' } }, '.gitignore': '.npmrc\n',
      'package-lock.json': { packages: { 'node_modules/a': { version: '1.0.0', resolved: R }, 'node_modules/ui': { link: true, resolved: 'packages/ui' }, 'node_modules/far': { version: '1.0.0', resolved: 'https://npm.work.example/far.tgz' }, 'node_modules/@work/s': { version: '1.0.0', resolved: R } } },
    });
    writeFileSync(join(p, '.npmrc'), '@work:registry=https://npm.work.example/\n');
    expect(brief(await updatesOf(p, {}, seen))).toEqual(['small a 1.0.0>1.0.1']);
    expect([...new Set([...asked, ...sent])]).toEqual(['a']);
    const { w: yarn, asked: none } = npm(all);
    await updatesOf(repo({ 'package.json': { dependencies: { a: '1.0.0' } }, '.yarnrc.yml': 'npmRegistryServer: "https://npm.work.example"\n' }), {}, yarn);
    expect(none).toEqual([]);
    const { w: space, asked: mine } = npm(all), root = repo({ 'package.json': { workspaces: ['ui'], dependencies: { ui: '^1.0.0' } } });
    mkdirSync(join(root, 'ui')); writeFileSync(join(root, 'ui/package.json'), '{\n  "name": "ui"\n}\n'); git(root, 'add', '-A'); git(root, 'commit', '-qm', 'y');
    await updatesOf(root, {}, space);
    expect(mine).toEqual([]);
  });
  it('keeps every name at home when the settings or versions of Bun, pnpm or Yarn name another place', async () => {
    const yarnList = (from: string) => `"a@^1.0.0":\n  version "1.0.0"\n  resolved "https://${from}/a/-/a-1.0.0.tgz#0"\n`;
    const asks = async (files: Record<string, string>) => {
      const { w, asked } = npm({ a: doc({ '1.0.0': {} }) });
      await updatesOf(repo({ 'package.json': { dependencies: { a: '1.0.0' } }, ...files }), {}, w);
      return asked;
    };
    for (const files of [
      { 'bunfig.toml': '[install.scopes]\nwork = "https://npm.work.example/"\n' }, { 'bunfig.toml': '[install]\nregistry = { url = "https://me:key@npm.work.example/" }\n' },
      { '.yarnrc': '"@work:registry" "https://npm.work.example/"\n' }, { 'yarn.lock': yarnList('npm.work.example') }, { 'pnpm-lock.yaml': 'tarball: https://npm.work.example/a/-/a-1.0.0.tgz\n' },
    ]) expect(await asks(files as unknown as Record<string, string>)).toEqual([]);
    expect(await asks({ 'yarn.lock': yarnList('registry.yarnpkg.com'), 'bunfig.toml': '[install]\nregistry = "https://registry.npmjs.org/"\n' })).toEqual(['a']);
  });
  it('tells a hole in the used version from one in an older copy deeper inside', async () => {
    const lock = { 'package-lock.json': { packages: { 'node_modules/a': { version: '2.0.0', resolved: R }, 'node_modules/b/node_modules/a': { version: '1.0.0', resolved: R } } } };
    const { w } = npm({ a: doc({ '1.0.0': {}, '2.0.0': {}, '2.0.1': { at: FRESH } }) }, { a: ['1.0.0'] });
    expect(brief(await updatesOf(repo({ 'package.json': { dependencies: { a: '2.0.0' } }, ...lock }), {}, w))).toEqual(['inside a 1.0.0> high']);
  });
  it('takes a fresh version only when no older one closes the hole, and when it does', async () => {
    const versions = doc({ '1.0.0': {}, '1.0.1': {}, '1.0.2': { at: FRESH } }), p = project({ a: '1.0.0' });
    expect(brief(await updatesOf(p, {}, npm({ a: versions }, { a: ['1.0.0'] }).w))).toEqual(['small a 1.0.0>1.0.1 high']);
    expect(brief(await updatesOf(p, {}, npm({ a: versions }, { a: ['1.0.0', '1.0.1', '1.0.2'] }).w))).toEqual(['small a 1.0.0>1.0.1']);
  });
  it('says only what it can know without npm’s own list of exact versions, and reads the old form of that list', async () => {
    const { w } = npm({ a: doc({ '1.0.0': {}, '1.5.0': {}, '2.0.0': {} }) }, { a: ['1.0.0'] });
    expect(brief(await updatesOf(repo({ 'package.json': { dependencies: { a: '^1.0.0' } }, 'pnpm-lock.yaml': 'x' }), {}, w))).toEqual(['big a 1.0.0>2.0.0']);
    expect(brief(await updatesOf(repo({ 'package.json': { dependencies: { a: '^1.0.0' } }, 'package-lock.json': { lockfileVersion: 1, dependencies: { a: { version: '1.5.0', resolved: R } } } }), {}, w))).toEqual(['big a 1.5.0>2.0.0']);
  });
  it('offers what is allowed below a version that is held, and the final version after a test one', async () => {
    const { w } = npm({ '@types/node': doc({ '22.0.0': {}, '24.0.0': {}, '26.0.0': {} }), a: doc({ '2.0.0-rc.1': {}, '2.0.0': {} }) });
    expect(brief(await updatesOf(project({ '@types/node': '22.0.0', a: '2.0.0-rc.1' }, {}, { '.tool-versions': 'nodejs 24.3.0\n' }), {}, w))).toEqual(['big @types/node 22.0.0>24.0.0', 'small a 2.0.0-rc.1>2.0.0']);
  });
  it('still shows the person’s own packages when npm is away', async () => {
    const { w } = npm({}, {}, { 'me/engine': ['v0.9.0'] });
    expect(brief(await updatesOf(project({ engine: 'github:me/engine#v0.8.1', a: '1.0.0' }), {}, w))).toEqual(['own engine v0.8.1>v0.9.0']);
  });
  it('finds newer versions of the person’s own repos on GitHub, or on this computer when GitHub can’t be asked', async () => {
    const p = project({ engine: 'github:me/engine#v0.8.1', places: 'github:me/places#v0.1.0', done: 'github:me/done#v1.0.0' });
    const { w } = npm({}, {}, { 'me/engine': ['v0.8.1', 'v0.10.0', 'v0.9.0', 'nightly'], 'me/done': ['v1.0.0'] });
    expect(await updatesOf(p, { 'me/places': 'v0.2.0' }, w)).toEqual([
      { name: 'engine', from: 'v0.8.1', to: 'v0.10.0', kind: 'own', page: 'https://github.com/me/engine/compare/v0.8.1...v0.10.0' },
      { name: 'places', from: 'v0.1.0', to: 'v0.2.0', kind: 'own', page: 'https://github.com/me/places/compare/v0.1.0...v0.2.0' },
    ]);
  });
  it('says nothing about a project without packages, and asks again after npm was away', async () => {
    expect(await updatesOf(repo({ 'a.txt': 'x' }), {}, npm({}).w)).toEqual([]);
    const p = project({ a: '1.0.0' }), all: Record<string, unknown> = {}, { w, asked } = npm(all);
    let now = NOW;
    const packages = new Packages(async () => ({}), { ...w, now: () => now });
    expect(await packages.of(p)).toEqual([]);
    now += 11 * 60_000;
    all.a = doc({ '1.0.0': {}, '1.0.1': {} });
    expect(await packages.of(p)).toHaveLength(1);
    const before = asked.length;
    await packages.of(p);
    expect(asked).toHaveLength(before);
  });
});

describe('what a press on them does', () => {
  const all = practicePackages();
  it('starts small ones together, and a big one alone', () => {
    expect(begunWith(all, ['tiny-server', 'map-view', 'react', 'vite'], 'small')).toMatchObject({ title: 'Update 3 packages', words: TAKE.small });
    expect(begunWith(all, ['vite'], 'big').title).toBe('Update vite to 9.0.2');
    expect(() => begunWith(all, ['vite', 'chart-kit'], 'big')).toThrow();
    expect(() => begunWith(all, ['gone'], 'small')).toThrow();
  });
  it('puts names of packages in the file, never in the words, and the words hold no approval', () => {
    for (const words of Object.values(TAKE)) expect(saidInPrompt(words)).toEqual(saidInPrompt('Look at this.'));
    expect(JSON.stringify(begunWith(all, ['chart-kit'], 'big').about)).toContain('BUSL-1.1');
  });
  it('stays quiet until there is something newer, or a hole', () => {
    const u: Update = { name: 'a', from: '1.0.0', to: '1.2.0', kind: 'small' }, then = asideOf(u);
    expect(isNews(u, undefined)).toBe(true);
    expect(isNews(u, then)).toBe(false);
    expect(isNews({ ...u, to: '1.10.0' }, then)).toBe(true);
    expect(isNews({ ...u, closes: 'high' }, then)).toBe(true);
    expect(isNews({ ...u, closes: 'high' }, asideOf({ ...u, closes: 'high' }))).toBe(false);
  });
  it('comes back for another hole that the same version closes', () => {
    const u: Update = { name: 'a', from: '1.0.0', to: '1.0.1', kind: 'small', closes: 'low', mark: 3 };
    expect(isNews({ ...u, closes: 'critical', mark: 9 }, asideOf(u))).toBe(true);
  });
  it('leaves a security hole in sight when the other updates can wait, and the other way around', async () => {
    const left = async (only?: Pick<Update, 'name' | 'kind'>[]) => {
      const kept = new Map<string, unknown>(), calls: Record<string, (...a: never[]) => unknown> = {};
      const store = { aside: (_p: string, id: string) => kept.get(id), setAside: (_p: string, id: string, a: unknown) => kept.set(id, a) };
      handlePackages((name, run) => { calls[name] = run as never; }, { store: () => store as never, demo: true, bare: () => false, known: (p) => p, here: async () => ({}), start: () => '' });
      await calls['packages-later']!('p' as never, only as never);
      return (await calls.packages!('p' as never) as Update[]).map((u) => u.name);
    };
    const all = practicePackages();
    expect(await left(all.filter((u) => !u.closes))).toEqual(['tiny-server']);
    expect(await left(all.filter((u) => u.closes))).toEqual(['route-engine', 'map-view', 'react', 'vite', 'chart-kit']);
    expect(await left()).toEqual([]);
  });
  it('is one line among what was set aside', () => {
    expect(oneLine([{ id: 'map', at: 1 }, { id: 'package a', at: 2 }, { id: 'package big b', at: 3 }])).toEqual([{ id: 'map', at: 1 }, { id: 'package ', at: 3 }]);
  });
});
