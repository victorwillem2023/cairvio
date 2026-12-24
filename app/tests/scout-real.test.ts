import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { query } from '@anthropic-ai/claude-agent-sdk';
import { expect, test } from 'vitest';
import { scout } from '../src/engine/scout';

// One real check, on the web and with your own Claude: CAIRVIO_REAL=1 npx vitest run tests/scout-real.test.ts
test.skipIf(process.env.CAIRVIO_REAL !== '1')('finds real things that come close, each with a page that came by', async () => {
  const f = await scout(query, mkdtempSync(join(tmpdir(), 'cairvio-scout-')))({ idea: 'A card game where the cards are places in your own town, and a route planner finds the walk between them', goal: 'known', made: [{ name: 'Route engine', does: 'Finds good walking loops on a real map' }] }, () => undefined, new AbortController().signal);
  console.log(JSON.stringify(f, null, 2));
  expect(f.took.searches).toBeGreaterThan(2);
  expect(f.took.pages).toBeGreaterThan(0);
  expect(f.rivals.length).toBeGreaterThan(0);
  expect(f.twists.length).toBeGreaterThan(0);
}, 15 * 60_000);
