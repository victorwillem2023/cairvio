// The change in text (workflow/tools/picture.mjs --built, lib/changetext.mjs): made from a real diff against main in a throwaway
// project, its files as added, changed, removed and affected, a link a rule forbids with its reason, the review's findings as
// lines worth checking, the builder's brief on top; the plan in the same form; nothing changed, no figure; no page is written
// anywhere, and the hand-over carries the figure.
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { briefOf, changeText, findingWords, findingsOf, ledeOf, looksOf, openingWords, parsePatch, planText, stepsText } from '../../payload/workflow/tools/lib/changetext.mjs';
import { WIDTH } from '../../payload/workflow/tools/lib/textfigure.mjs';
import { flatNames, labelPaths, readNames, sayPath, sortedNamesText, unnamed, usedCodeNames } from '../../payload/workflow/tools/lib/names.mjs';
import { git as sgit, makeRepo, ran, roots, run } from './session-repo';

const made: string[] = [];
// the borrowed packages are let go first, so removing the project never reaches into them
after(() => { for (const d of [...made, ...roots]) { try { unlinkSync(join(d, 'node_modules')); } catch {} rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } });
const WF_TOOLS = existsSync(resolve(import.meta.dirname, '..', 'tools'))
  ? resolve(import.meta.dirname, '..', 'tools')
  : resolve(import.meta.dirname, '../../payload/workflow/tools');
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env: ENV, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const put = (dir: string, f: string, text: string) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); };

/** A project on main (screens, rules, data), and a branch "tidy" that adds, changes and removes a file and breaks a rule. */
function project(): string {
  const dir = mkdtempSync(join(tmpdir(), 'changetext '));
  made.push(dir);
  cpSync(WF_TOOLS, join(dir, 'workflow/tools'), { recursive: true });
  put(dir, 'workflow/config.json', JSON.stringify({ roots: ['src'], tests: 'tests/**/*.test.ts', parts: { 'src/core': 'Prices' },
    boundaries: [{ name: 'core-not-web', from: 'src/core/**', forbid: ['src/web/**'], why: 'The prices never reach into the screens' }] }));
  put(dir, '.gitignore', 'workflow/specs/\nnode_modules\n');
  // the code reader from the kit project's own packages, as a project has it
  if (existsSync(resolve('node_modules/@babel/parser'))) symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), 'junction');
  put(dir, 'src/core/total.ts', 'export const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);\n');
  put(dir, 'src/core/old.ts', 'export const old = 1;\n');
  put(dir, 'src/web/view.ts', 'export const view = 1;\n');
  put(dir, 'src/web/basket.ts', "import { total } from '../core/total';\nexport const shown = total([1]);\n");
  put(dir, 'src/data/store.ts', "import { total } from '../core/total';\nexport const kept = total([2]);\n");
  git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'start');
  git(dir, 'checkout', '-qb', 'tidy');
  put(dir, 'src/core/total.ts', "import { view } from '../web/view';\nexport const total = (xs: number[]) => xs.reduce((a, b) => a + b, view - 1);\n// the deal comes off\n");
  rmSync(join(dir, 'src/core/old.ts'));
  // a repository of its own inside, which git lists as a folder
  mkdirSync(join(dir, 'vendor/lib'), { recursive: true }); git(join(dir, 'vendor/lib'), 'init', '-q'); put(dir, 'vendor/lib/x.ts', 'x\n'); git(join(dir, 'vendor/lib'), 'add', '-A'); git(join(dir, 'vendor/lib'), 'commit', '-qm', 'x');
  put(dir, 'src/core/deal.ts', "export const deal = (n: number) => n - 1;\n");
  return dir;
}
const picture = (dir: string, extra: Record<string, string> = {}, ...a: string[]) => spawnSync(process.execPath, ['workflow/tools/picture.mjs', 'tidy', '--built', ...a], { cwd: dir, env: { ...ENV, ...extra }, encoding: 'utf8' });
/** The figure a command printed, between its two lines; null when it printed none. */
const figureOf = (out: string) => /^figure:\n([\s\S]*?)\nend of figure$/m.exec(out)?.[1] ?? null;
/** The figure read as running text: a sentence wrapped over two lines is one sentence. */
const flat = (out: string) => String(figureOf(out)).replace(/\n/g, ' ');
/** The figure's data (--json): what the figure is drawn from. */
const dataOf = (dir: string, extra: Record<string, string> = {}) => JSON.parse(/^data: (.*)$/m.exec(picture(dir, extra, '--json').stdout)![1]);
/** No page of the kit's is written anywhere: the specs folder holds no .html file. */
const pages = (dir: string) => (existsSync(join(dir, 'workflow/specs')) ? readdirSync(join(dir, 'workflow/specs')).filter((f) => f.endsWith('.html')) : []);
/** A node script that stands in for a program: it writes its arguments to a log and answers as told. */
function stub(dir: string, name: string, body: string): string { const f = join(dir, name + '.cjs'); writeFileSync(f, "const fs=require('fs');fs.appendFileSync(process.env.STUB_LOG,JSON.stringify(process.argv.slice(2))+'\\n');" + body); return f; }
const calls = (log: string) => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as string[]) : []);
const WAY = ['┌─────────┐   ┌────────────┐   ┏━━━━━━━━━┓', '│ Screens ├──►│ Saved data ├──►┃ Prices  ┃', '│         │   │            │   ┃ changed ┃', '└─────────┘   └────────────┘   ┗━━━━━━━━━┛'];

