import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handleDrawn } from '../src/main/drawn';
import { fileNameOf } from '../src/main/drawn-files';
import { isPaged, isSaved, lookOf, MOST_STEPS, pageOf, sheetOf, stepped, svgOf, type Drawn, type Look } from '../src/shared/drawn';
import { markSays, type MapMark } from '../src/shared/mapink';

let dir = '', kept = '';
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'cairvio drawn ')); kept = mkdtempSync(join(tmpdir(), 'cairvio kept ')); });
afterEach(() => { for (const d of [dir, kept]) rmSync(d, { recursive: true, force: true }); });

const HOUSE = [100, 200, 200, 200, 200, 120, 150, 60, 100, 120, 100, 200], look = (hue?: string, line = HOUSE): Look => lookOf({ line, hue });
const png = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);
const mark = (more: Partial<MapMark>): MapMark => ({ id: 'm', on: [], layer: '', at: [0, 0], near: [], said: [], no: [], line: HOUSE, ...more });
const opened: string[] = [];
function open() {
  const all = new Map<string, (...a: unknown[]) => unknown>();
  const back = handleDrawn((name, run) => { all.set(name, run as (...a: unknown[]) => unknown); }, { file: join(kept, 'drawn.json'), known: (p) => p, mayChange: (p) => p, open: async (f) => { opened.push(f); return ''; } });
  return { ...back, call: <T = Drawn>(name: string, ...a: unknown[]) => all.get(`drawn-${name}`)!(dir, ...a) as T };
}
const read = (at: string) => readFileSync(join(dir, at), 'utf8');

describe('the steps of something that was drawn', () => {
  const first: Drawn = { id: 'a', name: 'house', steps: [{ at: 1, look: look() }], now: 0 };
  it('is the same look wherever it lies', () => { expect(lookOf({ line: HOUSE.map((n) => n + 40) })).toEqual(look()); });
  it('keeps every step, and going back is no new one', () => {
    const green = stepped(first, look('#5fae62'), 2), back = stepped(green, look(), 3);
    expect(green).toMatchObject({ now: 1, steps: [{}, {}] });
    expect(back).toMatchObject({ now: 0, steps: [{}, {}] });
    expect(stepped(back, look(), 4)).toBe(back);
    expect(stepped(back, look('#c0392b'), 5)).toMatchObject({ now: 2 });
  });
  it('keeps how it began when there are too many, and still knows which step was saved', () => {
    let m: Drawn = { ...first, files: { svg: 'drawings/a.svg', png: 'drawings/a.png', step: 0 } };
    for (let i = 0; i < MOST_STEPS + 5; i++) { m = stepped(m, look(`#0000${String(i + 10)}`), i); if (i === 20) m = { ...m, files: { ...m.files!, step: m.now } }; }
    expect(m.steps).toHaveLength(MOST_STEPS);
    expect(m.steps[0]!.look).toEqual(look());
    expect(m.steps[m.files!.step]!.look.hue).toBe('#000030');
  });
});

describe('a drawing as a file', () => {
  it('has all of the line inside the picture, in its colours, and says its name safely', () => {
    const parts = [{ name: 'walls', from: 0 }, { name: 'roof', from: 2, hue: '#c0392b' }], svg = svgOf('Tom & <b>', { ...look('#5fae62'), parts }), s = sheetOf(look());
    expect(svg).toContain('<title>Tom &#38; &#60;b&#62;</title>');
    expect(svg.match(/stroke="#[0-9a-f]+"/g)).toEqual(['stroke="#5fae62"', 'stroke="#c0392b"']);
    for (const [x, y] of s.lines.flatMap((l) => l.points)) { expect(x).toBeGreaterThanOrEqual(s.pen); expect(x).toBeLessThanOrEqual(s.wide - s.pen); expect(y).toBeGreaterThanOrEqual(s.pen); expect(y).toBeLessThanOrEqual(s.tall - s.pen); }
  });
  it('gets a name that works on Windows', () => { expect([fileNameOf('../a:b'), fileNameOf('con'), fileNameOf('??')]).toEqual(['ab', 'con drawing', 'drawing']); });
  it('is written in the project, again in the same file, and taken back step by step', () => {
    const { call } = open(), m = call('hold', undefined, 'green house', look('#5fae62')), saved = call('save', m.id, png(1));
    expect(saved.files).toEqual({ svg: 'drawings/green house.svg', png: 'drawings/green house.png', step: 0 });
    expect(isSaved(saved)).toBe(true);
    const red = call('hold', m.id, 'x', look('#c0392b'));
    expect(isSaved(red)).toBe(false);
    call('save', m.id, png(2));
    expect(read('drawings/green house.svg')).toContain('#c0392b');
    call('unsave', m.id);
    expect(read('drawings/green house.svg')).toContain('#5fae62');
    expect([...readFileSync(join(dir, 'drawings/green house.png'))].at(-1)).toBe(1);
    expect(call<Drawn[]>('get')[0]!.files!.step).toBe(0);
  });
  it('taken back the first time, leaves nothing behind', () => {
    const { call } = open(), m = call('hold', undefined, 'boat', look());
    call('save', m.id, png(1)); call('unsave', m.id);
    expect(existsSync(join(dir, 'drawings/boat.svg')) || existsSync(join(dir, 'drawings/boat.png'))).toBe(false);
  });
  it('never writes over what somebody else made or changed', () => {
    const { call } = open(), m = call('hold', undefined, 'house', look());
    call('save', m.id, png(1));
    writeFileSync(join(dir, 'drawings/house.svg'), 'mine');
    expect(() => call('unsave', m.id)).toThrow(/changed since/);
    expect(call('save', m.id, png(2)).files!.svg).toBe('drawings/house 2.svg');
    expect(read('drawings/house.svg')).toBe('mine');
  });
  it('refuses what is no picture', () => { const { call } = open(), m = call('hold', undefined, 'house', look()); expect(() => call('save', m.id, new Uint8Array([1, 2]))).toThrow(/couldn’t be made/); expect(existsSync(join(dir, 'drawings'))).toBe(false); });
});

