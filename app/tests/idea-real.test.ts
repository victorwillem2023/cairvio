import { query } from '@anthropic-ai/claude-agent-sdk';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hearing } from '../src/engine/idea';
import type { OneShot } from '../src/engine/reader';
import { small } from '../src/engine/small';
import { isGameIdea } from '../src/shared/starting';
import { IDEAS, type Example } from './idea-set';

// The set of ideas with the Claude of whoever runs it, before a new version goes out: CAIRVIO_REAL=1 npx vitest run tests/idea-real.test.ts
// It uses a little of their plan, so it never runs by itself. What came back stands in a file, with the seconds and the cost as if paid per use.
describe.skipIf(process.env.CAIRVIO_REAL !== '1')('ideas, read by a real Claude', { timeout: 600_000 }, () => {
  it('knows what they are', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cairvio ideas ')), rows: Record<string, unknown>[] = [], todo = [...IDEAS];
    const one = async (e: Example) => {
      let cost = 0;
      const counted = ((p: Parameters<OneShot>[0]) => (async function* () { for await (const m of (query as OneShot)(p)) { if (m.type === 'result') cost = m.total_cost_usd; yield m; } })()) as OneShot;
      const at = Date.now(), h = await hearing(small(counted, dir))(e.idea);
      const wrong = !h ? ['no answer'] : [
        ...(e.is.split(' or ').includes(h.kind) ? [] : [`kind ${h.kind}`]), ...(e.engine ? (h.engine?.toLowerCase().startsWith(e.engine.toLowerCase()) ? [] : [`engine ${h.engine}`]) : h.engine ? [`engine ${h.engine}`] : []),
        ...(e.mixed && !h.mixed ? ['not mixed'] : []), ...Object.entries(e.told ?? {}).flatMap(([q, a]) => (h.told[q as 'who'] === a ? [] : [`${q} ${h.told[q as 'who']}`])),
      ];
      rows.push({ ...e, seconds: (Date.now() - at) / 1000, cost, wrong, words: isGameIdea(e.idea) ? 'game' : 'app', heard: h });
    };
    await Promise.all([1, 2, 3, 4].map(async () => { for (let e = todo.shift(); e; e = todo.shift()) await one(e); }));
    const file = process.env.CAIRVIO_IDEAS_OUT ?? join(dir, 'ideas.json'), secs = rows.map((r) => r.seconds as number).sort((a, b) => a - b);
    writeFileSync(file, JSON.stringify(rows, null, 2));
    console.log(`${file}\nright: ${rows.filter((r) => !(r.wrong as string[]).length).length} of ${rows.length}; half within ${secs[secs.length >> 1]!.toFixed(1)} s, slowest ${secs.at(-1)!.toFixed(1)} s, $${(rows.reduce((n, r) => n + (r.cost as number), 0) / rows.length).toFixed(4)} each\n${rows.filter((r) => (r.wrong as string[]).length).map((r) => `- ${r.idea as string}: ${(r.wrong as string[]).join(', ')}`).join('\n')}`);
    // a game or an app is what everything else hangs on
    expect(rows.filter((r) => (r.wrong as string[]).some((w) => w.startsWith('kind') || w === 'no answer')).length).toBeLessThanOrEqual(Math.floor(rows.length / 10));
  });
});
