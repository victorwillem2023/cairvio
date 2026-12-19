// The trouble spots (picture.mjs --trouble, lib/troublemap.mjs; printed by npm run board -- --show ... --spots): the flagged parts
// said beside the quiet ones, under each the files that keep coming back as bars and the last changes there as a list, a repair
// marked, a subject kept as it is written; a card on a quiet part gets no figure, and no page is written.
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { troubleParts, troubleText } from '../../payload/workflow/tools/lib/troublemap.mjs';

const made: string[] = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const put = (dir: string, f: string, text: string) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); };
const ODD = '<b>50% & more</b>';
const ship = (i: number, files: string[], extra: Record<string, unknown> = {}) => ({ at: new Date(Date.UTC(2026, 10, 1 + i)).toISOString(), topic: 't' + i, cards: [100 + i], subject: 'Ship ' + i, files, areas: ['area: Prices'], type: 'feature', ...extra });


describe('the trouble spots', () => {
  it('finds the flagged parts, by a file or an area, with the files that keep coming back and the last ships there', () => {
    const records = [
      ...Array.from({ length: 6 }, (_, i) => ship(i, ['src/core/total.ts', 'src/core/total.test.ts', 'docs/PRICES.md'])),
      ship(6, ['src/core/total.ts', 'src/core/tax.ts'], { type: 'bug', subject: 'Total fixed ' + ODD }),
      ship(7, ['src/web/view.ts'], { areas: ['area: Screens'] }),
    ];
    const parts = troubleParts({ records, files: ['src/core/total.ts'], areas: ['Screens'] });
    assert.deepEqual(parts.map((p) => p.part), ['src/core', 'src/web']);
    assert.deepEqual(parts[0].files, [{ file: 'src/core/total.ts', ships: 7, back: 1 }], 'a test or a doc never counts; a file once is no pattern');
    assert.deepEqual(parts[0].ships.map((s) => s.tag), ['#106', '#105', '#104', '#103'], 'the last ships, newest first');
    assert.equal(parts[1].files.length, 0);
    const why = 'code: #7 is likely to change src/core/total.ts, which changed in 7 of the last 8 ships and was repaired right after one of them: plan for a step back before building on it';
    assert.deepEqual(troubleText({ card: { number: 7, title: 'Tax ' + ODD }, why: [why], parts, names: { 'src/core': 'Prices' }, titles: { 'src/core/total.ts': 'the basket total' }, all: ['src/core', 'src/web', 'src/data', 'src/server'] }), [
      '#7 Tax <b>50% & more</b>: this card lands on 2 parts where the code keeps changing', '(read from the records of what shipped; the other 2 parts of the app are quiet)',
      // a part by the project's name, a file by its plain title, as a bar; the last changes as a list, a repair marked, a subject as written
      '', 'Prices: files that keep coming back, of the last 8 changes', '  The basket total  ████████████████████████  7 changes  1 repair right after', '  The last changes there', '  2026-11-07  Total fixed <b>50% & more</b>  a repair', '  2026-11-06  Ship 5', '  2026-11-05  Ship 4', '  2026-11-04  Ship 3',
      '', 'Screens: files that keep coming back, of the last 8 changes', '  No file stands out: the changes spread over the part.', '  The last changes there', '  2026-11-08  Ship 7',
      '', 'Why the board flagged it', '- code: #7 is likely to change src/core/total.ts, which changed in 7 of the last 8 ships and was', '  repaired right after one of them: plan for a step back before building on it']);
    assert.deepEqual(troubleText({ parts: [{ part: 'src', of: 2, files: [{ file: 'src/.htaccess', ships: 2, back: 0 }, { file: 'src/old-map.ts', ships: 2, back: 2 }], ships: [{ at: '2026-11-01', tag: '#1', subject: 'Add test fixtures' }, { at: '2026-10-30', tag: '#9', subject: '' }] }], all: ['src', 'lib'] }), [
      'this card lands where the code keeps changing', '(read from the records of what shipped; the other part of the app is quiet)',
      '', 'src: files that keep coming back, of the last 2 changes', '  .htaccess  ████████████████████████  2 changes', '  Old-map    ████████████████████████  2 changes  2 repairs right after', '  The last changes there', '  2026-11-01  Add test fixtures', '  2026-10-30  #9'],
      'a dot file keeps its name, another loses its ending; fixtures are no repair; a change with no subject goes by its card');
  });

  it('is printed by npm run board -- --show for a card the records flag, and not for a card on a quiet part', () => {
    const dir = mkdtempSync(join(tmpdir(), 'trouble '));
    made.push(dir);
    const wfTools = existsSync(resolve(import.meta.dirname, '..', 'tools'))
    ? resolve(import.meta.dirname, '..', 'tools')
    : resolve(import.meta.dirname, '../../payload/workflow/tools');
  cpSync(wfTools, join(dir, 'workflow/tools'), { recursive: true });
    put(dir, 'workflow/config.json', JSON.stringify({ roots: ['src'], tests: 'tests/**/*.test.ts', board: { repo: 'me/app', project: 1, owner: 'me', columns: ['Backlog', 'Ready', 'In progress', 'Done'], labels: { areas: ['area: Prices'] } } }));
    put(dir, '.gitignore', 'workflow/specs/\n');
    put(dir, 'src/core/total.ts', "import { view } from '../web/view';\nexport const total = view;\n");
    put(dir, 'src/web/view.ts', 'export const view = 1;\n');
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir, env: ENV });
    execFileSync('git', ['add', '-A'], { cwd: dir, env: ENV }); execFileSync('git', ['commit', '-qm', 'start'], { cwd: dir, env: ENV });
    // src/core/total.ts changed in 8 of the last ships: it keeps coming back
    writeFileSync(join(dir, '.git', 'workflow-shipped.jsonl'), Array.from({ length: 8 }, (_, i) => JSON.stringify(ship(i, ['src/core/total.ts']))).join('\n') + '\n');
    const card = (n: number, title: string) => JSON.stringify({ number: n, title, body: '', state: 'OPEN', url: 'https://github.com/me/app/issues/' + n, labels: [], projectItems: [{ status: { name: 'Backlog' } }] });
    const gh = join(dir, 'gh.cjs');
    writeFileSync(gh, "const a=process.argv.slice(2);const c={'7':" + JSON.stringify(card(7, 'The total rounds src/core/total.ts down')) + ",'8':" + JSON.stringify(card(8, 'A new colour for the header')) + "};console.log(a[0]==='issue'&&a[1]==='view'?c[a[2]]:'[]')");
    const show = (n: number, ...more: string[]) => spawnSync(process.execPath, ['workflow/tools/board.mjs', '--show', String(n), ...more], { cwd: dir, env: { ...ENV, WORKFLOW_GH: gh }, encoding: 'utf8' });
    const quiet = show(8, '--spots');
    assert.equal(quiet.status, 0, quiet.stdout + quiet.stderr);
    assert.doesNotMatch(quiet.stdout, /^figure:/m, 'a card on a quiet part gets no figure');
    const read = show(7);
    assert.match(read.stdout, /^code: #7/m);
    assert.doesNotMatch(read.stdout, /^figure:/m, 'a card read for its text, without --spots, gets no figure');
    const r = show(7, '--spots');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^code: #7 is likely to change src\/core\/total\.ts/m);
    const fig = /^figure:\n([\s\S]*?)\nend of figure$/m.exec(r.stdout)?.[1].split('\n');
    assert.ok(fig, r.stdout);
    assert.deepEqual(fig.slice(0, 6), ['#7 The total rounds src/core/total.ts down: this card lands where the code keeps changing', '(read from the records of what shipped; the other part of the app is quiet)',
      '', 'The app\'s rules: files that keep coming back, of the last 8 changes', '  Total  ████████████████████████  8 changes', '  The last changes there'], 'the flagged part beside the quiet one; a file that keeps coming back as a bar, by its name without the .ts');
    assert.deepEqual(fig.slice(6, 10), ['  2026-11-08  Ship 7', '  2026-11-07  Ship 6', '  2026-11-06  Ship 5', '  2026-11-05  Ship 4'], 'the last changes there, newest first');
    assert.match(fig.slice(10).join('\n'), /^\nWhy the board flagged it\n- code: #7 is likely to change src\/core\/total\.ts/);
    assert.equal(show(7, '--spots').stdout, r.stdout, 'asked again, the same figure again');
    assert.deepEqual(existsSync(join(dir, 'workflow/specs')) ? readdirSync(join(dir, 'workflow/specs')) : [], [], 'no page is written');
    // the tool itself: a part no record names has no figure, and says so in one line
    const tool = (json: string) => spawnSync(process.execPath, ['workflow/tools/picture.mjs', '--trouble', json], { cwd: dir, env: ENV, encoding: 'utf8' });
    assert.equal(tool(JSON.stringify({ card: { number: 8, title: 'x' }, files: [], areas: ['area: Nowhere'] })).stdout, 'figure: none, no shipped record says which part of the code that is\n');
    const bad = tool('{not json');
    assert.deepEqual([bad.status, bad.stdout], [1, 'picture: --trouble takes { card, why, files, areas } as JSON\n']);
    assert.equal(troubleParts({ records: [], files: ['Makefile'] })[0].part, '.', 'a file with no folder is still a file, in the top folder');
  });
});