describe('a page of a drawing', () => {
  it('stands on its own: every step, no script, nothing from the internet, and a safe name', () => {
    const m: Drawn = { id: 'a', name: '<b>house', steps: [{ at: 1, look: look() }, { at: 2, look: look('#5fae62') }], now: 1 }, page = pageOf(m);
    expect(page).toContain('<title>&#60;b&#62;house</title>');
    expect(page.match(/<li/g)).toHaveLength(2);
    expect(page).toContain('aria-current="true">');
    expect(page).not.toMatch(/<script|https?:|url\(|@import|<b>/i);
    expect(pageOf({ ...m, steps: [m.steps[0]!], now: 0 })).not.toContain('<ol>');
  });
  it('is one file in the project, made again in the same place, opened, and taken back', async () => {
    const { call } = open(), m = call('hold', undefined, 'house', look()), first = call('page', m.id);
    expect(first.page).toMatchObject({ file: 'drawings/house.html', step: 0 });
    expect(isPaged(first)).toBe(true);
    await call<Promise<void>>('show', m.id);
    expect(opened.at(-1)).toBe(join(dir, 'drawings/house.html'));
    expect(isPaged(call('hold', m.id, 'x', look('#5fae62')))).toBe(false);
    expect(call('page', m.id).page!.file).toBe('drawings/house.html');
    expect(read('drawings/house.html')).toContain('#5fae62');
    call('unpage', m.id);
    expect(read('drawings/house.html')).not.toContain('#5fae62');
    expect(call<Drawn[]>('get')[0]!.page!.step).toBe(0);
  });
  it('never writes over a page somebody changed, and says when it is gone', async () => {
    const { call } = open(), m = call('hold', undefined, 'house', look());
    call('page', m.id);
    writeFileSync(join(dir, 'drawings/house.html'), 'mine');
    expect(() => call('unpage', m.id)).toThrow(/changed since/);
    expect(call('page', m.id).page!.file).toBe('drawings/house 2.html');
    expect(read('drawings/house.html')).toBe('mine');
    rmSync(join(dir, 'drawings/house 2.html'));
    await expect(call<Promise<void>>('show', m.id)).rejects.toThrow(/Make it again/);
  });
});

describe('a drawing on the map', () => {
  it('makes a next step when it is changed there, and none when it is only moved', () => {
    const { call, laid } = open(), m = call('hold', undefined, 'house', look());
    laid(dir, mark({ of: m.id, line: HOUSE.map((n) => n + 30) }));
    expect(call<Drawn[]>('get')[0]!.steps).toHaveLength(1);
    laid(dir, mark({ of: m.id, hue: '#5fae62' }));
    laid(dir, mark({ hue: '#ffffff' }));
    expect(call<Drawn[]>('get')[0]).toMatchObject({ now: 1, steps: [{}, {}] });
  });
  it('is called by its name', () => { expect([markSays(mark({ name: 'boat', near: ['a'] }), () => 'Harbour'), markSays(mark({}), () => undefined)]).toEqual(['The boat near Harbour', 'An empty spot']); });
  it('is still readable after a damaged file', () => { writeFileSync(join(kept, 'drawn.json'), '{'); const { call } = open(); expect(call<Drawn[]>('get')).toEqual([]); expect(existsSync(join(kept, 'drawn.json.broken'))).toBe(true); });
});
