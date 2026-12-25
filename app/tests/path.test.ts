import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pathFacts, toSend } from '../src/engine/path';
import { saveLines } from '../src/engine/compass';
import { readTale, saveTale } from '../src/engine/tale';
import { handlePath } from '../src/main/path';
import { printOf, stepsOf, suggest, type PathFacts, type PathNow } from '../src/shared/path';
import type { Start } from '../src/shared/types';

const bare: PathFacts = { game: true, ours: true, cairvio: true, ideas: 0, lines: 0, opens: true, runs: false, built: 0, scenes: 0, people: 0, sheets: 0, sounds: 0, silent: 0, drawn: 0, style: false };
const now = (facts: Partial<PathFacts> = {}, more: Partial<PathNow> = {}): PathNow => ({ facts: { ...bare, ...facts }, ticked: [], later: {}, ...more });
const pages = ['storm', 'story', 'characters', 'sounds', 'balance', 'studio', 'board'];
const id = (n: PathNow, cards: number | null = null) => suggest(n, pages, cards)?.id;
/** What the program keeps when the person says "Not now". */
const later = (n: PathNow, cards: number | null = null): PathNow => {
  const s = suggest(n, pages, cards)!;
  return { ...n, later: { ...n.later, [s.id]: { print: s.print, built: n.facts.built } }, rest: { print: printOf(n), built: n.facts.built } };
};

describe('the steps', () => {
  it('are the same seven for a game and an app, each in words of its own', () => {
    const names = (game: boolean) => stepsOf(now({ game }), pages, null).map((s) => s.name);
    expect(names(true)).toEqual(['Idea', 'What it is', 'Try the fun', 'World', 'Look and sound', 'Let someone play', 'Finish']);
    expect(names(false)).toEqual(['Idea', 'What it is', 'Try the core', 'Screens', 'Look', 'Let someone use it', 'Finish']);
    const app = stepsOf(now({ game: false, runs: true, drawn: 1 }), ['storm', 'studio', 'brand', 'board'], 3).flatMap((s) => [s.name, s.habit, s.now, s.tick, ...s.facts, ...s.doors.map((d) => d.label)]).join(' ');
    expect(app).not.toMatch(/\bgame|\bplay|\bfun\b|scene/i);
  });
  it('are done because of what is there, or because the person said so, and the two can be told apart', () => {
    const by = (n: PathNow) => Object.fromEntries(stepsOf(n, pages, null).map((s) => [s.key, s.by]));
    expect(by(now({ lines: 2, scenes: 9, people: 2, sheets: 2 }))).toMatchObject({ idea: 'read', what: undefined, fun: undefined, world: undefined, look: undefined, people: undefined, done: undefined });
    expect(by(now({ lines: 3, runs: true }, { ticked: ['world', 'fun'] }))).toMatchObject({ what: 'read', fun: 'read', world: 'you' });
  });
  it('lead only to pages that this project has', () => {
    const doors = stepsOf(now({ scenes: 1, place: 'The pier', cairvio: false }), ['board'], null).flatMap((s) => s.doors.map((d) => d.act));
    expect(doors).toEqual([{ app: true }, { app: true }, { to: 'board' }]);
  });
});

describe('the one suggestion', () => {
  it('follows the path of a game', () => {
    expect(id(now())).toBe('what');
    expect(id(now({ lines: 3 }))).toBe('fun');
    expect(id(now({ lines: 3, runs: true, built: 1, place: 'The pier', scenes: 2 }))).toBe('gray');
    expect(id(now({ lines: 3, runs: true, built: 1, place: 'The pier', scenes: 2, people: 2, sheets: 1, bare: 'Bram' }, { ticked: ['world'] }))).toBe('sheet');
    expect(id(now({ lines: 3, runs: true, built: 1, silent: 2 }))).toBe('sounds');
    expect(id(now({ lines: 3, runs: true, built: 1 }))).toBe('people');
    expect(id(now({ lines: 3, runs: true, built: 1 }, { ticked: ['people'] }))).toBeUndefined();
  });
  it('speaks of an app where it is one', () => {
    const s = suggest(now({ game: false, lines: 3, runs: true, built: 1 }), pages, null);
    expect(s).toMatchObject({ id: 'screens', act: { to: 'studio' } });
    expect(suggest(now({ game: false, lines: 3, runs: true, built: 6 }), pages, null)).toMatchObject({ title: 'Let one person use it', button: 'Make a version to send' });
  });
  it('makes something for a friend first, and then shows where it stands', () => {
    const done = now({ lines: 3, runs: true, built: 1 }), send = { name: 'Firefly.exe', path: 'dist/windows/Firefly.exe', at: 1, size: 9 };
    expect(suggest(done, pages, 4)).toMatchObject({ id: 'people', button: 'Make a version to send' });
    expect(suggest({ ...done, facts: { ...done.facts, send } }, pages, 4)).toMatchObject({ button: 'Show the file to send', act: { show: true } });
    expect(suggest({ ...done, facts: { ...done.facts, cairvio: false } }, pages, 4)).toMatchObject({ button: 'Open your game' });
    expect(id({ ...later(done), facts: { ...done.facts, send } })).toBeUndefined();
  });
  it('doesn’t stop when everything on the board is done', () => {
    const app = now({ game: false, lines: 3, runs: true, built: 1, drawn: 2 });
    expect(id(app, 0)).toBe('people');
    expect(suggest({ ...app, ticked: ['people'] }, pages, 0)).toMatchObject({ id: 'week', title: 'Use it yourself for a week' });
    expect(id({ ...app, ticked: ['people'] }, 9)).toBe('enough');
    expect(id({ ...app, ticked: ['people'] }, null)).toBeUndefined();
  });
  it('starts no work where the rules of the agents are off, and never sends a project from elsewhere back to the beginning', () => {
    expect(id(now({ lines: 3, cairvio: false }))).toBeUndefined();
    expect(id(now({ game: false, ours: false, lines: 3, opens: false }))).toBeUndefined();
  });
});

