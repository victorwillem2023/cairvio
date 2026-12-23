import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error a plain script of Cairvio itself, without types
import { saidInPrompt } from '../../payload/workflow/scripts/owner-words.mjs';
import { drawIt, rulesIn, screensOf } from '../src/engine/alike';
import { splitOf } from '../src/engine/split';
import { begunBy, practiceSuggested } from '../src/engine/suggested';

vi.setConfig({ testTimeout: 60_000 });

type Files = Record<string, string>;
const DAY = 24 * 3600;
/** A project whose commits stand a week apart, the oldest first. */
function repo(...commits: Files[]) {
  const project = mkdtempSync(join(tmpdir(), 'cairvio-suggest-'));
  const git = (at: number, ...a: string[]) => execFileSync('git', a, { cwd: project, encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: `${at} +0000`, GIT_AUTHOR_DATE: `${at} +0000` } }).trim();
  git(0, 'init', '-q', '-b', 'main'); git(0, 'config', 'user.name', 't'); git(0, 'config', 'user.email', 't@t.t');
  commits.forEach((files, i) => {
    for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(project, f)), { recursive: true }); writeFileSync(join(project, f), text); }
    const at = 1_700_000_000 + i * 7 * DAY + project.length;
    git(at, 'add', '-A'); git(at, 'commit', '-qm', `change ${i} ${project.slice(-6)}`);
  });
  return project;
}

const work = (name: string, n = 0) => `export function ${name}(list: number[]) {
  let total = ${n};
  for (const ${name}Value of list) {
    if (${name}Value > 10) total += ${name}Value * 2;
    else if (${name}Value < 0) total -= ${name}Value;
    else total += 1;
  }
  const mean = total / Math.max(1, list.length);
  const spread = list.map((x) => Math.abs(x - mean));
  const widest = Math.max(...spread);
  if (widest > mean) return Math.round(widest);
  return Math.round(mean);
}
`;
const part = (n = 0): Files => ({
  'src/route/find.ts': `import { ${'climb'} } from './climb';\n${work('find', n)}${work('loop', n)}export const all = climb;\n`,
  'src/route/climb.ts': work('climb', 1) + work('quiet', 2) + work('shade', 3), 'src/route/index.ts': "export { find } from './find';\nexport { climb } from './climb';\n" + work('order', 4) + work('near', 5) + work('far', 6) + work('steep', 7),
});
const app = (door = "import { find } from '../route/index';"): Files => ({
  'src/web/list.ts': `${door}\n${Array.from({ length: 9 }, (_, i) => work(`row${i}`, i)).join('')}`, 'src/web/page.ts': Array.from({ length: 9 }, (_, i) => work(`page${i}`, i + 20)).join(''),
});
const tests = { 'tests/route.test.ts': "import { find } from '../src/route/index';\nit('finds', () => find([1]));\n" };
/** The part changes by itself this many times after it was made. */
const alone = (times: number) => Array.from({ length: times }, (_, i) => ({ 'src/route/climb.ts': `${part()['src/route/climb.ts']}// ${i}\n` }));

