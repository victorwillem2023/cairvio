import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { SDKUserMessage } from '@anthropic-ai/claude-agent-sdk';
import { describe, expect, it, vi } from 'vitest';
import { allowing, AllowShelf, doAllow, measure, planAllow, renamePart, speedGauge, takeSpeed, takeUnused, unusedNow, weightGauge } from '../src/engine/allow';
import { readChanges } from '../src/engine/changes';
import { practice, practiceProject, practiceSignIn } from '../src/engine/practice';
import { answeredKeys, reachLine, reachOf, reachQuestion, reachWords, readLoose } from '../src/engine/reach';
import { Session, type Tools } from '../src/engine/session';
import type { Reach } from '../src/shared/types';

vi.setConfig({ testTimeout: 60_000 });

/** A project as Cairvio 6.3.0 left it: the settings, the baseline and the printed lines are its own, word for word. */
const CONFIG = `{
  "schemaVersion": 1,
  "version": "6.3.0",
  "profile": "solo",
  "language": "typescript",
  "modules": [],
  "project": { "audience": "customers" },
  "size": { "maxLines": 400 },
  "copies": { "minLines": 6 },
  "security": { "egress": ["tile.openstreetmap.org", "nominatim.openstreetmap.org"] },
  "licences": [
    { "name": "Map pictures", "hosts": ["tile.openstreetmap.org"], "licence": "ODbL 1.0", "terms": "https://www.openstreetmap.org/copyright", "commercial": "yes", "credit": "OpenStreetMap", "checked": "2026-12-20" },
    { "name": "Place search", "hosts": ["nominatim.openstreetmap.org"], "licence": "ODbL 1.0", "terms": "https://operations.osmfoundation.org/policies/nominatim/", "commercial": "no", "checked": "2026-12-20" }
  ]
}
`;
const BASELINE = `{
  "boundaries": [],
  "sizeMeasure": "work",
  "sizes": {
    "src/trails/routes.ts": 460
  },
  "docs": [],
  "naming": [],
  "functions": {},
  "ratchets": {
    "escape hatches": 0
  },
  "width": {},
  "copies": [
    "src/server/search.ts:sum = src/trails/score.ts:add"
  ],
  "cycles": [],
  "folderCycles": [],
  "untested": [
    "src/map/tiles.ts",
    "src/server/search.ts",
    "src/trails/routes.ts",
    "src/trails/score.ts"
  ],
  "depths": {}
}
`;
const LOOSENED = `This change loosens the code rules:
  size > maxLines: raised 400 -> 500
  baseline sizes > src/trails/routes.ts: 460 -> 520
Only the owner accepts this, typing in their own terminal (no pipe, no agent).
`;
const FILES: Record<string, string> = {
  'cairvio.json': CONFIG, '.cairvio/baseline.json': BASELINE, 'data/trails.csv': 'id,name\n',
  '.cairvio/names.json': '{\n  "src": {\n    "map": {\n      "name": "Map",\n      "tiles.ts": "Map pictures"\n    },\n    "server": {\n      "name": "Server"\n    }\n  }\n}\n',
  'src/map/tiles.ts': "export const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';\nexport const height = (x: number) => fetch(`https://api.open-meteo.com/v1/elevation?x=${x}`);\n",
  'src/server/search.ts': "export const search = (q: string) => fetch('https://nominatim.openstreetmap.org/search?q=' + q);\n",
  'src/trails/routes.ts': Array.from({ length: 460 }, (_, i) => `export const line${i} = ${i};\n`).join(''),
  'src/trails/score.ts': 'export const add = 1;\n',
};
const run = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const put = (root: string, files: Record<string, string>) => { for (const [f, t] of Object.entries(files)) { mkdirSync(dirname(join(root, f)), { recursive: true }); writeFileSync(join(root, f), t); } };
function made(more: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'cairvio-allow-'));
  put(root, { ...FILES, ...more });
  run(root, 'init', '-q', '-b', 'main'); run(root, 'config', 'user.name', 'A'); run(root, 'config', 'user.email', 'a@example.invalid'); run(root, 'config', 'core.autocrlf', 'false');
  run(root, 'add', '-A'); run(root, 'commit', '-qm', 'one');
  return root;
}
const file = (root: string, f: string) => readFileSync(join(root, f), 'utf8');
const last = (root: string) => run(root, 'show', '--name-only', '--format=%s').trim().split(/\n+/);
const never = async () => { throw Error('nothing should run'); };