describe('Not now', () => {
  it('silences every suggestion until something changes, and that one until something about it does', () => {
    const quiet = later(now({ runs: true, built: 4 }));
    expect(id(quiet)).toBeUndefined();
    const built = (more: Partial<PathFacts>) => ({ ...quiet, facts: { ...quiet.facts, ...more } });
    expect(id(built({ built: 5 }))).toBe('people');
    expect(id(built({ lines: 1 }))).toBe('what');
    expect(id(built({ built: 9 }))).toBe('what');
  });
});

describe('what is read and kept', () => {
  let dir = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio path ')); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
  const around = { cairvio: true, pages, ideas: 0, built: 0, drawn: 0 };
  const start = { id: 's', words: 'A list for my groceries' } as unknown as Start;

  it('reads an empty folder as nothing, and what is there as it is', async () => {
    expect(await pathFacts(dir, around)).toMatchObject({ game: false, ours: false, lines: 0, opens: false, runs: false, scenes: 0, people: 0, silent: 0 });
    await saveLines(dir, { for: 'Me', good: 'Fast', not: 'Loud' }, null, 'Pier');
    const scene = { key: 'start', title: 'The start', place: 'The pier', hear: '', sound: '', under: '', text: 'You sail.', say: [], go: [], end: false, x: 0, y: 0, mood: 3 as const };
    saveTale(dir, { ...readTale(dir), people: [{ key: 'bram', name: 'Bram', who: '', talk: '', like: '' }], scenes: [scene] });
    expect(await pathFacts(dir, around)).toMatchObject({ lines: 3, scenes: 1, place: 'The pier', people: 1, sheets: 0, bare: 'Bram' });
    expect(await pathFacts(dir, { ...around, pages: [] })).toMatchObject({ scenes: 0, people: 0 });
  });
  it('finds the newest file that somebody else can open', () => {
    expect(toSend(dir)).toBeNull();
    for (const [f, at] of [['dist/windows/Firefly.exe', 200], ['dist/old.zip', 100], ['dist/notes.txt', 900]] as const) { mkdirSync(join(dir, f, '..'), { recursive: true }); writeFileSync(join(dir, f), 'x'); utimesSync(join(dir, f), at, at); }
    writeFileSync(join(dir, 'dist/empty.exe'), '');
    expect(toSend(dir)).toEqual({ name: 'Firefly.exe', path: 'dist/windows/Firefly.exe', at: 200_000, size: 1 });
  });
  it('doesn’t call a project that only just began something that works', async () => {
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: { dev: 'vite' } }));
    expect(await pathFacts(dir, { ...around, start })).toMatchObject({ ours: true, opens: true, runs: false });
    expect(await pathFacts(dir, { ...around, start, built: 1 })).toMatchObject({ runs: true });
  });

  it('keeps what the person said for each project, also next to a file that broke', async () => {
    const file = join(dir, 'path.json'), run = new Map<string, (...a: unknown[]) => unknown>();
    let facts = { ...bare };
    const shown: string[] = [];
    const shelf = handlePath((name, f) => { run.set(name, f as never); }, { file, show: (f) => { shown.push(f); }, known: (p) => { if (p !== '/a') throw Error('unknown'); return p; }, about: () => Promise.resolve({ cairvio: true, pages, ideas: 0, sessions: [], drawings: [] }), facts: () => Promise.resolve(facts) });
    const ask = (name: string, ...a: unknown[]) => run.get(name)!('/a', ...a) as Promise<PathNow>;
    expect((await ask('path-tick', 'world', true)).ticked).toEqual(['world']);
    expect((await ask('path-tick', 'world', true)).ticked).toEqual(['world']);
    expect((await ask('path-tick', 'world', false)).ticked).toEqual([]);
    await expect(ask('path-tick', 'moon', true)).rejects.toThrow('no step');
    expect((await ask('path-cover', 'x 1')).cover).toBe('x 1');
    const first = suggest(await ask('path'), pages, null)!;
    expect(suggest(await ask('path-later', first.id, first.print), pages, null)).toBeNull();
    facts = { ...facts, lines: 3 };
    expect(suggest(await ask('path'), pages, null)?.id).toBe('fun');
    expect(() => run.get('path-show')!('/a')).toThrow(/isn’t there/);
    expect(shown).toEqual([]);
    shelf.forget('/a');
    expect(shelf.of('/a')).toEqual({ ticked: [], later: {} });
    writeFileSync(file, '{ half');
    expect((await ask('path-tick', 'look', true)).ticked).toEqual(['look']);
    expect(readFileSync(`${file}.broken`, 'utf8')).toBe('{ half');
    expect(existsSync(file)).toBe(true);
  });
});
