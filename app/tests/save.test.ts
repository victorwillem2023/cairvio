import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { saveFile } from '../src/engine/save';
import { Store } from '../src/engine/store';

const held = vi.hoisted(() => ({ times: 0, code: 'EPERM' }));
vi.mock('node:fs', async (real) => {
  const fs = await real<typeof import('node:fs')>();
  return { ...fs, renameSync: (from: string, to: string) => { if (held.times > 0) { held.times--; throw Object.assign(Error('held'), { code: held.code }); } fs.renameSync(from, to); } };
});
afterEach(() => { held.times = 0; held.code = 'EPERM'; });
const place = () => join(mkdtempSync(join(tmpdir(), 'save-')), 'deep', 'x.json');

it('keeps the list of projects when Windows holds the file for a moment', () => {
  const file = place(), store = new Store(file);
  store.newIn = 'one';
  held.times = 3;
  store.newIn = 'two';
  expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ newIn: 'two' });
  expect(readdirSync(join(file, '..'))).toEqual(['x.json']);
});

it('says so when a file stays held or something else is wrong, and leaves the old one whole', () => {
  const file = place();
  saveFile(file, 'old');
  held.times = 99;
  expect(() => saveFile(file, 'new')).toThrow('held');
  held.times = 1; held.code = 'ENOSPC';
  expect(() => saveFile(file, 'new')).toThrow('held');
  expect(held.times).toBe(0);
  expect(readFileSync(file, 'utf8')).toBe('old');
  expect(readdirSync(join(file, '..'))).toEqual(['x.json']);
});