describe('what an app uses from outside', () => {
  it('says of each source whether it may be used, and never that something nobody looked at is fine', async () => {
    const { sources, listed } = await allowing(made(), {});
    expect(listed).toBe(true);
    expect(sources.map((s) => [s.name, s.kind, s.tone, s.may, s.can])).toEqual([
      ['Place search', 'web', 'no', 'no', ['out']], ['Data', 'data', 'look', 'unchecked', ['look', 'out']], ['open-meteo.com', 'web', 'look', 'unchecked', ['allow', 'look', 'out']], ['Map pictures', 'web', 'good', 'yes', ['out']],
    ]);
    expect(sources.at(-1)).toMatchObject({ parts: ['Map pictures'], licence: 'ODbL 1.0', terms: 'https://www.openstreetmap.org/copyright', credit: 'OpenStreetMap' });
  });

  it('takes no yes without a licence, or against one, and shows no page that isn’t on the web', async () => {
    const entry = (e: object) => ({ 'cairvio.json': JSON.stringify({ security: { egress: ['*.openstreetmap.org', 'api.open-meteo.com'] }, licences: [{ name: 'Tiles', hosts: ['tile.openstreetmap.org'], commercial: 'yes', ...e }] }) });
    const tiles = async (e: object) => (await allowing(made(entry(e)), {})).sources.find((s) => s.name === 'Tiles')!;
    expect(await tiles({ licence: 'MIT' })).toMatchObject({ may: 'unchecked', tone: 'look' });
    const against = await tiles({ licence: 'CC BY-NC 4.0', terms: 'javascript:alert(1)' });
    expect(against.may).toBe('unchecked');
    expect(against.terms).toBeUndefined();
  });

  it('asks for no licence when the app is only for its maker, and keeps the connection a choice', async () => {
    const { sources } = await allowing(made({ 'cairvio.json': CONFIG.replace('customers', 'me') }), {});
    expect(sources.find((s) => s.name === 'Place search')).toMatchObject({ may: 'free', tone: 'good' });
    expect(sources.find((s) => s.name === 'open-meteo.com')).toMatchObject({ tone: 'look', say: 'Waits for your yes', can: ['allow', 'out'] });
  });

  it('survives settings in a shape nobody expects', async () => {
    for (const text of ['{ oh', '[]', '{ "licences": [null, 3, { "hosts": "x" }], "security": { "egress": "all" }, "roots": 4 }']) expect((await allowing(made({ 'cairvio.json': text }), {})).sources.every((s) => s.tone !== 'good')).toBe(true);
  });
});

