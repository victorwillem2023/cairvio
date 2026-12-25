import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Store } from '../src/engine/store';
import { afterStop } from '../src/main/opened';
import type { SessionInfo } from '../src/shared/types';

vi.mock('electron', () => ({ app: {}, dialog: {} }));

let dir = '', file = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio-')); file = join(dir, 'cairvio.json'); });
afterEach(() => { vi.useRealTimers(); });
const talk = (id: string, more: Partial<SessionInfo> = {}) => ({ id, project: dir, title: id, state: 'quiet', ...more }) as SessionInfo;
const list = (sessions: SessionInfo[], more = {}) => JSON.stringify({ hands: true, projects: [dir], sessions, ...more });
const aside = () => readdirSync(dir).filter((f) => f.startsWith('cairvio.json.unreadable-'));

it('puts the copy back when the list is damaged, and says when that copy was made', () => {
  writeFileSync(file, list([talk('one')]));
  expect(new Store(file).damaged).toBeUndefined();
  for (const broken of ['', '\0\0\0\0', '{"projects":', 'null']) {
    writeFileSync(file, broken);
    const store = new Store(file);
    expect(store.sessions.map((s) => s.id)).toEqual(['one']);
    expect(store.damaged!.from).toBeGreaterThan(0);
    expect(readFileSync(store.damaged!.kept!, 'utf8')).toBe(broken);
    // written at once, so the next start finds a list and nothing to say
    expect(new Store(file).damaged).toBeUndefined();
  }
  // also within the same second none takes the place of another
  expect(aside()).toHaveLength(4);
});

it('says so when there is no copy, and keeps a damaged copy too', () => {
  writeFileSync(file, '{oops');
  const store = new Store(file);
  expect(store.sessions).toEqual([]);
  expect(store.damaged).toMatchObject({ from: null });
  writeFileSync(file, '{oops');
  writeFileSync(`${file}.last-good`, '{oops too');
  expect(new Store(file).damaged).toMatchObject({ from: null });
  expect(readdirSync(dir).some((f) => f.startsWith('cairvio.json.last-good.unreadable-'))).toBe(true);
});

it('also takes the copy when the list is gone, and leaves everything in place while the copy is held', () => {
  writeFileSync(`${file}.last-good`, list([talk('one')]));
  const store = new Store(file);
  expect(store.sessions).toHaveLength(1);
  expect(store.damaged).toMatchObject({ kept: null, from: expect.any(Number) });
  writeFileSync(file, '{oops');
  rmSync(`${file}.last-good`);
  mkdirSync(`${file}.last-good`); // can't be read, and isn't damaged
  expect(() => new Store(file)).toThrow();
  expect(readFileSync(file, 'utf8')).toBe('{oops');
});

it('keeps the copy at most a minute older, and writes it when Cairvio closes', () => {
  vi.useFakeTimers();
  const store = new Store(file), copy = () => readFileSync(`${file}.last-good`, 'utf8');
  store.addSession(talk('one'));
  expect(existsSync(`${file}.last-good`)).toBe(false);
  vi.advanceTimersByTime(60_000);
  expect(copy()).toContain('one');
  store.addSession(talk('two'));
  expect(copy()).not.toContain('two');
  store.saveNow();
  expect(copy()).toContain('two');
});

it('lets nothing go or start by itself from an older list', () => {
  const day = 86_400_000, old = Date.now() - 29.9 * day;
  writeFileSync(file, '{oops');
  writeFileSync(`${file}.last-good`, list([talk('one', { state: 'waiting', wakeAt: 5 })], { bin: [{ path: join(dir, 'x'), at: old, files: true, born: 1 }] }));
  const store = new Store(file);
  expect(store.bin[0]!.at).toBeGreaterThan(old + day);
  // what changed since it was thrown away still keeps it from going
  expect(store.bin[0]!.since).toBe(old);
  expect(store.sessions[0]!.state).toBe('needs-you');
});

it('opens a stopped window again three times in a minute, and its talk only the first time', () => {
  let stops: number[] = [];
  const at = (now: number) => { const a = afterStop(stops, now); stops = a.stops; return [a.again, a.talk]; };
  expect([at(0), at(1000), at(2000), at(3000)]).toEqual([[true, true], [true, false], [true, false], [false, false]]);
  expect(at(100_000)).toEqual([true, true]);
});
