import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Options, SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { Deleting } from '../src/engine/deleting';
import { clearsOut } from '../src/engine/practice-deletes';
import type { Question } from '../src/shared/types';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cairvio practice-deletes '));
  mkdirSync(join(dir, '.git', 'info'), { recursive: true });
  writeFileSync(join(dir, '.git', 'info', 'exclude'), '');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function runExample(decision: 'allow' | 'deny') {
  const asked: Question[] = [];
  const del = new Deleting({
    cwd: () => dir,
    apart: () => false,
    id: () => 'q1',
    ask: async (q) => {
      asked.push(q);
      return decision === 'allow' ? { behavior: 'allow' } : { behavior: 'deny', message: 'The person kept them.' };
    },
  });
  const options: Options = { cwd: dir, hooks: { PreToolUse: [del.hook] } };
  const msg = (content: unknown[]) => ({ type: 'assistant', message: { role: 'assistant', content } } as unknown as SDKMessage);
  const gen = clearsOut(options, msg, {});
  let done = false;
  while (!done) done = Boolean((await gen.next()).done);
  return asked;
}

test('the practice 40-file delete card clearly says it is a practice example and keeps the real safety check', async () => {
  const kept = await runExample('deny');
  expect(kept).toHaveLength(1);
  expect(kept[0]).toMatchObject({ kind: 'allow', title: 'May it delete these 40 files?' });
  const why = kept[0]!.kind === 'allow' ? kept[0]!.why ?? '' : '';
  expect(why).toMatch(/practice example/i);
  expect(why).toMatch(/not in your own project/i);
  // Saying no keeps all 40 files
  expect(existsSync(join(dir, 'tests/old-routes/route-40.json'))).toBe(true);

  const deleted = await runExample('allow');
  expect(deleted).toHaveLength(1);
  expect(existsSync(join(dir, 'tests/old-routes'))).toBe(false);
});