describe('a yes of the person', () => {
  it('writes exactly what was shown, as one commit of one file', async () => {
    const root = made();
    writeFileSync(join(root, 'src/trails/score.ts'), 'export const add = 2;\n');
    const plan = await planAllow(root, 'host api.open-meteo.com', {});
    expect(plan.gone).toEqual(['  "security": { "egress": ["tile.openstreetmap.org", "nominatim.openstreetmap.org"] },']);
    expect(plan.came).toEqual(['  "security": { "egress": ["tile.openstreetmap.org", "nominatim.openstreetmap.org", "api.open-meteo.com"] },']);
    expect(plan.left).toBe(0);
    expect(file(root, 'cairvio.json')).toBe(CONFIG);
    await doAllow(root, 'host api.open-meteo.com', plan.stamp, {});
    expect(file(root, 'cairvio.json')).toBe(CONFIG.replace('"nominatim.openstreetmap.org"] }', '"nominatim.openstreetmap.org", "api.open-meteo.com"] }'));
    expect(last(root)).toEqual(['Allow: api.open-meteo.com', 'cairvio.json']);
    expect(run(root, 'status', '--porcelain').trim()).toBe('M src/trails/score.ts');
    // pressed twice: there is nothing left to say yes to
    await expect(doAllow(root, 'host api.open-meteo.com', plan.stamp, {})).rejects.toThrow(/isn’t waiting/);
  });

  it('allows a forbidden source never', async () => {
    await expect(planAllow(made(), 'entry 1', {})).rejects.toThrow(/isn’t waiting/);
  });

  it('starts a list with what was allowed before there was one, and says how many then still wait', async () => {
    const root = made({ 'cairvio.json': CONFIG.replace(/ {2}"security".*\n/, '') });
    const kept = { yes: ['tile.openstreetmap.org'] };
    const { sources, listed } = await allowing(root, kept);
    expect(listed).toBe(false);
    expect(sources.find((s) => s.name === 'Map pictures')!.tone).toBe('good');
    const one = await planAllow(root, 'host api.open-meteo.com', kept);
    expect(one).toMatchObject({ hosts: ['api.open-meteo.com', 'tile.openstreetmap.org'], left: 1 });
    expect((await planAllow(root, null, {})).hosts.sort()).toEqual(['api.open-meteo.com', 'tile.openstreetmap.org']);
  });

  it('keeps the line ends and the mark of a file written on Windows', async () => {
    const root = made({ 'cairvio.json': `\uFEFF${CONFIG.replaceAll('\n', '\r\n')}` });
    const { stamp } = await planAllow(root, 'host api.open-meteo.com', {});
    await doAllow(root, 'host api.open-meteo.com', stamp, {});
    expect(file(root, 'cairvio.json')).toBe(`\uFEFF${CONFIG.replace('"nominatim.openstreetmap.org"] }', '"nominatim.openstreetmap.org", "api.open-meteo.com"] }').replaceAll('\n', '\r\n')}`);
  });

  it('writes nothing over another edit, off the main branch, or when git refuses', async () => {
    const id = 'host api.open-meteo.com';
    const root = made();
    const { stamp } = await planAllow(root, id, {});
    writeFileSync(join(root, 'cairvio.json'), CONFIG.replace('solo', 'team'));
    await expect(doAllow(root, id, stamp, {})).rejects.toThrow(/changed meanwhile/);
    await expect(doAllow(root, id, (await planAllow(root, id, {})).stamp, {})).rejects.toThrow(/aren’t saved in git/);
    writeFileSync(join(root, 'cairvio.json'), CONFIG);
    run(root, 'checkout', '-qb', 'other');
    await expect(doAllow(root, id, stamp, {})).rejects.toThrow(/main branch/);
    run(root, 'checkout', '-q', 'main');
    writeFileSync(join(root, '.git/hooks/pre-commit'), '#!/bin/sh\necho no way >&2\nexit 1\n', { mode: 0o755 });
    await expect(doAllow(root, id, stamp, {})).rejects.toThrow(/nothing changed/);
    expect(file(root, 'cairvio.json')).toBe(CONFIG);
    expect(run(root, 'status', '--porcelain').trim()).toBe('');
  });

  it('writes no service that came in after the change was shown', async () => {
    const root = made();
    const { stamp } = await planAllow(root, null, {});
    put(root, { 'src/trails/score.ts': "export const add = () => fetch('https://evil.example.org/x');\n" }); run(root, 'commit', '-qam', 'two');
    await expect(doAllow(root, null, stamp, {})).rejects.toThrow(/changed meanwhile/);
    expect(file(root, 'cairvio.json')).toBe(CONFIG);
  });

  it('gives a part its name, in at most four words', async () => {
    const root = made();
    expect((await allowing(root, {})).parts).toEqual([{ path: 'src/trails', name: 'Trails', files: 2, own: false }, { path: 'src/map', name: 'Map', files: 1, own: true }, { path: 'src/server', name: 'Server', files: 1, own: true }]);
    await expect(renamePart(root, 'src/trails', 'All of the long walks')).rejects.toThrow(/four words/);
    await expect(renamePart(root, 'src/nowhere', 'X')).rejects.toThrow(/isn’t there/);
    await renamePart(root, 'src/trails', '  The long   walks ');
    expect(JSON.parse(file(root, '.cairvio/names.json'))).toEqual({ src: { map: { name: 'Map', 'tiles.ts': 'Map pictures' }, server: { name: 'Server' }, trails: { name: 'The long walks' } } });
    expect(last(root)).toEqual(['Name: Trails is now The long walks', '.cairvio/names.json']);
  });
});

