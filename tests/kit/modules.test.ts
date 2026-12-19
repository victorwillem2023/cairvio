// The module map (workflow/tools/lib/modules.mjs) and its proposals (lib/proposals.mjs): what a file may import, the map's own
// problems, a first map from the code, and the signs that the app outgrows its map. Pure, with in-memory files.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { draftMap, mapProblems, moduleOf, moduleViolations, ownsRatchets, shapeLine, shapeProblems, staleNotes, whereLines, withModuleNote, NOTE_START } from '../../payload/workflow/tools/lib/modules.mjs';
import { countPatterns } from '../../payload/workflow/tools/lib/ratchet.mjs';
import { archHealth, archLine, fitLines, listProposals, proposalText, readProposal, setState } from '../../payload/workflow/tools/lib/proposals.mjs';
import { looserRules } from '../../payload/workflow/tools/lib/loosened.mjs';
import { buildGraph } from '../../payload/workflow/tools/lib/graph.mjs';

const files = new Map(Object.entries({
  'src/core/geo.ts': 'export const d = 1;\n',
  'src/core/weather/index.ts': "export * from './sun';\n",
  'src/core/weather/sun.ts': "import { d } from '../geo';\nexport const sun = d;\n",
  'src/core/today/pick.ts': "import { sun } from '../weather/sun';\nimport { d } from '../geo';\nimport type { Leg } from 'engine/leg';\nexport const p = sun + d;\n",
  'src/core/today/near.ts': "import { sun } from '../weather';\nexport const n = sun;\n",
  'src/plan/run.ts': "import { p } from '../core/today/pick';\nimport { load } from 'engine/load';\nexport const r = p + load;\n",
  'src/main.ts': "import { r } from './plan/run';\nimport { sun } from './core/weather/sun';\nexport { r, sun };\n",
  'tests/a.test.ts': "import { sun } from '../src/core/weather/sun';\n",
}));
const graph = buildGraph(files);
const map = {
  list: [
    { name: 'core', path: 'src/core', tier: 0 },
    { name: 'weather', path: 'src/core/weather', tier: 1, door: 'src/core/weather', uses: ['core'] },
    { name: 'today', path: 'src/core/today', tier: 2, uses: ['core', 'weather'], owns: ['the best start time'] },
    { name: 'plan', path: 'src/plan', tier: 3, uses: ['today'] },
  ],
  packages: [{ name: 'engine', usedBy: [], types: ['today'] }],
  wiring: ['src/main.ts'],
};
const isTest = (f: string) => f.startsWith('tests/');

