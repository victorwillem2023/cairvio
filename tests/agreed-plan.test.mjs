// The plan of work that started from the text box reaches the reviewer, without a card and without a spec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AGREED, agreedPlan } from '../payload/workflow/tools/lib/agreedplan.mjs';
import { reviewContext } from '../payload/workflow/tools/lib/reviewcontext.mjs';
import { reviewInput } from '../payload/workflow/tools/lib/reviewer.mjs';

test('the reviewer reads the plan the person said yes to, also in a look from somewhere else', t => {
  const root = mkdtempSync(join(tmpdir(), 'kit-agreed-')), main = join(root, 'main'), session = join(root, 'session'), show = join(root, 'show');
  const was = process.env.CAIRVIO_SHOW;
  t.after(() => { if (was === undefined) delete process.env.CAIRVIO_SHOW; else process.env.CAIRVIO_SHOW = was; rmSync(root, { recursive: true, force: true, maxRetries: 5 }); });
  mkdirSync(join(main, 'workflow/config'), { recursive: true }); mkdirSync(show);
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  git(main, 'init', '-qb', 'main'); git(main, 'config', 'user.name', 't'); git(main, 'config', 'user.email', 't@t');
  writeFileSync(join(main, 'workflow/config/workflow.json'), '{}'); writeFileSync(join(main, 'a.ts'), 'export const a = 1;\n');
  git(main, 'add', '.'); git(main, 'commit', '-qm', 'one'); git(main, 'worktree', 'add', '-qb', 'untick', session);
  writeFileSync(join(session, 'a.ts'), 'export const a = 2;\n');

  delete process.env.CAIRVIO_SHOW;
  const without = reviewContext(session);
  assert.deepEqual(without.plans, []);
  process.env.CAIRVIO_SHOW = show;
  assert.equal(reviewContext(session).key, without.key, 'a talk without a plan changes nothing');
  writeFileSync(join(show, AGREED), '- Cancel keeps all ticks.\n');
  const ctx = reviewContext(session);
  assert.deepEqual(ctx.plans, ['- Cancel keeps all ticks.']);
  assert.match(reviewInput(session, ctx), /Cancel keeps all ticks/);
  // the gate or a save that the window itself starts knows no folder of the talk
  delete process.env.CAIRVIO_SHOW;
  assert.equal(reviewContext(session).key, ctx.key);
  // a changed plan is another plan, and another branch or the project's own folder keeps none
  writeFileSync(join(show, AGREED), '- Cancel keeps some ticks.\n');
  assert.equal(agreedPlan(session, 'untick', show), '- Cancel keeps some ticks.');
  assert.equal(agreedPlan(session, 'other', ''), '');
  assert.equal(agreedPlan(main, 'main', show), '- Cancel keeps some ticks.');
  assert.equal(agreedPlan(main, 'main', ''), '');
});
