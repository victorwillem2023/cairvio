import { query } from '@anthropic-ai/claude-agent-sdk';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { freeTools } from '../../src/free-tools.mjs';
import { candidatesOf, judge, soundsLikeGame } from '../src/engine/fitting';
import type { OneShot } from '../src/engine/reader';
import type { FreeTool } from '../src/shared/types';
import { EXAMPLES } from './fitting-examples';
import { STORY } from './fitting-story';

// The example projects with the Claude of whoever runs it, before a new version goes out: CAIRVIO_REAL=1 npx vitest run tests/fitting-real.test.ts
// It uses a little of their plan, so it never runs by itself.
describe.skipIf(process.env.CAIRVIO_REAL !== '1')('example projects, read by a real Claude', { timeout: 180_000 }, () => {
  const free = [STORY, ...(freeTools({ copyOf: () => '/nothing/here', oursOf: () => false }) as FreeTool[])], read = judge(query as OneShot), dir = mkdtempSync(join(tmpdir(), 'cairvio fitting '));
  for (const e of EXAMPLES) it(e.name, async () => {
    const work = { about: e.about ?? '', files: e.files ?? [], game: e.game ?? soundsLikeGame(`${e.about ?? ''} ${e.text}`), text: e.text }, found = candidatesOf([], free, work, []);
    const pick = found.length ? await read(dir, work, e.moment, found) : null;
    if (e.must) expect(pick?.name).toBe(e.must);
    if (e.not === 'all') expect(pick).toBeNull(); else if (pick) expect(e.not ?? []).not.toContain(pick.name);
  });
});