describe('module map', () => {
  it('puts a file in the module whose path matches it most closely', () => {
    assert.equal(moduleOf('src/core/weather/sun.ts', map.list)?.name, 'weather');
    assert.equal(moduleOf('src/core/geo.ts', map.list)?.name, 'core');
    assert.equal(moduleOf('src/other.ts', map.list), null);
    assert.equal(moduleOf('src/core/x.ts', [...map.list, { name: 'x', path: 'src/core/x.ts' }])?.name, 'x', 'a file named on its own wins over its folder');
  });
  it('fails an import past a door, outside `uses`, or of a package a module may not load; wiring, tests and types-only uses pass', () => {
    const got = moduleViolations(graph, map, { isTest }).map((v) => `${v.why} ${v.file} ${v.target}`).sort();
    assert.deepEqual(got, ['door src/core/today/pick.ts src/core/weather/sun.ts', 'package src/plan/run.ts engine/load']);
    assert.ok(!got.some((l) => l.includes('src/main.ts')), 'wiring may import any module');
    assert.ok(!got.some((l) => l.includes('tests/')), 'tests are not held');
    assert.ok(!got.some((l) => l.includes('engine/leg')), 'today may name the package\'s types');
    assert.ok(!got.some((l) => l.includes('near.ts')), 'through the door is fine');
  });
  it('a package loaded only later (`import()`) is still loaded', () => {
    const g = buildGraph(new Map([...files, ['src/plan/late.ts', "export const l = () => import('engine/late');\n"]]));
    assert.ok(moduleViolations(g, map, { isTest }).some((v) => v.why === 'package' && v.target === 'engine/late'));
  });
  it('a module not in `uses` fails, with the way out in the line', () => {
    const narrow = { ...map, list: map.list.map((m) => (m.name === 'today' ? { ...m, uses: ['weather'] } : m)) };
    const v = moduleViolations(graph, narrow, { isTest }).find((x) => x.why === 'uses');
    assert.equal(v?.file, 'src/core/today/pick.ts');
    assert.equal(v?.to, 'core');
  });
  it('names the problems of the map itself: a loop, a higher tier, an unknown module, a name twice', () => {
    assert.deepEqual(mapProblems(map), []);
    const bad = mapProblems({ list: [
      { name: 'a', path: 'src/a', tier: 0, uses: ['b'] }, { name: 'b', path: 'src/b', tier: 0, uses: ['a'] },
      { name: 'c', path: 'src/c', tier: 0, uses: ['d', 'zz'] }, { name: 'd', path: 'src/d', tier: 1 },
    ] });
    assert.ok(bad.some((l) => l.includes('loop') && l.includes('a') && l.includes('b')));
    assert.ok(bad.some((l) => l.includes('higher tier')));
    assert.ok(bad.some((l) => l.includes('"zz"')));
    assert.deepEqual(mapProblems({ list: [{ name: 'd', path: 'src/d' }, { name: 'd', path: 'src/e' }] }), ['two modules are named "d"']);
  });
  it('draws a first map from the code: each folder, what it imports today, tiers in order', () => {
    const d = draftMap(graph, { roots: ['src'], depth: 2, isTest });
    const by = Object.fromEntries(d.list.map((m) => [m.name, m]));
    assert.deepEqual(by['core/today'].uses, ['core', 'core/weather']);
    assert.ok(by['core/today'].tier > by['core/weather'].tier);
    assert.deepEqual(d.loops, []);
  });
  it('keeps the root in a draft module\'s name when there are several roots', () => {
    const g = buildGraph(new Map([['src/util/a.ts', 'export const a = 1;\n'], ['lib/util/b.ts', 'export const b = 1;\n']]));
    assert.deepEqual(draftMap(g, { roots: ['src', 'lib'] }).list.map((m) => m.name), ['lib/util', 'src/util']);
  });
  it('tells an agent where a file sits and what it may use', () => {
    const lines = whereLines('src/core/today/pick.ts', map);
    assert.match(lines[0], /today, tier 2/);
    assert.match(lines[1], /weather \(through src\/core\/weather\)/);
    assert.match(lines[1], /engine \(types only\)/);
    assert.match(lines[2], /owns the rules: the best start time/);
    assert.match(whereLines('src/main.ts', map)[0], /wiring/);
  });
  it('counts a rule a module owns where it is written again outside the module, and says the rule by name', () => {
    const owned = { list: [...map.list.slice(0, 2), { ...map.list[2], owns: ['plain words only', { rule: 'one sun', patterns: ['sun \\+'] }] }, map.list[3]] };
    const r = ownsRatchets(owned, { within: ['src/**'] });
    assert.equal(r.length, 1, 'a plain text entry is only said');
    assert.deepEqual(countPatterns(new Map([...files, ['src/plan/x.ts', 'const a = sun + 1;\n']]), r), { 'one sun (today)': 1 }, 'today/pick.ts is its own, plan/x.ts is a second copy');
    assert.match(whereLines('src/core/today/pick.ts', owned)[2], /owns the rules: plain words only; one sun/);
    const nested = { list: [{ name: 'core', path: 'src/core', owns: [{ rule: 'one sun', patterns: 'sun \\+' }] }, { name: 'today', path: 'src/core/today' }] };
    const inside = new Map([['src/core/geo.ts', 'sun + 1'], ['src/core/today/x.ts', 'sun + 1']]);
    assert.deepEqual(countPatterns(inside, ownsRatchets(nested, { within: ['src/**'], files: inside.keys() })), { 'one sun (core)': 1 }, 'a module nested inside the owner is not its own; one pattern as a string is read');
  });
  it('a module that gains a use, a package that gains a user or a new wiring file loosens the map', () => {
    const wider = {
      list: map.list.map((m) => (m.name === 'plan' ? { ...m, uses: [...(m.uses ?? []), 'weather'] } : m)),
      packages: [{ name: 'engine', usedBy: ['plan'], types: ['today'] }],
      wiring: [...map.wiring, 'src/server.ts'],
    };
    const lines = looserRules({ modules: map }, { modules: wider }, ['modules']);
    assert.equal(lines.length, 3);
    assert.deepEqual(looserRules({ modules: wider }, { modules: map }, ['modules']), [], 'narrowing is never looser');
  });
});