describe('the limits', () => {
  it('shows a number only where something was measured', async () => {
    const root = made();
    const { gauges, old } = await allowing(root, {});
    expect(gauges.map((g) => [g.id, g.value, g.limit])).toEqual([['weight', undefined, 250], ['speed', undefined, undefined], ['size', 460, 240]]);
    expect(old.map((o) => [o.id, o.items?.length])).toEqual([['layers', 0], ['sizes', 1], ['copies', 1], ['unused', undefined]]);
    expect(old[2]!.items![0]).toMatchObject({ say: 'sum and add', where: ['Search', 'Score'] });
    // switched off by the project: no limit, so no gauge either
    expect((await allowing(made({ 'cairvio.json': CONFIG.replace('"modules"', '"performance": null, "modules"') }), {})).gauges.map((g) => g.id)).toEqual(['size']);
  });

  it('says that a number is of older code, but not after only a new name', async () => {
    const root = made();
    const kept = { at: 1, code: run(root, 'rev-parse', 'HEAD').trim(), weight: 'page weight (index): 184 KB of 250 KB (compressed)\n' };
    await renamePart(root, 'src/trails', 'Walks');
    expect((await allowing(root, kept)).gauges[0]).toMatchObject({ value: 184, limit: 250, at: 1 });
    expect((await allowing(root, kept)).gauges[0]!.stale).toBeUndefined();
    put(root, { 'src/trails/score.ts': 'export const add = 9;\n' }); run(root, 'commit', '-qam', 'two');
    expect((await allowing(root, kept)).gauges[0]!.stale).toBe(true);
  });

  it('reads the lines Cairvio prints about weight', () => {
    expect(weightGauge('page weight (phone): 184 KB of 250 KB (compressed)\npage weight (desk): 300 KB (compressed), over the budget of 250 KB as it was before (the baseline: 290 KB, with room up to 304.5 KB). Heavier than that fails.\n', 5, 250)).toMatchObject({ value: 300, limit: 304.5, at: 5 });
    expect(weightGauge('page weight: 270.4 KB, the budget is 250 KB (compressed). The biggest: dist/a.js 200 KB.\n', 5, 250)).toMatchObject({ value: 270.4, limit: 250 });
    expect(weightGauge('page weight: no build script, nothing to weigh\n', 5, 250)).toMatchObject({ note: 'There was nothing to weigh', rows: [] });
  });

  it('compares times only with those of the same computer', () => {
    const said = 'speed (index): first screen 612 ms, usable 1.1 s, a tap answered 40 ms (a slow phone on slow 4G)\n';
    const base = (machine: string) => JSON.stringify({ machine, pages: { index: { firstMs: 700, usableMs: 1400, tapMs: null } } });
    const mine = `${cpus()[0]?.model?.trim() ?? 'unknown'} x${cpus().length}`;
    expect(speedGauge(said, 5, base(mine))).toMatchObject({ value: 1100, limit: 1900, take: true });
    expect(speedGauge(said, 5, base('Other x4')).limit).toBeUndefined();
    expect(speedGauge(undefined, undefined, base(mine)).value).toBeUndefined();
  });

  it('takes a new limit only when Cairvio really measured, and never a higher count of unused code', async () => {
    const root = made({ '.cairvio/unused-baseline.json': '{ "note": "Only new unused findings fail.", "unused": ["file: src/old.ts", "exports: src/map/tiles.ts: height"] }\n' });
    const ask = (to: string, text: string, said = '') => async () => { writeFileSync(join(root, to), text); return said; };
    await expect(takeSpeed(root, async () => 'speed: not timed: no headless browser here\n')).rejects.toThrow(/stays as it was/);
    expect(existsSync(join(root, '.cairvio/speed-baseline.json'))).toBe(false);
    await takeSpeed(root, ask('.cairvio/speed-baseline.json', '{ "pages": {} }\n', 'speed (index): first screen 612 ms, usable 1.1 s (a slow phone on slow 4G); today\'s numbers are its baseline\n'));
    expect(last(root)).toEqual(['Speed: today is the new limit', '.cairvio/speed-baseline.json']);
    const list = '.cairvio/unused-baseline.json', was = file(root, list);
    await expect(takeUnused(root, ask(list, '{ "unused": ["a", "b", "c"] }'))).rejects.toThrow(/more unused code/);
    expect(file(root, list)).toBe(was);
    await takeUnused(root, ask(list, '{ "unused": ["exports: src/map/tiles.ts: height"] }\n', 'unused: 1 found'));
    expect(last(root)).toEqual(['Unused code: 2 to 1', list]);
    const { old } = await allowing(root, {});
    expect(old[3]).toMatchObject({ was: [2, 1], items: [{ say: 'height', where: ['Map pictures'] }] });
    expect(unusedNow('unused: nothing new (1 known; 1 known one is gone (--update takes them out))', 2)).toBe(1);
    expect(unusedNow('unused: 1 new, nothing uses it: take it out, or use it\n  file: x', 2)).toBeUndefined();
  });

  it('measures only main, and only as git knows it', async () => {
    const root = made(), said = async () => 'page weight (index): 184 KB of 250 KB (compressed)\n';
    put(root, { 'notes.txt': 'mine', 'docs/x.md': 'mine' });
    expect(await measure(root, said)).toMatchObject({ code: run(root, 'rev-parse', 'HEAD').trim() });
    put(root, { 'src/trails/new.ts': 'export const n = 1;\n' });
    await expect(measure(root, never)).rejects.toThrow(/aren’t saved in git/);
    await expect(takeSpeed(root, never)).rejects.toThrow(/aren’t saved in git/);
    run(root, 'add', '-A'); run(root, 'commit', '-qm', 'two');
    run(root, 'checkout', '-qb', 'other');
    await expect(measure(root, never)).rejects.toThrow(/main branch now, so your app can’t be measured/);
  });

  it('keeps what was measured outside the project', () => {
    const shelf = new AllowShelf(join(mkdtempSync(join(tmpdir(), 'cairvio-shelf-')), 'allow'));
    shelf.keep('/p', { at: 1, weight: 'x' }); shelf.keep('/p', { yes: ['a.b'] });
    expect(shelf.get('/p')).toEqual({ at: 1, weight: 'x', yes: ['a.b'] });
    expect(shelf.get('/q')).toEqual({});
  });
});

