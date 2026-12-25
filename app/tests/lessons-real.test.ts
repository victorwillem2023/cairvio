import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { expect, test } from 'vitest';
import { gameFinder } from '../src/engine/games';
import { learner } from '../src/engine/lessons';
import { steamReviews } from '../src/engine/steam-reviews';

const now = () => new AbortController().signal;
// Steam alone, without Claude: CAIRVIO_STEAM=1 npx vitest run tests/lessons-real.test.ts
test.skipIf(process.env.CAIRVIO_STEAM !== '1')('reads real reviews of a game, good and bad', async () => {
  const r = await steamReviews()(1868140, now());
  console.log(r.total, r.good, r.all.length, r.all.filter((x) => !x.good).slice(0, 3));
  expect(r.total).toBeGreaterThan(1000); expect(r.good).toBeLessThan(r.total);
  expect(r.all.filter((x) => x.good).length).toBeGreaterThan(10); expect(r.all.filter((x) => !x.good).length).toBeGreaterThan(10);
}, 60_000);
// All of it, on the web and with your own Claude: CAIRVIO_REAL=1 npx vitest run tests/lessons-real.test.ts
test.skipIf(process.env.CAIRVIO_REAL !== '1')('finds games that come close, and what their players teach', async () => {
  const at = mkdtempSync(join(tmpdir(), 'cairvio-lessons-')), idea = 'A calm game about a small boat with a lantern, where you fish at night';
  const l = await learner(query, at, steamReviews())(idea, await gameFinder(query, at)({ named: '', idea }, now()), now());
  console.log(JSON.stringify(l, null, 2));
  expect(l.lessons.length).toBeGreaterThan(2);
}, 10 * 60_000);
