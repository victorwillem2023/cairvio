// A figure goes to Cairvio's window when a session names its folder (lib/inwindow.mjs), and stays text in a terminal: the picture of a
// plan from a real project, and the board only when the answer shows it (--draw).
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const made: string[] = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const OWN = resolve(import.meta.dirname, '..', 'tools'), WF_TOOLS = existsSync(OWN) ? OWN : resolve(import.meta.dirname, '../../payload/workflow/tools');
const fresh = () => { const d = mkdtempSync(join(tmpdir(), 'inwindow ')); made.push(d); return d; };

describe('a figure in the window', () => {
  it('leaves the picture of a plan there, and prints the text without a window', () => {
    const dir = fresh(), show = fresh(), put = (f: string, t: string) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), t); };
    cpSync(WF_TOOLS, join(dir, 'workflow/tools'), { recursive: true });
    put('workflow/config.json', JSON.stringify({ roots: ['src'], parts: { 'src/core': 'Prices' } }));
    put('src/core/total.ts', 'export const total = 1;\n'); put('src/web/view.ts', "import { total } from '../core/total';\nexport const view = total;\n");
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, stdio: 'ignore' });
    git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'start');
    const draw = (CAIRVIO_SHOW: string) => spawnSync(process.execPath, ['workflow/tools/picture.mjs', 'plan', '--files', 'src/core/total.ts'], { cwd: dir, encoding: 'utf8', env: { ...process.env, CAIRVIO_SHOW } });
    const shown = draw(show);
    assert.equal(shown.status, 0, shown.stderr);
    assert.match(shown.stdout, /^figure: the window draws it/m);
    assert.doesNotMatch(shown.stdout, /end of figure/);
    assert.deepEqual(readdirSync(show), ['figure-change-plan.json']);
    const data = JSON.parse(readFileSync(join(show, 'figure-change-plan.json'), 'utf8'));
    assert.equal(data.parts[0].name, 'Prices');
    assert.equal(data.parts[0].files[0].st, 'changed');
    assert.equal(data.untouched.length, 1);
    // the same once it is built, and where the code keeps changing
    put('src/core/total.ts', 'export const total = 2;\n'); put('src/core/vat.ts', 'export const vat = 21;\n');
    const run = (...a: string[]) => spawnSync(process.execPath, ['workflow/tools/picture.mjs', ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, CAIRVIO_SHOW: show } });
    git('checkout', '-qb', 'card'); git('add', '-A'); git('commit', '-qm', 'fix: the total is right again');
    const made = run('total', '--built'); assert.equal(made.status, 0, made.stderr); assert.match(made.stdout, /^figure: the window draws it/m);
    const built = JSON.parse(readFileSync(join(show, 'figure-change-total.json'), 'utf8'));
    assert.equal(built.built, true);
    assert.deepEqual(built.parts.find((p: { name: string }) => p.name === 'Prices').files.map((f: { st: string }) => f.st).sort(), ['changed', 'new']);
    const often = run('--trouble', JSON.stringify({ card: null, why: ['It keeps coming back'], files: ['src/core/total.ts'], areas: [] }));
    assert.equal(often.status, 0, often.stderr); assert.match(often.stdout, /^figure: the window draws it/m);
    const trouble = JSON.parse(readFileSync(join(show, 'figure-trouble.json'), 'utf8'));
    assert.deepEqual([trouble.why, trouble.parts[0].name, trouble.quiet.length], [['It keeps coming back'], 'Prices', 1]);
    for (const none of ['', join(show, 'gone')]) assert.match(draw(none).stdout, /^figure:\n[\s\S]*Prices[\s\S]*^end of figure$/m);
  });
});