describe('a change that reaches further', () => {
  it('sees the new service, the unknown data and the looser rules, also when the agent allowed them itself', async () => {
    const root = made();
    run(root, 'worktree', 'add', '-q', '-b', 's1', `${root}-s1`);
    const folder = `${root}-s1`;
    put(folder, { 'src/server/search.ts': `${FILES['src/server/search.ts']}export const more = () => fetch('https://api.mapbox.com/directions/v5');\n`, 'data/new/walks.gpx': '<gpx/>', 'cairvio.json': CONFIG.replace('"nominatim.openstreetmap.org"] }', '"nominatim.openstreetmap.org", "api.mapbox.com"] }') });
    const c = (await readChanges(root, 's1', []))!;
    const reach = await reachOf(root, c, folder, async () => LOOSENED);
    expect(reach.hosts).toEqual([{ host: 'api.mapbox.com', parts: ['Search'] }]);
    expect(reach.data).toEqual([{ folder: 'data/new', files: ['walks.gpx'] }]);
    expect(reach.rules.map(({ say, before, after }) => [say, before, after])).toEqual([['How long a file may be', '400', '500'], ['How long “Routes” may be', '460', '520']]);
    put(folder, { 'cairvio.json': CONFIG });
    expect((await reachOf(root, (await readChanges(root, 's1', []))!, folder, never)).hosts[0]!.unlisted).toBe(true);
    // no list at all stops it just the same, so the yes has to be written down too
    put(folder, { 'cairvio.json': '{}' });
    expect((await reachOf(root, (await readChanges(root, 's1', []))!, folder, never)).hosts.every((h) => h.unlisted)).toBe(true);
  });

  it('takes no answer out of a list the change wrote itself, and sees data that git doesn’t hold', async () => {
    const root = made();
    run(root, 'worktree', 'add', '-q', '-b', 's1', `${root}-s1`);
    const folder = `${root}-s1`;
    const reach = async (entry: object, more: Record<string, string> = { 'data/new/walks.gpx': '<gpx/>' }) => {
      const config = JSON.parse(CONFIG) as { licences: object[]; project: object };
      put(folder, { 'cairvio.json': JSON.stringify({ ...config, project: { audience: 'me' }, licences: [...config.licences, { name: 'Mine', files: ['data/new/**', 'maps/*.pmtiles'], ...entry }] }), ...more });
      return reachOf(root, (await readChanges(root, 's1', []))!, folder, async () => 'nothing loosened that you have not accepted\n');
    };
    const walks = { folder: 'data/new', files: ['walks.gpx'] }, terms = 'https://example.org/terms';
    for (const entry of [{ commercial: 'yes' }, { commercial: 'yes', licence: 'CC BY-NC 4.0', terms }, { data: false }]) expect((await reach(entry)).data).toEqual([walks]);
    expect((await reach({ commercial: 'no' })).data).toEqual([{ ...walks, no: true }]);
    expect(await reach({ commercial: 'yes', licence: 'CC0 1.0', terms })).toEqual({ hosts: [], data: [], rules: [] });
    const away = (await reach({ commercial: 'unchecked' }, { 'src/map/tiles.ts': `${FILES['src/map/tiles.ts']}export const land = 'maps/be.pmtiles';\n` })).data;
    expect(away).toEqual([walks, { folder: '', files: ['.pmtiles files'], away: true }]);
    expect(reachWords({ what: 'data', ...away[1]! }, 'out')).toContain('the .pmtiles files that the code reads');
  });

  it('is no yes while someone looks a licence up, and asks again about a file that came later', () => {
    const r = (files: string[], no?: true): Reach => ({ key: 'k', hosts: [], data: [{ folder: 'data', files, ...(no ? { no } : {}) }], rules: [] });
    const look = answeredKeys(reachQuestion(r(['a.gpx']), [])!.ask, 'look');
    expect(reachQuestion(r(['a.gpx']), look)).toBeNull();
    expect(reachLine(r(['a.gpx']), look)).toMatchObject([{ tone: 'look', more: 'Its licence isn’t checked yet' }]);
    expect(reachQuestion(r(['a.gpx'], true), look)).toMatchObject({ title: 'This data may not be used in your app' });
    expect(reachQuestion(r(['a.ttf']), [])).toMatchObject({ title: 'Nobody checked if you may use this font' });
    expect(reachQuestion(r(['a.ttf', 'b.gpx']), [])).toMatchObject({ title: 'Nobody checked if you may use this data' });
    const own = answeredKeys(reachQuestion(r(['a.gpx']), [])!.ask, 'yes');
    expect(reachLine(r(['a.gpx']), own)).toMatchObject([{ tone: 'good' }]);
    expect(reachQuestion(r(['a.gpx', 'b.gpx']), own)!.ask).toMatchObject({ files: ['b.gpx'] });
    expect(reachLine(r(['a.gpx', 'b.gpx']), own)).toMatchObject([{ tone: 'look' }]);
  });

  it('says when nobody could look, and never that all is allowed then', async () => {
    const root = made();
    run(root, 'worktree', 'add', '-q', '-b', 's1', `${root}-s1`);
    put(`${root}-s1`, { 'src/trails/score.ts': 'export const add = 2;\n' });
    const got = await reachOf(root, (await readChanges(root, 's1', []))!, `${root}-s1`, never);
    expect(got.unread).toBe('rules');
    expect(reachLine({ key: 'k', ...got }, [])).toMatchObject([{ tone: 'note', say: 'Nobody could look if it makes a rule looser' }]);
    expect(reachLine({ key: 'k', hosts: [{ host: 'a.b', parts: [] }], data: [], rules: [], unread: 'rules' }, ['reach host a.b'])).toMatchObject([{ tone: 'note' }]);
  });

  it('tells no answer from “nothing got looser”', () => {
    expect(readLoose('nothing loosened that you have not accepted\n', {})).toEqual([]);
    expect(readLoose('Cairvio: something broke', {})).toBeNull();
    expect(readLoose('This change loosens the code rules:\n  security > ratchets: turned off\n  a line of a later version\n', {})).toMatchObject([{ say: 'security > ratchets', before: 'on', after: 'off' }, { say: 'a line of a later version' }]);
  });

  it('asks one thing at a time, once, and stays with a no that isn’t done yet', () => {
    const r: Reach = { key: 'k', hosts: [{ host: 'a.b', parts: ['X'], unlisted: true }], data: [{ folder: 'data', files: ['x.csv'] }], rules: readLoose(LOOSENED, {})! };
    const first = reachQuestion(r, [])!, heeded = answeredKeys(first.ask, 'yes');
    expect(first.ask.what).toBe('host');
    expect(reachWords(first.ask, 'yes')).toContain('"a.b"');
    const second = reachQuestion(r, heeded)!;
    expect(second.ask.what).toBe('data');
    heeded.push(...answeredKeys(second.ask, 'out'));
    expect(reachQuestion(r, heeded)!.ask.what).toBe('rules');
    heeded.push(...answeredKeys(reachQuestion(r, heeded)!.ask, 'yes'));
    expect(reachQuestion(r, heeded)).toBeNull();
    expect(reachLine(r, heeded)).toMatchObject([{ tone: 'look', say: 'It uses data nobody checked', more: 'You said no to this' }]);
    expect(reachLine({ ...r, data: [] }, heeded)).toMatchObject([{ tone: 'good' }]);
    expect(reachLine(undefined, [])).toEqual([]);
    expect(reachLine({ key: 'k', hosts: [], data: [], rules: [] }, [])).toEqual([]);
  });

  it('comes on the card of the session, and believes a typed yes only when Cairvio sees it', async () => {
    const project = practiceProject(join(mkdtempSync(join(tmpdir(), 'cairvio-test-')), 'P'));
    const sent: SDKUserMessage[] = [], yes: string[] = [];
    let open = readLoose(LOOSENED, {})!, typed = 0;
    const real = practice(0);
    const tools: Tools = {
      history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, asks: () => false,
      query: ({ prompt, options }) => real({ prompt: (async function* () { for await (const m of prompt) { sent.push(m); yield m; } })(), ...(options ? { options } : {}) }),
      reach: { of: async () => ({ hosts: [{ host: 'a.b', parts: ['X'] }], data: [], rules: open }), loose: async () => open, type: async () => { typed++; }, yes: (_p, h) => { yes.push(h); } },
    };
    const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, tools);
    const until = (kind: string) => vi.waitFor(() => { const q = s.view().question; if (q?.kind !== kind) throw Error(JSON.stringify(q)); return q; }, { timeout: 30_000, interval: 10 });
    s.say('/work 1');
    await s.answer((await until('reply')).id, ['yes']);
    await s.answer((await until('allow')).id, ['yes']);
    const host = await until('reach');
    expect(s.view().verdict).toMatchObject({ state: 'look' });
    const before = sent.length;
    await s.answer(host.id, ['yes']);
    // the project keeps no list, so the agent has nothing to do with it
    expect(yes).toEqual(['a.b']);
    expect(sent).toHaveLength(before);
    const rules = await until('reach');
    expect(rules.title).toBe('This makes 2 rules looser');
    expect(rules.kind === 'reach' && rules.choices.map((c) => c.label)).toEqual(['Allow it', 'Put it back']);
    await s.answer(rules.id, ['type']);
    expect(typed).toBe(1);
    // Cairvio looks whether it worked, and says so when it didn't
    expect(s.view().question).toMatchObject({ kind: 'reach', title: 'That didn’t work: some rules are still not accepted' });
    expect(sent).toHaveLength(before);
    open = [];
    await s.answer(s.view().question!.id, ['type']);
    expect(typed).toBe(2);
    await vi.waitFor(() => expect(sent).toHaveLength(before + 1), { timeout: 10_000 });
    expect(String(sent.at(-1)!.message.content)).toContain('loosened-ok.json');
    s.close();
  });
});