describe('a part that could leave the app', () => {
  it('is suggested when another project holds the same code and it lives its own life', async () => {
    const project = repo({ ...part(), ...app(), ...tests, 'names.json': '' }, ...alone(8));
    const other = repo({ 'lib/way.ts': part()['src/route/climb.ts']!, 'lib/app.ts': work('other') });
    const [a, ...more] = await splitOf(project, [{ path: other, name: 'Walks' }]);
    expect(more).toEqual([]);
    expect(a).toMatchObject({ id: 'split src/route', do: 'split', apart: { name: 'Route', files: 3, other: 'Walks' }, facts: ['Walks holds 3 pieces of it too', '8 of its 9 changes touched nothing else', 'Has tests of its own', 'Uses nothing of your app'] });
    expect(a!.apart!.door).toBeUndefined();
  });
  it('counts every file a change touched, not only the code', async () => {
    const project = repo({ ...part(), ...app(), ...tests, 'src/app.css': '' }, ...alone(8).map((c, i) => ({ ...c, 'src/app.css': `.a { top: ${i}px }`, 'notes.md': `${i}` })));
    const other = repo({ 'lib/way.ts': part()['src/route/climb.ts']!, 'lib/app.ts': work('other') });
    const [a] = await splitOf(project, [{ path: other, name: 'Walks' }]);
    expect(a?.facts ?? []).not.toContainEqual(expect.stringContaining('touched nothing else'));
  });
  it('says what is in the way: one way in is not too many', async () => {
    const project = repo({ ...part(), ...app(), ...tests, 'src/web/unit.ts': 'export const km = 1000;\n', 'src/route/index.ts': `import { km } from '../web/unit';\nexport const far1 = km;\n${part()['src/route/index.ts']}` }, ...alone(8));
    const other = repo({ 'lib/way.ts': part()['src/route/climb.ts']!, 'lib/app.ts': work('other') });
    const [a] = await splitOf(project, [{ path: other, name: 'Walks' }]);
    expect(a!.apart!.door).toBeUndefined();
    expect(a!.why).toContain('leans on your app a little');
    expect(a!.facts).toContain('Still uses 1 piece of your app');
  });
  it('sees packages of the same repo use each other by name', async () => {
    const own = Object.fromEntries(Object.entries(part()).map(([f, t]) => [f.replace('src/route', 'packages/core/src'), t]));
    own['packages/core/src/index.ts'] = `import { km } from '@acme/util';\nexport const far1 = km;\n${own['packages/core/src/index.ts']}`;
    const project = repo({
      ...own, 'package.json': '{"name":"acme"}', 'packages/core/package.json': '{"name":"@acme/core"}', 'packages/util/package.json': '{"name":"@acme/util"}', 'packages/util/index.ts': 'export const km = 1000;\n',
      ...app("import { find } from '@acme/core';"),
    }, ...Array.from({ length: 8 }, (_, i) => ({ 'packages/core/src/climb.ts': `${own['packages/core/src/climb.ts']}// ${i}\n` })));
    const other = repo({ 'lib/way.ts': part()['src/route/climb.ts']!, 'lib/app.ts': work('other') });
    const [a] = await splitOf(project, [{ path: other, name: 'Walks' }]);
    expect(a!.facts).toContain('Still uses 1 piece of your app');
    expect(a!.apart!.name).toBe('Core');
    expect(a!.spots).toContain(`the other project: ${other}`);
  });

  it('asks for one front door first when the app reaches in everywhere', async () => {
    const project = repo({ ...part(), ...app("import { find } from '../route/find';\nimport { climb } from '../route/climb';\nimport { order } from '../route/index';"), ...tests }, ...alone(8));
    const other = repo({ 'lib/way.ts': part()['src/route/climb.ts']! });
    const [a] = await splitOf(project, [{ path: other, name: 'Walks' }]);
    expect(a).toMatchObject({ do: 'split', apart: { door: true } });
    expect(begunBy(a!)!.title).toBe('One front door: Route');
  });

  it('is only a question about others when no other project needs it', async () => {
    const [a] = await splitOf(repo({ ...part(), ...app(), ...tests }, ...alone(8)));
    expect(a).toMatchObject({ do: 'product', title: 'Route could stand on its own' });
    expect(begunBy(a!)!.words).toContain('Build and change nothing');
    expect(begunBy(a!, true)!.title).toBe('Split off: Route');
  });

  it('stays quiet when a sign to wait is there, or too little is measured', async () => {
    const base = { ...part(), ...app(), ...tests };
    const both = Array.from({ length: 9 }, (_, i) => ({ 'src/route/climb.ts': `${part()['src/route/climb.ts']}// ${i}\n`, 'src/web/page.ts': `${app()['src/web/page.ts']}// ${i}\n` }));
    const other = [{ path: repo({ 'lib/way.ts': part()['src/route/climb.ts']! }), name: 'Walks' }];
    expect(await splitOf(repo(base, ...both), other), 'nearly every feature changes it').toEqual([]);
    expect(await splitOf(repo(base, ...alone(2)), other), 'its shape is younger than a month').toEqual([]);
    expect(await splitOf(repo({ ...part(), ...app() }, ...alone(8))), 'one app, no tests of its own').toEqual([]);
    expect(await splitOf(repo({ 'src/a.ts': work('a') }))).toEqual([]);
  });

  it('never takes a second copy of the same project for another app', async () => {
    const project = repo({ ...part(), ...app() }, ...alone(8));
    const copy = mkdtempSync(join(tmpdir(), 'cairvio-suggest-'));
    execFileSync('git', ['clone', '-q', project, copy]);
    expect(await splitOf(project, [{ path: copy, name: 'The same' }, { path: join(copy, 'gone'), name: 'Gone' }])).toEqual([]);
  });
});

const CSS = `:root { --go: #2f7d4f; }
.save-button { padding: 8px 14px; border-radius: 8px; background: var(--go); color: #fff; font-weight: 600; border: 0; }
.send-button { padding: 8px 14px; border-radius: 12px; background: var(--go); color: #fff; font-weight: 600; border: 0; }
.join-btn { padding: 8px 14px; border-radius: 4px; background: #35895a; color: #fff; font-weight: 600; border: 0; }
@media (max-width: 600px) { .save-button { padding: 2px; } }
`;
const screen = (name: string, inside: string) => `export function ${name}() {\n  return <main>${inside}</main>;\n}\n`;
const press = (n: number) => Array.from({ length: n }, (_, i) => `<button onClick={() => go(${i})}>${i}</button>`).join('');

