import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { saveFile } from '../src/engine/save';
import { Store } from '../src/engine/store';

const held = vi.hoisted(() => ({ times: 0, code: 'EPERM', reads: 0, renames: 0 }));
vi.mock('node:fs', async (real) => {
  const fs = await real<typeof import('node:fs')>();
  return { ...fs, readFileSync: ((...a: Parameters<typeof fs.readFileSync>) => { if (held.reads > 0) { held.reads--; throw Object.assign(Error('held'), { code: held.code }); } return fs.readFileSync(...a); }) as typeof fs.readFileSync, renameSync: (from: string, to: string) => { held.renames++; if (held.times > 0) { held.times--; throw Object.assign(Error('held'), { code: held.code }); } fs.renameSync(from, to); } };
});
afterEach(() => { held.times = 0; held.reads = 0; held.renames = 0; held.code = 'EPERM'; });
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
  const back = new Store(file);
  expect(back.newIn).toBe(store.newIn);
  expect(readFileSync(back.damaged!.kept!, 'utf8')).toBe('{ half');
});

it('goes on when the list stays held, and writes it once it is free or when the program closes', () => {
  vi.useFakeTimers();
  try {
    const file = place(), store = new Store(file), kept = () => (JSON.parse(readFileSync(file, 'utf8')) as { newIn: string }).newIn;
    store.newIn = 'one';
    held.times = 6;
    expect(() => { store.newIn = 'two'; }).not.toThrow();
    expect(kept()).toBe('one');
    vi.advanceTimersByTime(2000);
    expect(kept()).toBe('one');
    vi.advanceTimersByTime(2000);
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

it('says that the list stays shut, tries less and less often, and says when it is saved', () => {
  vi.useFakeTimers();
  const wait = vi.spyOn(Atomics, 'wait').mockReturnValue('timed-out');
  try {
    const file = place(), heard: string[] = [], store = new Store(file, (f) => heard.push(f));
    store.newIn = 'one';
    held.times = 1e6;
    store.newIn = 'two';
    const stood = wait.mock.calls.length;
    vi.advanceTimersByTime(14_000);
    expect(heard).toEqual([]);
    vi.advanceTimersByTime(5000);
    store.newIn = 'three';
    expect(heard).toEqual([file]);
    const before = held.times;
    vi.advanceTimersByTime(300_000);
    expect(before - held.times).toBeLessThan(13);
    // only the first time waits for the file, because the window stands still then
    expect(wait.mock.calls.length).toBe(stood);
    held.times = 0;
    vi.advanceTimersByTime(30_000);
    expect(heard).toEqual([file, '']);
    // the copy beside it is written a minute later
    vi.advanceTimersByTime(60_000);
    expect([JSON.parse(readFileSync(file, 'utf8')), vi.getTimerCount()]).toMatchObject([{ newIn: 'three' }, 0]);
  } finally { wait.mockRestore(); vi.useRealTimers(); }
});

it('keeps a model that was picked by hand before a session said so itself, and looks at that only once', () => {
  const file = place(), one = (id: string, more = {}) => ({ id, project: '/p', title: id, state: 'quiet', stages: [], updated: 0, ...more });
  saveFile(file, JSON.stringify({ projects: ['/p'], wants: { claude: 'opus' }, sessions: [one('own', { wants: 'haiku' }), one('usual', { wants: 'opus' }), one('none'), one('busy', { wants: 'sonnet', moved: { from: 'haiku' } }), one('busy usual', { wants: 'sonnet', moved: { from: 'opus' } }), one('other', { agent: 'codex', wants: 'gpt' })] }));
  const store = new Store(file), hands = (s: Store) => s.everySession.filter((x) => x.byHand).map((x) => x.id);
  expect(hands(store)).toEqual(['own', 'busy']);
  // from here on another model for new work says nothing about the sessions that are there
  store.want('claude', 'sonnet');
  expect(hands(new Store(file))).toEqual(['own', 'busy']);
});

it('coalesces burst saveSoon() calls into one async write and flushes immediately on saveNow()', async () => {
  const file = place(), store = new Store(file);
  store.newIn = 'first';
  const data = () => JSON.parse(readFileSync(file, 'utf8')) as { sessions: { id: string }[] };
  held.renames = 0;
  store.everySession.push({ id: 'a', project: 'p', title: 't', state: 'working', stages: [], updated: 1 });
  store.saveSoon(60);
  store.everySession.push({ id: 'b', project: 'p', title: 't', state: 'working', stages: [], updated: 2 });
  store.saveSoon(60);
  // not written synchronously during burst
  expect(data().sessions).toHaveLength(0);
  expect(held.renames).toBe(0);
  await vi.waitFor(() => expect(data().sessions.map((s) => s.id)).toEqual(['a', 'b']));
  expect(held.renames).toBe(1);
  store.everySession.push({ id: 'c', project: 'p', title: 't', state: 'working', stages: [], updated: 3 });
  store.saveSoon(5000);
  store.saveNow();
  expect(data().sessions.map((s) => s.id)).toEqual(['a', 'b', 'c']);
  // twice the list, and the copy of the last good one beside it
  expect(held.renames).toBe(3);
});

it('caches projectAt() metadata in Store.projects until invalidated and exposes zero-I/O projectPaths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'proj-cache-'));
  const file = place(), store = new Store(file);
  store.addProject(dir);
  expect(store.projectPaths).toEqual([dir]);
  expect(store.projects[0]?.cairvio).toBe(false);
  // Adding cairvio stop points on disk stays cached until invalidated
  const claudeDir = join(dir, '.claude');
  writeFileSync(join(dir, 'cairvio.json'), '{}');
  saveFile(join(claudeDir, 'settings.json'), JSON.stringify({ hooks: { PreToolUse: [{ hooks: [{ command: 'cairvio stop-points' }] }] } }));
  expect(store.projects[0]?.cairvio).toBe(false);
  store.invalidateProject(dir);
  expect(store.projects[0]?.cairvio).toBe(true);
});

it('writes what still waited at the very end, when the file was held while the window closed', () => {
  vi.useFakeTimers();
  try {
    const file = place(), store = new Store(file);
    store.newIn = 'first';
    held.times = 99;
    store.newIn = 'last';
    store.saveNow();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ newIn: 'first' });
    held.times = 0;
    store.saveNow();
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ newIn: 'last' });
  } finally { vi.useRealTimers(); }
});

it('says it when the disk is full while it saves in the background, and writes the list once there is room', async () => {
  const file = place(), said: string[] = [], store = new Store(file, (f) => said.push(f));
  store.newIn = 'first';
  held.code = 'ENOSPC'; held.times = 1;
  store.everySession.push({ id: 'a', project: 'p', title: 't', state: 'working', stages: [], updated: 1 });
  store.saveSoon(10);
  await vi.waitFor(() => expect(said[0]).toBe(file), 5000);
  await vi.waitFor(() => expect(said).toEqual([file, '']), 10_000);
  expect(readFileSync(file, 'utf8')).toContain('"id": "a"');
});

it('keeps trying after a setting could not be saved on a full disk, and says it once', async () => {
  const file = place(), said: string[] = [], store = new Store(file, (f) => said.push(f));
  store.newIn = 'first';
  held.code = 'ENOSPC'; held.times = 3;
  expect(() => { store.newIn = 'last'; }).toThrow('held');
  await vi.waitFor(() => expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ newIn: 'last' }), 15_000);
  await vi.waitFor(() => expect(said).toEqual([file, '']), 5000);
}, 25_000);
