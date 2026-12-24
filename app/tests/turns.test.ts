import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { practiceTurns } from '../src/engine/practice-turns';
import { AtHome, AWAY, letGo, turnsNow } from '../src/engine/turns';
import { personHere } from '../../payload/workflow/tools/lib/turns.mjs';

const place = () => mkdtempSync(join(tmpdir(), 'turns-'));

it('shows who has the computer first, by the name of the project it is in', () => {
  const dir = place(), now = Date.now();
  expect(turnsNow([], join(dir, 'not there'))).toEqual([]);
  practiceTurns(dir, now);
  const all = turnsNow([{ path: '/Moon hopper', name: 'Hopper' }], dir);
  expect(all.map((t) => [t.what, t.where, t.state, t.screen])).toEqual([['Tests', 'Practice', 'busy', false], ['Playing Moon hopper', 'Hopper', 'you', true], ['Type check', 'Hopper', 'waits', false]]);
  expect(all[0]!.since).toBe(now - 190_000);
});

it('lets only what stands in line go, and writes nothing for another name', () => {
  const dir = place();
  practiceTurns(dir);
  const { id } = turnsNow([], dir).find((t) => t.state === 'you')!;
  letGo(id, dir);
  letGo('../outside', dir);
  letGo('00000000000001-1', dir);
  expect([existsSync(join(dir, `${id}.go`)), existsSync(join(dir, '00000000000001-1.go'))]).toEqual([true, false]);
});

it('says that the person is away after two quiet minutes, and writes only when that changes', () => {
  const dir = place(), home = new AtHome(dir), file = join(dir, `person-${process.pid}.json`);
  home.look(3);
  expect(personHere(dir)).toBe(true);
  writeFileSync(file, readFileSync(file, 'utf8').replace('}', ',"mine":1}'));
  home.look(10);
  expect(readFileSync(file, 'utf8')).toContain('mine');
  home.look(AWAY);
  expect(personHere(dir)).toBe(false);
});
