import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { readChanges } from '../src/engine/changes';
import { weighed } from '../src/engine/grow';
import { practice, practiceKit, practiceProject, practiceSignIn } from '../src/engine/practice';
import { Session } from '../src/engine/session';

it('runs the final check beside the hand-over: once, after the pages were timed, and not for work that isn’t handed over', async () => {
  const project = practiceProject(join(mkdtempSync(join(tmpdir(), 'cairvio-test-')), 'P')), ask = practiceKit(0), ahead: string[] = [];
  let release: () => void = () => undefined, timing = false;
  const s = new Session({ id: 's', project, title: 'Five routes', card: 1, state: 'quiet', stages: [], updated: 0 }, {
    history: async () => [], signIn: practiceSignIn, changed: () => {}, look: readChanges, asks: () => false, query: practice(0),
    weigh: async (p, c) => { const e = await weighed(p, c, p, ask); return e && { ...e, proof: { untested: false, early: false, timed: ['speed'] } }; },
    pace: async () => { timing = true; await new Promise<void>((r) => { release = r; }); timing = false; return null; },
    ahead: async (_, c) => { ahead.push(`${c.topic} ${timing}`); },
  });
  const until = (kind: string) => vi.waitFor(() => { if (s.view().question?.kind !== kind) throw Error(kind); }, { timeout: 30_000, interval: 10 });
  s.say('/work 1');
  await until('reply');
  expect(ahead).toEqual([]);
  await s.answer(s.view().question!.id, ['yes']);
  await until('allow'); await s.answer(s.view().question!.id, ['yes']);
  await vi.waitFor(() => expect(timing).toBe(true), { timeout: 30_000 });
  // a check beside it would make the pages look slow
  expect(ahead).toEqual([]);
  release();
  await vi.waitFor(() => expect(ahead).toHaveLength(1), { timeout: 30_000 });
  expect(ahead[0]).toMatch(/ false$/);
  await new Promise((done) => setTimeout(done, 300));
  expect(ahead).toHaveLength(1);
  s.close();
});