describe('the change in text', () => {
  it('says each file as new, changed or removed under its part, the forbidden link with its reason, the findings in plain words, and writes no page', () => {
    const dir = project();
    put(dir, 'workflow/specs/tidy.review.txt', '1. The total counts the deal twice (src/core/total.ts:2). (missing)\n2. Nothing pins it in a test. (tests)\n');
    // the owner's own git settings never change how the diff is read
    const own = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'diff.noprefix', GIT_CONFIG_VALUE_0: 'true' };
    const r = picture(dir, own);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^verdict: Watch: Prices now reaches the screens, which a rule of the project forbids\nline: Screens → Saved data → \[Prices: total, old, deal\]$/m, 'the verdict and the one line first');
    assert.deepEqual(figureOf(r.stdout)?.split('\n'), ['What tidy changes',
      'This change touches Prices, and leaves the other 2 parts of the app as they were. 3 things are worth', 'checking, listed at the end. The agent wrote no summary, so this was put together from the code', 'alone.',
      '', 'Where it goes', ...WAY,
      '', 'Where in the app', 'Prices', '├─ Prices, file 1  removed', '├─ Prices, file 2  changed', '└─ Prices, file 3  new', 'Unchanged: Saved data and Screens',
      '', 'Worth checking', '! Fault: The total counts the deal twice.', '! No test: Nothing pins it in a test.', '! Breaks a rule: The prices never reach into the screens'], 'a part goes by the project\'s own name; a finding is a plain sentence, without its file and line');
    assert.match(r.stdout, /^end of figure\n  It changes 1 of the app's 3 parts: Prices\.\n  \*\*Breaks a rule:\*\* a link from Prices to the screens\./m, 'the facts under the figure, indented');
    assert.deepEqual(pages(dir), [], 'no page is written');
    // the data the figure is drawn from
    const d = dataOf(dir, own);
    const kind = (p: string) => d.nodes.find((n: { path: string }) => n.path === p)?.kind;
    assert.deepEqual([kind('src/core/deal.ts'), kind('src/core/total.ts'), kind('src/core/old.ts'), kind('src/data/store.ts'), kind('src/web/basket.ts')], ['added', 'changed', 'removed', 'affected', 'affected']);
    assert.equal(d.parts.find((p: { part: string }) => p.part === 'src/core').name, 'Prices');
    assert.deepEqual([d.totals.files, d.totals.added, d.totals.removed], [3, 4, 2]);
    const id = (p: string) => d.nodes.find((n: { path: string }) => n.path === p).id;
    const red = d.links.find((l: { from: string; to: string }) => l.from === id('src/core/total.ts') && l.to === id('src/web/view.ts'));
    assert.equal(red?.bad?.why, 'The prices never reach into the screens');
    assert.equal(d.links.find((l: { from: string }) => l.from === id('src/data/store.ts'))?.bad, null, 'a link no rule forbids is plain');
    // the review's first finding is pinned to its file and line, the second names none and is only listed
    assert.deepEqual(d.findings.map((f: { id: string | null; line: number | null }) => [f.id, f.line]), [[id('src/core/total.ts'), 2], [null, null]]);
    assert.ok(d.nodes.find((n: { path: string }) => n.path === 'src/core/old.ts').lines.length, 'a changed file has its lines');
    assert.ok(d.nodes.find((n: { path: string }) => n.path === 'src/core/total.ts').lines.some((l: string[]) => l[0] === '+' && l[1] === '// the deal comes off'));
    assert.doesNotMatch(picture(dir, own, '--json').stdout, /^figure:/m, '--json prints the data instead of the figure');
  });
  it('says the plan in the same form: its End state, the verdict, each part with its files by the spec\'s words', () => {
    const dir = project();
    put(dir, 'workflow/specs/plan.md', 'End state: the basket and the receipt agree. This spec: is it\n## Beside\n- \x60src/core/total.ts\x60: not this\n## Files That Change (3)\n- \x60core/total.ts\x60: the basket total, counted once\n- \x60src/web/basket.ts\x60 and \x60src/data/store.ts\x60: both read it\n- \x60src/core/fresh.ts\x60: changes\n- \x60src/web/view.ts\x60\n');
    const r = spawnSync(process.execPath, ['workflow/tools/picture.mjs', 'plan'], { cwd: dir, env: ENV, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.deepEqual(figureOf(r.stdout)?.split('\n'), ['The basket and the receipt agree.', 'Fits: It changes Prices, the screens and the saved data, and adds no link between parts',
      '', 'Where it goes', '┏━━━━━━━━━━━━━━━━━━━━━━┓   ┏━━━━━━━━━┓   ┏━━━━━━━━━━━━┓', '┃ Prices: total, fresh ┠──►┃ Screens ┠──►┃ Saved data ┃', '┃       changes        ┃   ┃ changes ┃   ┃  changes   ┃', '┗━━━━━━━━━━━━━━━━━━━━━━┛   ┗━━━━━━━━━┛   ┗━━━━━━━━━━━━┛',
      // a file by the spec's words; "changes" says nothing, so its name; only the file's own line under Files that change, and never a line naming two
      '', 'Where in the app', 'Prices', '├─ The basket total, counted once  changes', '└─ Fresh.ts                        new', 'Screens', '├─ Basket.ts                       changes', '└─ View.ts                         changes', 'Saved data', '└─ Store.ts                        changes',
      '', 'Worth checking', '! Tied together: Prices and the screens need each other']);
    assert.deepEqual(pages(dir), [], 'no page is written');
    const none = spawnSync(process.execPath, ['workflow/tools/picture.mjs', 'plan', '--files', 'docs/A.md'], { cwd: dir, env: ENV, encoding: 'utf8' });
    assert.match(none.stdout, /^figure: none, no part of the app changes$/m, none.stdout + none.stderr);
  });
  it('draws no figure when nothing changed against main, and says so in one line', () => {
    const dir = project();
    git(dir, 'checkout', '-q', '--', '.'); git(dir, 'clean', '-qfd', 'src'); git(dir, 'reset', '-q', '--hard');
    const r = picture(dir);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^figure: none, nothing changed against main yet$/m);
    assert.doesNotMatch(r.stdout, /^end of figure$/m);
  });
  it('leads with the brief as the builder wrote it, says when its lines use code names, and puts the plan beside what was built', () => {
    const dir = project();
    put(dir, 'src/core/deal.ts', '// The deal: three for the price of two (card #4).\nexport const deal = (n: number) => n - 1;\n');
    put(dir, 'workflow/specs/tidy.md', 'End state: the basket and the receipt agree. This spec: is it\n## What the user sees\n- Both say 54. Test: "same total"\n## Files that change\n- `src/core/total.ts`: the total\n');
    put(dir, 'workflow/specs/tidy.review.txt', '1. The total is off (src/core/total.ts:2).\n');
    // without a brief: the plan's end state as the headline, said so, and no sentences from the plan
    put(dir, 'workflow/specs/tidy.brief.txt', '');
    const bare = picture(dir).stdout;
    assert.match(flat(bare), /^The basket and the receipt agree\. This change touches Prices, .* The agent wrote no summary, so this was put together from the plan and the code\./);
    assert.doesNotMatch(String(figureOf(bare)), /What the plan said|Both say 54|What is different/);
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: The receipt shows the basket\'s total.\nCard: The total\nBefore: The receipt said 81.\nNow: It says 54, from dealPrice.\nFiles: deal.ts\n');
    const r = picture(dir);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^brief: names from the code in its lines: dealPrice$/m);
    const fig = String(figureOf(r.stdout)).split('\n');
    assert.equal(fig[0], 'The receipt shows the basket\'s total.');
    assert.ok(fig.includes('Some of the agent\'s lines use names from the code (dealPrice): ask for them in plain words.'), 'the figure says it too');
    assert.deepEqual(fig.slice(fig.indexOf('What is different'), fig.indexOf('Worth checking') - 1), ['What is different', 'The total (not planned): The receipt said 81. → It says 54, from dealPrice.', '(These lines are the agent\'s own words.)'], 'a card whose file the plan did not name says so');
    assert.deepEqual([...fig.slice(fig.indexOf('Where in the app'), fig.indexOf('What is different')), ...fig.slice(fig.indexOf('Worth checking'))], ['Where in the app', 'Prices', '├─ Prices, file 1  removed, not planned', '├─ Prices, file 2  changed', '└─ The total       new, not planned', 'Unchanged: Saved data and Screens',
      '', 'Worth checking', '! Not planned: Prices, file 1 changed, but the plan did not mention it, so check why', '! Not planned: The total changed, but the plan did not mention it, so check why', '! Fault: The total is off.', '! Breaks a rule: The prices never reach into the screens'],
      'an unplanned file is marked under its part and is a line to check, said by the card that names it; a finding is a plain sentence, without its file and line');
    const d = dataOf(dir);
    assert.equal(d.brief.headline, 'The receipt shows the basket\'s total.');
    const deal = d.nodes.find((n: { path: string }) => n.path === 'src/core/deal.ts');
    assert.deepEqual([deal.app, deal.unplanned], [true, true]);
    assert.match(r.stdout, /^brief: src\/core\/deal\.ts was not planned: say why, Why: deal\.ts \| <one line>$/m, 'a file the plan left out asks for its why');
    assert.match(r.stdout, /^brief: no Step: for src\/core\/old\.ts, src\/core\/total\.ts, src\/core\/deal\.ts \(nothing says in words what changed in it\)$/m);
    assert.match(r.stdout, /^ {2}\*\*Not in the plan:\*\* deal\.ts and old\.ts\.$/m);
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: The receipt shows the basket\'s total.\nWhy: nope.ts | nothing\nCard: The total\nNow: It says 54, the receipt for the basket says 81.\nPath: You pay > The deal = deal.ts\nStep: deal.ts\nWhy: deal.ts|the deal sets the price\n');
    const why = picture(dir);
    assert.equal(dataOf(dir).nodes.find((n: { path: string }) => n.path === 'src/core/deal.ts').why, 'the deal sets the price');
    assert.match(flat(why.stdout), /! Not planned: The deal changed, but the plan did not mention it, so check why \(the agent: the deal {1,3}sets the price\)/, 'the builder\'s why beside the line to check');
    assert.ok(String(figureOf(why.stdout)).includes(['Where it goes', '┌─────────┐   ┏━━━━━━━━━━┓', '│ You pay ├──►┃ The deal ┃', '│         │   ┃   new    ┃', '└─────────┘   ┗━━━━━━━━━━┛'].join('\n')), 'the way a request goes as the builder wrote it, a stop on a new file marked');
    assert.match(why.stdout, /^brief: Why: nope\.ts names no figure, and no file the plan left out$/m);
    assert.doesNotMatch(why.stdout, /deal\.ts was not planned/, 'a Why: beside its Step, with no spaces round the bar, is read');
    assert.match(why.stdout, /^brief: Card "The total": 81 is in no value the change moved/m, 'a number past the cut is still checked');
    // a value the change moved is a figure, read from the code; a card's number no value holds and a Name: for nothing are said
    put(dir, 'src/core/deal.ts', '// The deal: three for the price of two (card #4).\n// How many you pay for\nexport const PAID_ITEMS = 2;\nexport const deal = (n: number) => n - 1;\n');
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: The receipt shows the basket\'s total.\nName: PAID_ITEMS | You pay for\nName: GONE_MS | Nothing\nCard: The total\nBefore: The receipt said 81.\nNow: It says 54.\n');
    const figs = picture(dir, {}, '--figures');
    assert.match(figs.stdout, /^figures: PAID_ITEMS \(src\/core\/deal\.ts\): new, 2 · You pay for is now 2$/m);
    assert.match(figs.stdout, /^brief: a figure can say why it changed: Why: PAID_ITEMS \| <one line>$/m, 'a figure with no why asks for one');
    assert.match(figs.stdout, /^brief: Name: GONE_MS names no value the change moved/m);
    assert.match(figs.stdout, /^brief: Card "The total": 81 is in no value the change moved/m);
    assert.ok(String(figureOf(figs.stdout)).includes(['What is different', 'You pay for is now 2', '  2  (new)', '', 'The total: The receipt said 81. → It says 54.', '(Every number here was read from the code. The lines without a figure are the agent\'s own words.)'].join('\n')), 'the title is the sentence for a new value; what was read from the code and what the agent wrote are told apart');
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: The receipt shows the basket\'s total.\nName: PAID_ITEMS | You pay for\nWhy: paid_items | the third one is free\nCard: The total\nBefore: The receipt said 81.\nNow: It says 54.\n');
    const withWhy = picture(dir);
    assert.ok(String(figureOf(withWhy.stdout)).includes('You pay for is now 2\n  2  (new)\n  Why, in the agent\'s words: the third one is free\n'), 'the figure\'s why under it, said to be the agent\'s');
    assert.doesNotMatch(withWhy.stdout, /names no figure|a figure can say why/);
    put(dir, 'src/core/deal.ts', '// The deal: three for the price of two (card #4).\nexport const deal = (n: number) => n - 1;\n');
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: The receipt shows the basket\'s total.\nCard: The total\nBefore: The receipt said 81.\nNow: It says 54, from dealPrice.\nFiles: deal.ts\n');
    picture(dir);
    // the build changed after the brief was written (a round of feedback): the brief is said to be out of date, until it is written again
    put(dir, 'src/core/deal.ts', '// The deal: three for the price of two (card #4).\nexport const deal = (n: number) => n - 2;\n');
    const old = picture(dir);
    assert.match(old.stdout, /^brief: written before the last change to the build: still true\?/m);
    assert.match(flat(old.stdout), /The agent wrote its summary before its last change, so parts of it may be out of date\..*\(These lines are the agent's own words, written before its last change\.\)/);
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: The receipt shows the basket total, less two.\n');
    assert.doesNotMatch(picture(dir).stdout, /still true/);
    // no brief: the plan's end state leads, and the hand-over says the brief is missing
    rmSync(join(dir, 'workflow/specs/tidy.brief.txt'));
    const r2 = picture(dir);
    assert.match(r2.stdout, /^brief: none written: the figure starts from the plan's end state/m);
    assert.equal(String(figureOf(r2.stdout)).split('\n')[0], 'The basket and the receipt agree.');
    assert.equal(dataOf(dir).brief.headline, 'the basket and the receipt agree.');
    assert.deepEqual(pages(dir), [], 'no page is written');
  });
  it('reads each changed file aloud as a step, and says each in words when asked (--words)', { skip: !existsSync(resolve('node_modules/@babel/parser')) && 'no @babel/parser here: npm i -D @babel/parser' }, () => {
    const dir = project();
    const d = dataOf(dir);
    const total = d.steps[d.nodes.find((n: { path: string }) => n.path === 'src/core/total.ts').id];
    assert.equal(total.order.title, 'total');
    assert.deepEqual(total.order.steps.map((s: { st: string }) => s.st), ['changed']);
    assert.equal(d.reader, true);
    const old = d.steps[d.nodes.find((n: { path: string }) => n.path === 'src/core/old.ts').id];
    assert.deepEqual(old.fns.map((f: { st: string }) => f.st), [], 'a removed file with no function lists none');
    // no words written: each file by its changed functions, a removed one said
    assert.deepEqual(figureOf(picture(dir, {}, '--words').stdout)?.split('\n'), ['Prices, file 1  (removed)', '  Removed.', '', 'Prices, file 2  (changed)', '  changed  total', '', 'Prices, file 3  (new)', '  new  deal']);
    // the builder's words for the step, marked from the code step they name
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: The receipt shows the basket total.\n\nPath: You pay > The total is added up = total.ts\n\nStep: total.ts\nTitle: The total is added up\n1: Add up the basket | Before, it left the deal out.\n');
    const st = picture(dir, {}, '--steps');
    assert.equal(st.status, 0, st.stdout + st.stderr);
    assert.match(st.stdout, /^steps: src\/core\/total\.ts \(total\)\n {3}1 changed Gives back the xs: reduce \(view minus 1\)$/m, 'the steps as the code reads them, numbered for the brief');
    assert.ok(String(figureOf(st.stdout)).includes(['Where it goes', '┌─────────┐   ┏━━━━━━━━━━━━━━━━━━━━━━━┓', '│ You pay ├──►┃ The total is added up ┃', '│         │   ┃        changed        ┃', '└─────────┘   ┗━━━━━━━━━━━━━━━━━━━━━━━┛', '', 'Where in the app', 'Prices', '├─ Prices, file 1         removed', '├─ The total is added up  changed'].join('\n')), 'the Step\'s title names its file wherever it is said');
    const d2 = dataOf(dir);
    const t2 = d2.steps[d2.nodes.find((n: { path: string }) => n.path === 'src/core/total.ts').id];
    assert.deepEqual([t2.title, t2.written.rows[0].st, t2.written.rows[0].by], ['The total is added up', 'changed', 'code']);
    assert.deepEqual(d2.path.map((p: { title: string; changed: boolean }) => [p.title, p.changed]), [['You pay', false], ['The total is added up', true]]);
    const words = String(figureOf(picture(dir, {}, '--words').stdout)).split('\n');
    assert.deepEqual(words.slice(words.indexOf('The total is added up  (changed)'), words.indexOf('The total is added up  (changed)') + 2), ['The total is added up  (changed)', '  changed  Add up the basket (before: Before, it left the deal out.)'], 'the builder\'s sentence, marked changed from the code, with what it was before');
    // an unplanned file is said by the job its Step names, not its own opening words
    put(dir, 'src/core/deal.ts', '// The deal: three for the price of two.\nexport const deal = (n: number) => n - 1;\n');
    put(dir, 'workflow/specs/tidy.md', 'End state: x.\n## Files that change\n- `src/core/total.ts`: the total\n');
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: x.\n\nStep: deal.ts\nTitle: Three for the price of two\nnew: The deal is taken off\n');
    assert.ok(String(figureOf(picture(dir).stdout)).split('\n').includes('! Not planned: Three for the price of two changed, but the plan did not mention it, so check why'));
    // one Step for two files doing one job: said once, under the first file; a file with no Step is said
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: The receipt shows the basket total.\n\nStep: total.ts, old.ts, src/core/total.ts\nTitle: The total, and the old one gone\n1: Add up the basket\n');
    const r3 = picture(dir, {}, '--words');
    const d3 = dataOf(dir);
    const id3 = (p: string) => d3.nodes.find((n: { path: string }) => n.path === p).id;
    assert.deepEqual([d3.steps[id3('src/core/old.ts')].sameAs, d3.steps[id3('src/core/old.ts')].title], [id3('src/core/total.ts'), 'The total, and the old one gone']);
    assert.deepEqual(String(figureOf(r3.stdout)).split('\n').filter((l) => /^\S/.test(l)), ['The total, and the old one gone  (changed)', 'The deal  (new, not planned)'], 'two files of one Step are said once');
    assert.match(r3.stdout, /^brief: no Step: for src\/core\/deal\.ts/m);
    assert.doesNotMatch(r3.stdout, /in an earlier Step/, 'one file named twice in one Step is not two Steps');
    // a file whose own steps the code reads and that changed keeps its own Step: the shared one's numbers are not its
    put(dir, 'workflow/specs/tidy.brief.txt', 'Headline: x.\n\nStep: total.ts, deal.ts\n1: Add up the basket\n');
    assert.match(picture(dir).stdout, /deal\.ts has changed steps of its own/);
  });
  it('leads with the card\'s title when no headline was written, says when nothing names the change, and a small card with nothing to look at gets no figure at the hand-over', () => {
    const dir = project();
    const log = join(dir, 'gh.log');
    const gh = stub(dir, 'gh', "process.stdout.write(JSON.stringify({ title: 'Bike rides are planned by our own router', labels: [{ name: 'effort: small' }] }));");
    git(dir, 'config', 'branch.tidy.card', '856');
    const env = { WORKFLOW_GH: gh, STUB_LOG: log };
    const r = picture(dir, env);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^brief: none written: the figure starts from the card's title/m);
    assert.match(flat(r.stdout), /^Bike rides are planned by our own router This change touches Prices, .* put together from the card and the code\./);
    assert.deepEqual(calls(log)[0].slice(0, 3), ['issue', 'view', '856']);
    // a small card with something to look at (a broken rule) keeps its figure at the hand-over; with nothing, none is drawn
    const loud = picture(dir, env, '--handover');
    assert.match(loud.stdout, /^figure:\nBike rides are planned by our own router$/m, 'a broken rule (a Watch verdict) is drawn; a review finding below tests the lines to look at alone');
    put(dir, 'src/core/total.ts', 'export const total = (xs: number[]) => xs.reduce((a, b) => a + b, 1);\n');
    put(dir, 'workflow/specs/tidy.md', 'End state: x.\n## Files that change\n- \x60src/core/total.ts\x60\n- \x60src/core/deal.ts\x60\n- \x60src/core/old.ts\x60\n');
    const quiet = picture(dir, env, '--handover');
    assert.match(quiet.stdout, /^verdict: Fits: .*\n(?:.*\n)*figure: none, a small change with nothing to look at\n {2}It changes 1 of the app's 3 parts: Prices\.\n {2}Built as planned: every file the plan named, and no other\.$/m, quiet.stdout);
    assert.doesNotMatch(quiet.stdout, /^end of figure$/m);
    put(dir, 'workflow/specs/tidy.review.txt', '1. Nothing pins the total in a test. (tests)\n');
    assert.ok(String(figureOf(picture(dir, env, '--handover').stdout)).endsWith('\nWorth checking\n! No test: Nothing pins the total in a test.'), 'a review finding is a line to look at: the figure is drawn');
    rmSync(join(dir, 'workflow/specs/tidy.review.txt'));
    git(dir, 'config', 'branch.tidy.card', '856,857');
    assert.match(picture(dir, env, '--handover').stdout, /^end of figure$/m, 'a session of two cards is never small');
    git(dir, 'config', 'branch.tidy.card', '856');
    assert.match(picture(dir, env).stdout, /^end of figure$/m, 'asked for by hand, it is drawn');
    rmSync(join(dir, 'workflow/specs/tidy.md'));
    git(dir, 'config', '--unset', 'branch.tidy.card');
    assert.match(flat(picture(dir).stdout), /^What tidy changes This change touches Prices, .* put together from the code alone\./);
    assert.deepEqual(pages(dir), [], 'no page is written');
  });
  it('names a file and a part from workflow/names.json, and says which names the figure lacks', () => {
    const dir = project();
    put(dir, 'lib/x.ts', 'export const x = 1;\n');
    put(dir, 'workflow/names.json', JSON.stringify({ 'src/core/total.ts': 'The basket total', 'src/web': 'The shop pages', lib: 'Small helpers', 'src/data/store.ts': 'a name far too long here', 'src/web/view.ts': ' ' }).replace(/^/, String.fromCharCode(0xfeff)));
    const r = picture(dir);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const fig = String(figureOf(r.stdout)).split('\n');
    assert.ok(fig.includes('│ The shop pages ├──►│ Saved data ├──►┃ Prices  ┃'), 'a part goes by its name');
    assert.deepEqual(fig.slice(fig.indexOf('Where in the app') + 1, fig.indexOf('Where in the app') + 6), ['Prices', '├─ Prices, file 1    removed', '├─ The basket total  changed', '└─ Prices, file 2    new', 'Unchanged: Saved data and The shop pages'], 'a file goes by its name; one with no name and no opening words, by its part and a number');
    const d = dataOf(dir);
    const id = (p: string) => d.nodes.find((n: { path: string }) => n.path === p).id;
    assert.equal(d.steps[id('src/core/total.ts')].title, 'The basket total');
    assert.equal(d.appPartNames.find((p: { part: string }) => p.part === 'src/web').name, 'The shop pages');
    assert.equal(d.parts.find((p: { part: string }) => p.part === 'lib')?.name, 'Small helpers', 'a one-folder part goes by its name too');
    assert.match(r.stdout, /^names: "src\/data\/store\.ts": "a name far too long here" has 6 words, at most 4$/m, 'a name too long is said');
    assert.match(d.steps[id('src/core/deal.ts')].title, /^Prices, file \d$/);
    assert.doesNotMatch(r.stdout, /^names: src\/core\/total\.ts /m, 'a named file is not asked for');
    assert.doesNotMatch(r.stdout, /is not JSON/, 'a byte-order mark first is read past');
    assert.match(r.stdout, /^names: "src\/web\/view\.ts": " " is empty$/m, 'an empty name is said, and not used');
    assert.match(r.stdout, /^names: src\/core\/deal\.ts needs a name \(at most four words\) in workflow\/names\.json: the figure says "Prices, file 2"$/m, 'a new file of the app is asked for, so the list grows with the app');
    const bare = picture(project());
    assert.doesNotMatch(bare.stdout, /^names: .*names\.json is not/m, 'no names file is no problem');
  });
  it('lists what the whole app has no name for yet, with a hint from each file\'s opening comment (npm run names)', () => {
    const dir = project();
    put(dir, 'src/web/basket.ts', "// The basket: what you are about to buy. It adds up the prices.\nimport { total } from '../core/total';\nexport const shown = total([1]);\n");
    put(dir, 'tests/basket.test.ts', 'x\n');
    put(dir, 'workflow/names.json', JSON.stringify({ 'src/core/total.ts': 'The basket total', 'src/web': 'The shop pages', 'src/gone.ts': 'Something gone' }));
    const r = spawnSync(process.execPath, ['workflow/tools/names.mjs'], { cwd: dir, env: ENV, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^names: 1 of 5 files and 1 of 3 parts have a name in workflow\/names\.json$/m, r.stdout);
    assert.match(r.stdout, /^missing: src\/core$/m, 'a part without a name, parts first');
    assert.match(r.stdout, /^missing: src\/web\/basket\.ts\tThe basket: what you are about to buy\.$/m, 'a file with the first sentence of its comment');
    assert.doesNotMatch(r.stdout, /tests\/basket|src\/core\/total\.ts/, 'no test, and no file that has a name');
    assert.match(r.stdout, /^names: "src\/gone\.ts" names a file or folder that is gone: take it out$/m);
    assert.match(r.stdout, /^next: add each to workflow\/names\.json/m);
    const j = JSON.parse(spawnSync(process.execPath, ['workflow/tools/names.mjs', '--json'], { cwd: dir, env: ENV, encoding: 'utf8' }).stdout);
    assert.deepEqual([j.files, j.parts, j.missing[0]], [5, 3, { key: 'src/core', kind: 'part', hint: '' }]);
    assert.equal(readFileSync(join(dir, 'workflow/names.json'), 'utf8'), '{\n  "src": {\n    "gone.ts": "Something gone",\n    "core": {\n      "total.ts": "The basket total"\n    },\n    "web": {\n      "name": "The shop pages"\n    }\n  }\n}\n', 'kept in order, nested by folder');
    put(dir, 'workflow/names.json', '{ "src/web": "The shop pages", "src": { "web": { "name": "Shop pages" } } }');
    assert.match(spawnSync(process.execPath, ['workflow/tools/names.mjs'], { cwd: dir, env: ENV, encoding: 'utf8' }).stdout, /^names: workflow\/names\.json left as it is, not put in order: a key is written twice/m, 'never rewritten when a name would be lost');
    assert.equal(readFileSync(join(dir, 'workflow/names.json'), 'utf8'), '{ "src/web": "The shop pages", "src": { "web": { "name": "Shop pages" } } }');
    put(dir, 'workflow/names.json', JSON.stringify({ 'src/core/total.ts': 'The basket total', 'src/web': 'The shop pages' }));
    assert.equal(spawnSync(process.execPath, ['workflow/tools/names.mjs', '--say', 'src/core/total.ts', 'src/web/basket.ts'], { cwd: dir, env: ENV, encoding: 'utf8' }).stdout,
      'src/core/total.ts   The basket total\nsrc/web/basket.ts   no name yet, in The shop pages: add one to workflow/names.json\n');
    // a setting or function many files use, with the comment over it
    put(dir, 'src/core/total.ts', '/** Adds up the prices. Never negative. */\nexport const total = (xs: number[]) => xs.reduce((a, b) => a + b, 0);\n');
    const used = spawnSync(process.execPath, ['workflow/tools/names.mjs', '--used', '2'], { cwd: dir, env: ENV, encoding: 'utf8' }).stdout;
    assert.match(used, /^missing: total \(used in 2 files; src\/core\/total\.ts\)\tAdds up the prices\.$/m, used);
    assert.doesNotMatch(spawnSync(process.execPath, ['workflow/tools/names.mjs'], { cwd: dir, env: ENV, encoding: 'utf8' }).stdout, /^missing: total/m, 'used in fewer than 5 files: not asked for');
  });
  it('keeps the names file by folder and finds the code names many files use', () => {
    assert.equal(sortedNamesText({ isBike: 'Bike rides', 'src/web/b.ts': 'B', 'src/core': 'Rules', 'src/web': 'Screens', 'src/core/a.ts': 'A', lib: 'Helpers', WAIT_MS: 'Pause' }, (k) => k.includes('/') || k === 'lib'),
      '{\n  "lib": {\n    "name": "Helpers"\n  },\n  "src": {\n    "core": {\n      "name": "Rules",\n      "a.ts": "A"\n    },\n    "web": {\n      "name": "Screens",\n      "b.ts": "B"\n    }\n  },\n  "Settings and functions": {\n    "isBike": "Bike rides",\n    "WAIT_MS": "Pause"\n  }\n}\n');
    assert.deepEqual([...readNames('{ "src": { "web": { "name": "Screens", "ui": { "a.ts": "A" } }, "core/b.ts": "B" }, "Settings and functions": { "isBike": "Bike rides" }, "src/c.ts": "C" }').names],
      [['src/web', 'Screens'], ['src/web/ui/a.ts', 'A'], ['src/core/b.ts', 'B'], ['isBike', 'Bike rides'], ['src/c.ts', 'C']], 'nested and flat keys read alike');
    assert.deepEqual(unnamed({ files: ['src/web/ui/deep/a.ts', 'src/web/b.ts'], names: new Map([['src/web/ui', 'Panels']]), partOf: (f) => f.split('/').slice(0, 2).join('/') }).map((m) => m.kind + ' ' + m.key),
      ['part src/web', 'folder src/web/ui/deep', 'file src/web/b.ts', 'file src/web/ui/deep/a.ts'], 'a folder inside a part is asked for too');
    const texts = new Map([['a.ts', 'export const WAIT_MS = 1;\nexport function isBike() {}\nexport const Card = 1;\nexport type T = 1;\n'], ['b.ts', "import { WAIT_MS, isBike as bike, Card } from './a';\n"], ['c.ts', "import { WAIT_MS } from './a';\nimport type { isBike } from './a';\n"]]);
    assert.deepEqual(usedCodeNames(texts, 1), [{ name: 'WAIT_MS', file: 'a.ts', uses: 2 }, { name: 'isBike', file: 'a.ts', uses: 1 }], 'a type import and a Capitalised name do not count');
    assert.deepEqual(usedCodeNames(new Map([['a.ts', 'export const config = 1;\nexport const W = 2;\n'], ['b.ts', 'export const config = 2;\n'], ['c.ts', "import  type { W } from './a'\nimport { config, W } from './a'\n"], ['d.ts', "import { W } from 'some-package';\n"]]), 1),
      [{ name: 'W', file: 'a.ts', uses: 1 }], 'a name two files export, a package import and a spaced import type do not count');
    assert.deepEqual(flatNames(JSON.parse(sortedNamesText({ 'src/v1.2/a.ts': 'A', 'src/v1.2': 'Old' }, (k) => k.includes('/')))), [['src/v1.2', 'Old'], ['src/v1.2/a.ts', 'A']], 'a folder with a dot keeps its name and its files');
    const said = new Map([['src/pipeline/climb/route-up.ts', 'Routing a way up'], ['src/pipeline/climb', 'Planning ways up']]);
    assert.equal(labelPaths('hot: src/pipeline/climb/route-up.ts changed; src/x/y.ts and Routing a way up (src/pipeline/climb/route-up.ts)', said),
      'hot: Routing a way up (src/pipeline/climb/route-up.ts) changed; src/x/y.ts and Routing a way up (src/pipeline/climb/route-up.ts)', 'a named path said by its name first, once');
    assert.deepEqual(planText({ topic: 't', parts: [{ name: 'The route planner', files: [{ title: 'Timing', st: 'new' }, { title: 'Routing a way up', st: 'changed' }] }], untouched: ['Screens'] }),
      ['The plan for t', '', 'Where in the app', 'The route planner', '├─ Timing            new', '└─ Routing a way up  changes', 'Unchanged: Screens'], 'a part with its files under it, each by its name');
    assert.deepEqual([sayPath(said, 'src/pipeline/climb/route-up.ts'), sayPath(said, 'src/pipeline/climb/new.ts')], [{ name: 'Routing a way up', in: 'Planning ways up' }, { name: '', in: 'Planning ways up' }]);
  });
  it('reads a brief and a file\'s opening words by fixed rules', () => {
    const lim = briefOf('Headline: Maps load early.\nCard: How long a route takes to plan now\nBefore: slow\nNow: fast\nWhy: cache.ts | the map is kept so a second ask is quick\nWhy: lone.ts\nPath: You ask > It plans\nStep: a.ts\n1: Reads the map and the bike profile and the turns that are forbidden here | Before, it read only the map\n', null);
    assert.deepEqual([lim.cards[0].title, lim.whys, lim.sections.steps[0].rows[0].t], ['How long a route takes to plan now', [{ file: 'cache.ts', t: 'the map is kept so a second ask is quick' }], 'Reads the map and the bike profile and the turns that are forbidden here'], 'a title over six words, a step over ten: kept whole (never cut); a Why: with no line is not read');
    assert.deepEqual(lim.long.map((l) => l.split(' has ')[0]), ['Card:', 'a step'], 'what is too long is said');
    assert.deepEqual(briefOf('Headline: ' + 'word '.repeat(16) + '\nCard: A\nNow: ' + 'b '.repeat(6) + '\n'.repeat(1) + ('Card: C\nBefore: one two three four five six\nNow: one two three four five six\n').repeat(5), null).long.map((l) => l.split(/ ha(?:s|ve) /)[0]), ['Headline:', 'the cards'], 'a long headline and too many words in all');
    assert.deepEqual(briefOf('Now: It loads early.\nheadline:  Maps load early. \n', '').cards, [{ title: '', before: '', now: 'It loads early.', files: [] }]);
    const none = briefOf(null, 'End state: <the best version>. This spec: is it\n## What the user sees\n- none\n');
    assert.deepEqual([none.headline, none.from], [null, null], 'a line as the template left it says nothing');
    assert.equal(briefOf('Name: PAID_ITEMS | You pay for\n', null).wrote, true, 'a brief of Name: lines only is a brief');
    assert.deepEqual(briefOf('Headline: Uses `x`, WARM_WAIT_MS and warm-map.ts', null).names, ['`x`', 'WARM_WAIT_MS', 'warm-map.ts']);
    assert.equal(openingWords([['+', '#!/usr/bin/env node'], ['+', '/**'], ['+', ' * Loading the map early. Once it stays.'], ['+', ' */']]), 'Loading the map early');
    assert.equal(openingWords([['+', 'import x;'], ['+', '// later']]), '', 'a file that opens with code says nothing');
    assert.equal(openingWords([['-', '//! The old router.']]), 'The old router', 'a removed file is read as it was');
    assert.equal(openingWords([['+', '#map { height: 100% }']]), '', 'a style sheet\'s #id is code, not a comment');
    assert.deepEqual(briefOf('Card: Totals\nNow: 54\nCard:\nNow: works on iPhone, with Node.js\n', null).cards.map((c) => c.now), ['54', 'works on iPhone, with Node.js']);
    assert.deepEqual(briefOf('Headline: Works on your iPhone and macOS, with Node.js', null).names, [], 'product words are no code names');
    assert.equal(briefOf('Card: Totals\nNow: 54\n', 'End state: they agree.').wrote, true, 'cards with no headline are still written');
    assert.equal(openingWords([['+', '// Which phase the facts fit (no I/O here; the script reads them).']]), 'Which phase the facts fit', 'a bracket the sentence leaves open goes');
    assert.equal(openingWords([['+', '// ' + 'x'.repeat(120)]]), '', 'a sentence over 90 characters is left out, never cut');
    assert.deepEqual(findingWords('A ride cached as a walk is still shown (src/data/cache.ts:8). (missing) It keeps the old key.'), { text: 'A ride cached as a walk is still shown.', pill: 'Fault' });
    assert.deepEqual(findingWords('the test buys without a voucher (tests/basket.test.ts). (tests)'), { text: 'The test buys without a voucher.', pill: 'No test' }, 'a finding tagged (tests) is a missing test');
  });
  it('reads a diff and the review\'s findings, and says a big change in a few lines', () => {
    const patch = 'diff --git a/src/a b.ts b/src/a b.ts\nindex 1..2 100644\n--- a/src/a b.ts\n+++ b/src/a b.ts\n@@ -1,2 +1,2 @@\n keep\n-old\n+new\n\\ No newline at end of file\ndiff --git a/logo.png b/logo.png\nBinary files a/logo.png and b/logo.png differ\n';
    assert.deepEqual(parsePatch(patch, ['src/a b.ts', 'logo.png']), { 'src/a b.ts': [[' ', 'keep'], ['-', 'old'], ['+', 'new']], 'logo.png': null });
    assert.deepEqual(findingsOf('> 1. A voucher shows the old total (web/basket.ts:41). (missing)\n>    It adds the prices itself.\n', ['src/web/basket.ts']),
      [{ n: 1, text: 'A voucher shows the old total (web/basket.ts:41). (missing) It adds the prices itself.', path: 'src/web/basket.ts', line: 41 }]);
    const nodes = Array.from({ length: 100 }, (_, i) => ({ id: 'n' + i, path: 'src/core/f' + i + '.ts', part: 'src/core', kind: 'added' as const, app: true, unplanned: i < 7, what: 'File ' + i, added: 30, removed: 0, lines: Array.from({ length: 30 }, (_, k) => ['+', 'line ' + k] as ['+', string]) }));
    const big = changeText({ topic: 'big', nodes, parts: [{ part: 'src/core', name: 'Rules' }, { part: 'src/web', name: 'Screens' }], appPartNames: [{ part: 'src/core', name: 'Rules' }, { part: 'src/web', name: 'Screens' }] });
    assert.deepEqual(big, ['What big changes', 'This change touches Rules, and leaves the other part of the app as it was. One thing is worth', 'checking, listed at the end. The agent wrote no summary, so this was put together from the code', 'alone.',
      '', 'Where in the app', 'Rules', ...[0, 1, 2, 3, 4, 5].map((i) => '├─ File ' + i + '             new, not planned'), '└─ and 94 more files', 'Unchanged: Screens',
      '', 'Worth checking', '! Not planned: 7 files in Rules changed, but the plan did not mention them, so check why'], 'many files: the first six, the rest counted; many unplanned files, one line per part; no line of a diff');
    assert.ok(big.every((l) => [...l].length <= WIDTH));
    // no way through the imports (Rust, say): the parts' line, a part the change touches marked changed
    const parts2 = changeText({ topic: 'rs', nodes: nodes.slice(0, 1), parts: [{ part: 'src/core', name: 'Rules' }], way: [{ title: 'Screens', id: null, changed: false }, { title: 'Our router', id: null, changed: true }] });
    assert.deepEqual(parts2.slice(parts2.indexOf('Where it goes'), parts2.indexOf('Where it goes') + 5), ['Where it goes', '┌─────────┐   ┏━━━━━━━━━━━━┓', '│ Screens ├──►┃ Our router ┃', '│         │   ┃  changed   ┃', '└─────────┘   ┗━━━━━━━━━━━━┛']);
  });
  it('says the opening paragraph in whole sentences, and what needs a look one line each', () => {
    assert.equal(ledeOf({ touched: ['The app\'s rules', 'Screens', 'Our router'], still: 1, looks: 0 }), 'This change touches the app\'s rules, Screens and our router, and leaves the other part of the app as it was. Nothing in it needs a special look.');
    assert.equal(ledeOf({ looks: 1, wrote: true, from: 'card' }), 'One thing is worth checking, listed at the end. The headline is the card\'s title.');
    assert.equal(ledeOf({ looks: 2, stale: true }), '2 things are worth checking, listed at the end. The agent wrote its summary before its last change, so parts of it may be out of date.');
    const d = { topic: 't', parts: [{ part: 'src/core', name: 'Rules' }], findings: [{ n: 1, text: 'the total is off (src/a.ts:2). (tests)', id: 'n0', line: 2 }], links: [{ from: 'n0', to: 'n1', bad: { rule: 'core is pure', why: '' } }],
      nodes: [{ id: 'n0', path: 'src/core/a.ts', part: 'src/core', kind: 'changed' as const, app: true, unplanned: true, what: 'the total', why: 'it had to' }, { id: 'n1', path: 'src/web/b.ts', part: 'src/web', kind: 'affected' as const }],
      steps: { n0: { title: 'the total', moved: [{ from: 'the basket', changed: ['x'] }, { from: 'the receipt', changed: [] }] } } };
    assert.deepEqual(looksOf({ ...d, verdict: { word: 'Watch', text: 'The file a.ts changed 9 times in the last 3 months' } } as never), [
      { pill: 'Not planned', text: 'The total changed, but the plan did not mention it, so check why (the agent: it had to)', id: 'n0' },
      { pill: 'No test', text: 'The total is off.', id: 'n0' },
      { pill: 'Breaks a rule', text: 'Core is pure', id: 'n0' },
      { pill: 'Moved and changed', text: 'The basket moved to The total and changed on the way, so check that was meant', id: 'n0' },
      { pill: 'Often changed', text: 'The total has changed 9 times in 3 months, so check it still does one job', id: 'n0' }], 'each with the file it is about, and no link or colour');
    assert.deepEqual(looksOf({ ...d, findings: [], links: [], steps: {}, nodes: [], verdict: { word: 'Watch', text: 'it starts a new part of the app: the billing folder' } } as never), [{ pill: 'Watch', text: 'It starts a new part of the app: the billing folder', id: null }]);
    assert.deepEqual(planText({ topic: 't', headline: 'the basket agrees.', verdict: { word: 'Watch', text: 'It reaches the screens' }, line: [{ title: 'screens', sub: '', st: 'same' }, { title: 'prices', sub: 'total', st: 'changed' }], looks: [{ pill: 'Often changed', text: 'Total changes a lot' }] }),
      ['The basket agrees.', 'Watch: It reaches the screens', '', 'Where it goes', '┌─────────┐   ┏━━━━━━━━━━━━━━━┓', '│ Screens ├──►┃ Prices: total ┃', '│         │   ┃    changes    ┃', '└─────────┘   ┗━━━━━━━━━━━━━━━┛', '', 'Worth checking', '! Often changed: Total changes a lot']);
    assert.deepEqual(stepsText({ topic: 't', parts: [], nodes: [{ id: 'n0', path: 'src/core/a.ts', part: 'src/core', kind: 'changed' as const, app: true }, { id: 'n1', path: 'src/core/b.ts', part: 'src/core', kind: 'added' as const, app: true }, { id: 'n2', path: 'src/core/c.ts', part: 'src/core', kind: 'changed' as const, app: true }],
      steps: { n0: { title: 'the total', fns: [{ st: 'changed', title: 'Adds up' }, { st: 'moved', title: 'Moved only' }, { st: 'movedChanged', title: 'Rounds' }] }, n1: { title: 'the deal', sameAs: 'n0' }, n2: { title: 'the rest' } } } as never),
      ['The total  (changed)', '  changed  Adds up', '  changed  Rounds (moved here, and changed on the way)', '', 'The rest  (changed)', '  No words written for it.'], 'a file by its changed functions; one said with another is left out; one with nothing, said');
  });
});

describe('the hand-over carries the change in text', () => {
  it('prints the figure for the answer, writes no page, and shows none of the last review\'s findings', () => {
    const r = makeRepo();
    cpSync(WF_TOOLS, join(r.main, 'workflow/tools'), { recursive: true });
    // the real tools bring the real review guard: keep the fixture's stub (tests/review-flow.test.mjs tests the guard)
    writeFileSync(join(r.main, 'workflow/tools/lib/reviewstate.mjs'), 'export function requireReview() {}\n');
    sgit(r.main, 'add', '-A'); sgit(r.main, 'commit', '-qm', 'tools'); sgit(r.main, 'push', '-q');
    ran(r, 'h');
    writeFileSync(join(r.wt('h'), 'h.txt'), 'being built\n');
    // the last review's findings, fixed since: the build handed over again shows none of them
    mkdirSync(join(r.wt('h'), 'workflow/specs'), { recursive: true });
    writeFileSync(join(r.wt('h'), 'workflow/specs/h.review.txt'), '1. The total is wrong (h.txt:1). (missing)\n');
    const h = run(r, '--handover', 'h');
    assert.ok(h.ok, h.out);
    assert.match(h.out, /^figure:\nWhat h changes\n[\s\S]*?^end of figure$/m, h.out);
    assert.doesNotMatch(h.out, /^page:|\.html/m);
    assert.equal(existsSync(join(r.wt('h'), 'workflow/specs/h.review.txt')), false);
    assert.doesNotMatch(h.out, /The total is wrong/);
    for (const d of [join(r.main, 'workflow/specs'), join(r.wt('h'), 'workflow/specs')]) assert.deepEqual(existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.html')) : [], [], 'no page is written');
  });
});
