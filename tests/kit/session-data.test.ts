// What the owner typed in the app during a session never goes away with the session's folder.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { keepData } from '../../payload/workflow/scripts/session-data.mjs';
import { git, makeRepo, run } from './session-repo.ts';

const typed = (dir: string, text: string) => { mkdirSync(join(dir, 'data'), { recursive: true }); writeFileSync(join(dir, 'data', 'house.json'), text); };

test('what was typed while it was built comes along to the project when its folder is removed', () => {
  const r = makeRepo();
  writeFileSync(join(r.main, '.gitignore'), 'node_modules\n.env\nworkflow/specs/\ndata/\n'); git(r.main, 'commit', '-am', 'data stays here'); git(r.main, 'push');
  assert.ok(run(r, 'plants').ok);
  typed(r.wt('plants'), '["Monstera"]');
  const out = run(r, '--remove', 'plants');
  assert.ok(out.ok, out.out);
  assert.match(out.out, /came along/);
  assert.equal(existsSync(r.wt('plants')), false);
  assert.equal(readFileSync(join(r.main, 'data', 'house.json'), 'utf8'), '["Monstera"]');
});

test('data the project has already is never written over, and the other is kept apart', () => {
  const r = makeRepo();
  assert.ok(run(r, 'plants').ok);
  typed(r.main, '["Fern"]'); typed(r.wt('plants'), '["Basil"]');
  assert.match(keepData(r.main, r.wt('plants')), /tell the owner/);
  assert.equal(readFileSync(join(r.main, 'data', 'house.json'), 'utf8'), '["Fern"]');
  const kept = join(r.main, '.git', 'cairvio-data');
  assert.equal(readFileSync(join(kept, readdirSync(kept)[0]!, 'data', 'house.json'), 'utf8'), '["Basil"]');
  typed(r.wt('plants'), '["Fern"]');
  assert.equal(keepData(r.main, r.wt('plants')), '');
});