describe('proposals', () => {
  it('reads back the map, the state and the modules a proposal names', () => {
    const text = proposalText({ number: 7, title: 'weather may read today', day: '2026-12-09', map }).replace('Modules: <the modules this changes, comma separated>', 'Modules: weather, today');
    const p = readProposal('docs/architecture/proposals/007-weather.md', text);
    assert.equal(p.number, 7);
    assert.equal(readProposal('docs/architecture/proposals/1004-x.md', text).number, 1004);
    assert.equal(p.state, 'waiting');
    assert.deepEqual(p.modules, ['weather', 'today']);
    assert.deepEqual(p.map, map);
    const done = readProposal(p.path, setState(text, 'declined 2026-12-10: weather stays below today'));
    assert.equal(done.state, 'declined');
    assert.equal(done.day, '2026-12-10');
  });
  it('lists the proposals in number order and says on /next what waits for the owner', () => {
    const texts: Record<string, string> = {
      'p/002-b.md': proposalText({ number: 2, title: 'b', day: '2026-12-01', map }),
      'p/010-c.md': setState(proposalText({ number: 10, title: 'c', day: '2026-12-01', map }), 'approved 2026-12-02'),
      'p/notes.md': 'x',
    };
    const fs = { existsSync: (d: string) => d === 'p', readdirSync: () => ['010-c.md', 'notes.md', '002-b.md'], readFileSync: (f: string) => texts[f] ?? '' };
    const all = listProposals(fs, 'p');
    assert.deepEqual(all.map((p) => p.number), [2, 10]);
    assert.match(archLine({ map: null, proposals: all, today: '2026-12-09', codeFiles: 0 }) ?? '', /^arch: proposal 2 waits/, 'first map approval is visible even in an empty project');
    assert.match(archLine({ map, proposals: all, today: '2026-12-09' }) ?? '', /^arch: proposal 2 waits/);
    assert.equal(archLine({ map, proposals: all.slice(1), today: '2026-12-09' }), null, 'nothing waits, the map fits');
    assert.match(archLine({ map: null, today: '2026-12-09', codeFiles: 40 }) ?? '', /no module map yet \(40 code files\)/);
    assert.equal(archLine({ map: null, today: '2026-12-09', codeFiles: 5 }), null, 'a small project is not asked');
    assert.equal(archHealth({ map, proposals: all, baseline: { modules: ['a'] } }), '4 modules, 1 imports departing in the baseline, 1 proposal waiting');
  });
  it('says the map is outgrown when it is bent again and again on one module', () => {
    const approved = (n: number, day: string) => ({ path: '', number: n, title: '', state: 'approved' as const, day, modules: ['today'], map: null });
    const ok = fitLines({ map, proposals: [approved(1, '2026-11-01')], baseline: { modules: ['a', 'b'] }, today: '2026-12-09' });
    assert.match(ok.at(-1) ?? '', /still fits/);
    assert.match(ok[2], /^2 imports/);
    const bent = fitLines({ map, proposals: [approved(1, '2026-11-01'), approved(2, '2026-11-20'), approved(3, '2026-12-01')], today: '2026-12-09' });
    assert.match(bent.at(-1) ?? '', /re-architecture round.*today|today.*re-architecture/);
    assert.match(fitLines({ map: null, today: '2026-12-09' })[0], /no module map yet/);
  });
  it('says where the folders differ from the map: a module that is not one folder, a file beside the modules in none', () => {
    const shaped = { list: [
      { name: 'core', path: 'src/core' },
      { name: 'map', path: ['src/a.ts', 'src/b.ts'] },
      { name: 'one', path: 'src/one.ts' },
    ], wiring: ['src/main.ts'] };
    const files = ['src/core/x.ts', 'src/a.ts', 'src/b.ts', 'src/one.ts', 'src/main.ts', 'src/loose.ts', 'src/x.test.ts', 'src/leg_tests.rs', 'src/tests.rs', 'tools/t.mjs'];
    const keys = shapeProblems(shaped, files);
    assert.deepEqual(keys, ['loose|map', 'loose|one', 'stray|src/loose.ts']);
    assert.match(shapeLine('loose|map', shaped), /^map: a module is one folder.*2 paths/);
    assert.match(shapeLine('stray|src/loose.ts', shaped), /^src\/loose\.ts: in no module/);
    assert.deepEqual(shapeProblems({ list: [{ name: 'core', path: 'src/core' }] }, ['src/core/x.ts']), []);
    // a Rust test beside the code may reach any module, as tests do
    const rust = { list: [{ name: 'graph', path: 'engine/src/network', uses: [] }, { name: 'routing', path: 'engine/src/routing', uses: ['graph'] }] };
    const g = buildGraph(new Map([['engine/src/network/cue_tests.rs', 'use crate::routing::leg::Leg;\n'], ['engine/src/routing/leg.rs', 'pub struct Leg;\n'], ['engine/src/network/graph.rs', 'use crate::routing::leg::Leg;\n']]));
    assert.deepEqual(moduleViolations(g, rust).map((v) => v.file), ['engine/src/network/graph.rs']);
  });
  it('writes what the map says into each module folder\'s CLAUDE.md, keeping the owner\'s rules beside it', () => {
    const m2 = { list: [
      { name: 'map', path: 'src/map', tier: 1, door: 'src/map/index.ts', uses: ['basics'], about: 'the squares on the device', owns: [{ rule: 'only the map fetches', patterns: ['fetch\\('] }] },
      { name: 'basics', path: 'src/basics', tier: 0 },
      { name: 'loose', path: ['src/a.ts', 'src/b.ts'] },
    ] };
    const fresh = withModuleNote(null, m2.list[0], m2, 'src/map');
    assert.match(fresh, /^# src\/map: notes/);
    assert.match(fresh, /\*\*Module map\*\* \(tier 1\): the squares on the device/);
    assert.match(fresh, /May use: basics\. Used by: no module\./);
    assert.match(fresh, /Owns: only the map fetches/);
    const mine = '# src/map: notes\r\n\r\n- Rules here: bytes are hostile.\r\n';
    const both = withModuleNote(mine, m2.list[0], m2, 'src/map');
    assert.ok(both.includes('- Rules here: bytes are hostile.') && both.includes(NOTE_START) && both.includes('\r\n'));
    assert.equal(withModuleNote(both, m2.list[0], m2, 'src/map'), both, 'written once, the same again');
    const files: Record<string, string> = { 'src/map/CLAUDE.md': both };
    assert.deepEqual(staleNotes(m2, (f) => files[f] ?? null).map((x) => x.file), ['src/basics/CLAUDE.md'], 'a list of files has no folder note');
    const changed = { list: [{ ...m2.list[0], uses: [] }, m2.list[1]] };
    assert.deepEqual(staleNotes(changed, (f) => files[f] ?? null).map((x) => x.file), ['src/map/CLAUDE.md', 'src/basics/CLAUDE.md']);
  });
});
