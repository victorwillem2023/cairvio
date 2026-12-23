import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Films, NO_FILM } from '../src/engine/film';
import { practice, practiceSignIn } from '../src/engine/practice';
import { promised } from '../src/engine/promises';
import { Session } from '../src/engine/session';
import type { Changes, TryRun, TryTest } from '../src/shared/types';

const GOOD: TryRun = { state: 'good', steps: 2 };
const place = () => mkdtempSync(join(tmpdir(), 'cairvio-film-'));
const said = (all: (Buffer | null)[]) => all.map((b) => b && b.toString());

describe('the film of a test', () => {
  it('finds its own pictures, and the new one takes the place of the older ones', async () => {
    const at = place(), films = new Films(at);
    // from before: one under the name of the test, and one that never got there
    for (const old of ['film-a-1', 'film-a-1-next', 'film-a-10']) { mkdirSync(join(at, old)); writeFileSync(join(at, old, '0.jpg'), 'old'); }
    expect(said(await films.read('film-a-1', { state: 'bad', steps: 1 }))).toEqual(['old']);
    const film = await films.start('film-a-1');
    await film.shot(0, Buffer.from('one')); await film.shot(1, Buffer.from('two'));
    const run = film.seen(GOOD);
    expect(run).toMatchObject(GOOD);
    await film.end(true);
    expect(said(await films.read('film-a-1', run))).toEqual(['one', 'two']);
    expect(readdirSync(at).sort()).toEqual([run.film, 'film-a-10'].sort());
  });
  it('leaves the older one alone when the new one has nothing to say', async () => {
    const at = place(), films = new Films(at);
    const first = await films.start('film-a-0'), second = await films.start('film-a-0');
    await first.shot(0, Buffer.from('one'));
    await second.end(false);
    expect(said(await films.read('film-a-0', first.seen({ state: 'good', steps: 1 })))).toEqual(['one']);
  });
  it('never says it went well without a picture of the end, and still says what went wrong', async () => {
    const at = place(), film = await new Films(at).start('film-a-0');
    await film.shot(0, Buffer.from('one'));
    rmSync(at, { recursive: true });
    await film.shot(1, Buffer.from('two'));
    expect(film.seen(GOOD)).toEqual({ state: 'stuck', steps: 0, why: NO_FILM });
    expect(film.seen({ state: 'bad', steps: 2, why: 'no' })).toMatchObject({ state: 'bad', why: 'no' });
  });
  it('is gone only when its last picture isn’t there, not when that can’t be read for a moment', async () => {
    const at = place(), films = new Films(at), run = { ...GOOD, film: 'film-a-0-x' };
    // a folder in its place can't be read either, on every kind of computer
    mkdirSync(join(at, run.film, '1.jpg'), { recursive: true });
    expect([(await films.read('film-a-0', run)).at(-1), await films.gone('film-a-0', run)]).toEqual([null, false]);
    rmSync(join(at, run.film, '1.jpg'), { recursive: true });
    expect(await films.gone('film-a-0', run)).toBe(true);
  });
  it('is no proof anymore once its pictures are gone, and can be watched again', () => {
    const test: TryTest = { name: 'a', page: '/', steps: [], proves: ['p1'], run: GOOD };
    const s = new Session({ id: 's', project: '/nowhere', title: 'T', state: 'quiet', stages: [], updated: 0, changes: [{ topic: 'x', base: 'b', tree: 't', code: 'c', areas: [] } as unknown as Changes], tries: { key: 'c', tests: [test, { ...test, run: { state: 'bad', steps: 1 } }] } }, { history: async () => [], signIn: practiceSignIn, changed: () => {}, query: practice(0) });
    const row = () => promised({ promises: [{ id: 'p1', say: 'x' }], reading: false, finding: false, failed: false, built: true, waits: false, passed: true, tests: [s.test(0)!.test] })!.rows[0];
    expect(row()).toMatchObject({ stage: 'proven' });
    s.unfilmed(0); s.unfilmed(1);
    expect(row()).toMatchObject({ stage: 'built', proof: [], watch: 0 });
    expect(s.test(1)?.test.run?.state).toBe('bad');
  });
});
