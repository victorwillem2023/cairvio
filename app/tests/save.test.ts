import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { saveFile } from '../src/engine/save';
import { Store } from '../src/engine/store';

const held = vi.hoisted(() => ({ times: 0, code: 'EPERM', reads: 0 }));
vi.mock('node:fs', async (real) => {
  const fs = await real<typeof import('node:fs')>();
  return { ...fs, readFileSync: ((...a: Parameters<typeof fs.readFileSync>) => { if (held.reads > 0) { held.reads--; throw Object.assign(Error('held'), { code: held.code }); } return fs.readFileSync(...a); }) as typeof fs.readFileSync, renameSync: (from: string, to: string) => { if (held.times > 0) { held.times--; throw Object.assign(Error('held'), { code: held.code }); } fs.renameSync(from, to); } };
});
afterEach(() => { held.times = 0; held.reads = 0; held.code = 'EPERM'; });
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

it('never takes a list that is held for an empty one, and sets a damaged one aside', () => {
  const file = place(), store = new Store(file);
  store.newIn = file.slice(0, -7);
  held.reads = 3;
  expect(new Store(file).newIn).toBe(store.newIn);
  held.reads = 99;
  expect(() => new Store(file)).toThrow('held');
  held.reads = 0;
  expect(new Store(file).newIn).toBe(store.newIn);
  writeFileSync(file, '{ half');
  expect(new Store(file).projects).toEqual([]);
  expect(readFileSync(`${file}.unreadable`, 'utf8')).toBe('{ half');
});

it('goes on when the list stays held, and writes it once it is free or when the program closes', () => {
  vi.useFakeTimers();
  try {
    const file = place(), store = new Store(file), kept = () => (JSON.parse(readFileSync(file, 'utf8')) as { newIn: string }).newIn;
    store.newIn = 'one';
    held.times = 12;
    expect(() => { store.newIn = 'two'; }).not.toThrow();
    expect(kept()).toBe('one');
    vi.advanceTimersByTime(1000);
    expect(kept()).toBe('one');
    vi.advanceTimersByTime(1000);
    expect(kept()).toBe('two');
    held.times = 5;
    store.newIn = 'three';
    store.saveNow();
    expect([kept(), vi.getTimerCount()]).toEqual(['three', 0]);
    // a full disk isn't over in a moment, so that is still said
    held.times = 1; held.code = 'ENOSPC';
    expect(() => { store.newIn = 'four'; }).toThrow('held');
  } finally { vi.useRealTimers(); }
});