describe('screens to tidy', () => {
  it('finds the same button made three times, with how each one looks', async () => {
    const project = repo({ 'src/app.css': CSS, 'src/A.tsx': screen('A', '<button className="save-button" onClick={() => a > 1}>Save</button>'), 'src/B.tsx': screen('B', '<button className="send-button">Send</button>'), 'src/C.tsx': screen('C', '<button type="button" className="join-btn">Join</button>') });
    const [a, ...more] = await screensOf(project);
    expect(more).toEqual([]);
    expect(a).toMatchObject({ id: 'alike button', kind: 'alike', title: '3 nearly equal buttons', weight: 3, facts: ['On 3 screens', 'Different corners and colour'] });
    expect(a!.looks).toEqual([{ kind: 'button', on: 'A', draw: { back: '#2f7d4f', ink: '#fff', round: '8px' } }, { kind: 'button', on: 'B', draw: { back: '#2f7d4f', ink: '#fff', round: '12px' } }, { kind: 'button', on: 'C', draw: { back: '#35895a', ink: '#fff', round: '4px' } }]);
    expect(drawIt(a!)).toContain('save-button in src/A.tsx');
  });

  it('reads the look out of class words too', async () => {
    const button = (round: string) => `<button className="${round} px-4 py-2 bg-green-600 text-white font-medium hover:bg-green-700">Go</button>`;
    const [a] = await screensOf(repo({ 'src/A.tsx': screen('A', button('rounded')), 'src/B.tsx': screen('B', button('rounded-lg')), 'src/C.tsx': screen('C', button('rounded-full')) }));
    expect(a).toMatchObject({ title: '3 nearly equal buttons', facts: ['On 3 screens', 'Different corners'] });
    expect(a!.looks!.map((l) => l.draw.round)).toEqual(['4px', '8px', '999px']);
  });

  it('finds one card written as three components', async () => {
    const card = (name: string, title: string) => `export function ${name}({ item, onOpen }) {\n  const open = () => onOpen(item.id);\n  return (\n    <article onClick={open}>\n      <h3>{item.${title}}</h3>\n      <p>{item.words}</p>\n      <span>{item.when.toLocaleDateString()}</span>\n      <footer>{item.people.map((p) => <i key={p}>{p}</i>)}</footer>\n    </article>\n  );\n}\n`;
    const [a] = await screensOf(repo({ 'src/A.tsx': card('RouteCard', 'title'), 'src/B.tsx': card('RaceCard', 'name'), 'src/C.tsx': card('ClubCard', 'label') }));
    expect(a).toMatchObject({ title: '3 nearly equal cards', facts: ['On 3 screens', 'Most of their code is the same'] });
  });

  it('leaves alone what is meant to differ', async () => {
    const colour = (n: string, c: string) => `.${n}-button { padding: 8px; border-radius: 8px; color: #fff; font-weight: 600; background: ${c}; }\n`;
    const use = (n: string, c: string) => screen(n, `<button className="${c}">x</button>`);
    expect(await screensOf(repo({ 'src/a.css': colour('save', '#0a0') + colour('drop', '#a00') + colour('wait', '#aa0'), 'src/A.tsx': use('A', 'save-button'), 'src/B.tsx': use('B', 'drop-button'), 'src/C.tsx': use('C', 'wait-button') })), 'only the colour').toEqual([]);
    expect(await screensOf(repo({ 'src/a.css': CSS, 'src/A.tsx': use('A', 'save-button send-button'), 'src/B.tsx': use('B', 'join-btn save-button') })), 'variants used together').toEqual([]);
    expect(await screensOf(repo({ 'src/a.css': CSS, 'src/A.tsx': use('A', 'save-button'), 'src/B.tsx': use('B', 'save-button') })), 'one look').toEqual([]);
    expect(await screensOf(repo({ 'src/a.ts': work('a') })), 'no screens').toEqual([]);
  });

  it('counts a screen that asks far more than the others, and a list once', async () => {
    const rest = { 'src/B.tsx': screen('B', press(4)), 'src/C.tsx': screen('C', press(6)), 'src/D.tsx': screen('D', press(5)) };
    const [a] = await screensOf(repo({ ...rest, 'src/Account.tsx': screen('Account', `${press(18)}<input /><select /><TextField />`) }));
    expect(a).toMatchObject({ id: 'full src/Account.tsx', title: 'Account is fuller than your other screens', full: { all: 21, fill: 3, usual: 5 } });
    expect(await screensOf(repo({ ...rest, 'src/E.tsx': screen('E', `{all.map((x) => <button key={x}>{x}</button>)}${press(12)}`) }))).toEqual([]);
  });

  it('reads style sheets without tripping over odd ones', () => {
    const long = `.hero { color: red; background: url("data:image/png;base64,${'A'.repeat(400_000)}"); } .plain { color: ${'b'.repeat(400_000)} }`, from = Date.now();
    expect(rulesIn(long).looks.get('hero')!.get('color')).toBe('red');
    expect(Date.now() - from).toBeLessThan(1500);
    const { looks, tokens } = rulesIn('@layer base { .a { color: red; } } .b, .c .d { gap: 1px; & .e { gap: 2px } } @media print { .a { color: blue } } .f { color');
    expect([...looks].map(([k, v]) => [k, Object.fromEntries(v)])).toEqual([['a', { color: 'red' }], ['b', { gap: '1px' }], ['f', {}]]);
    expect(tokens.size).toBe(0);
  });
});

it('says nothing that counts as a yes to a commit or a push', () => {
  for (const a of practiceSuggested()) for (const other of [false, true]) { const said = begunBy(a, other)!; expect(said.title.length).toBeLessThan(80); expect(saidInPrompt(said.words)).toEqual(saidInPrompt('Look at this.')); }
});
