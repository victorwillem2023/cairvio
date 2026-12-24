import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { Closer } from '../src/engine/closing';
import { clearAway, isOver, letGoOf } from '../src/engine/finished';

const folder = () => mkdtempSync(join(tmpdir(), 'over-'));

it('knows a folder that finishing took away, also when only an empty one is left', () => {
  const at = folder();
  expect(isOver(at)).toBe(true);
  mkdirSync(join(at, 'src', 'deep'), { recursive: true });
  expect(isOver(at)).toBe(true);
  writeFileSync(join(at, '.git'), 'gitdir: elsewhere');
  expect(isOver(at)).toBe(false);
  rmSync(join(at, '.git'));
  writeFileSync(join(at, 'src', 'deep', 'mine.txt'), 'x');
  expect([isOver(at), clearAway(at)]).toEqual([false, false]);
  rmSync(join(at, 'src', 'deep', 'mine.txt'));
  expect([clearAway(at), existsSync(at), isOver(at)]).toEqual([true, false, true]);
});

it('waits until the agent is done, and only then lets it go and clears the folder', async () => {
  const at = folder(), done: string[] = [];
  const talk = { startedIn: at, serving: [] as unknown[], idleSince: null as number | null, ending: undefined, sleep: vi.fn(() => { done.push(existsSync(at) ? 'there' : 'gone'); }) };
  writeFileSync(join(at, '.git'), '');
  expect(await letGoOf(at, () => talk, 10)).toBe(false);
  expect(talk.sleep).not.toHaveBeenCalled();
  rmSync(join(at, '.git'));
  talk.idleSince = 1;
  expect(await letGoOf(at, () => talk, 10)).toBe(true);
  expect(done).toEqual(['there']);
  // one that keeps an app running, or that began elsewhere, is left alone
  for (const other of [{ serving: ['x'] }, { startedIn: '/project' }]) { mkdirSync(at); await letGoOf(at, () => ({ ...talk, ...other }), 10); }
  expect(done).toHaveLength(1);
});

it('an app that starts anew while the work is being finished doesn’t count as one that came back from it', () => {
  const c = new Closer(), by = { how: 'ended' as const, step: 'f', over: false };
  c.up(by, 0, true);
  expect(c.gone(by, true)).toBe('ended');
  const after = { ...by, over: true };
  c.up(after, 10, true);
  expect(c.gone(after, true)).toBeNull();
});
