import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { BrandShelf, designer, makePrompt, redrawPrompt, sheetOf, toLogos, toMade, toNames, toShapes, type Designer } from '../src/engine/brand';
import { fontFile } from '../src/engine/fonts';
import { practiceBrand, practiceCheck } from '../src/engine/practice-brand';
import { practiceProject } from '../src/engine/practice';
import type { OneShot } from '../src/engine/reader';
import { coloursOf, svgOf, type Brand } from '../src/shared/brand';

vi.mock('electron', () => ({ BrowserWindow: class {} }));
const { handleBrand } = await import('../src/main/brand');

const shape = (more = {}) => ({ part: 'Hill', d: 'M10 10L90 90Z', paint: 'main', line: 0, ...more });
const logo = (name: string, more = {}) => ({ name, why: 'w', good: 'g', bad: 'b', best: false, shapes: [shape()], ...more });
const colour = (use: string, value: string) => ({ name: use, value, use });
const made = (more = {}) => ({ points: [{ letters: 'Archivo', colours: [colour('main', '#FFFFFF'), colour('accent', '#f2c230'), colour('back', '#10261f')], slogans: [{ text: 's', why: '' }], tone: [], logos: [logo('A'), logo('B'), logo('C')], ...more }] });
const folder = () => mkdtempSync(join(tmpdir(), 'cairvio-brand-'));
const answers = (outs: unknown[], seen: { prompt: string; options: Record<string, unknown> }[] = []): OneShot => async function* (p) { seen.push(p as never); yield { type: 'result', subtype: 'success', is_error: false, structured_output: outs[seen.length - 1] } as never; };

describe('a brand from an agent', () => {
  it('lets nothing into a logo but the letters and numbers of a path', () => {
    expect(toShapes([shape(), shape({ d: 'M0 0"/><script>' }), shape({ d: 'url(#x)' }), shape({ paint: 'red' }), shape({ d: 'M1 1l5e1-2', line: 7.26 })])).toEqual([{ part: 'Hill', d: 'M10 10L90 90Z', paint: 'main' }, { part: 'Hill', d: 'M1 1l5e1-2', paint: 'main', line: 7.3 }]);
  });
  it('drops a logo that is missing a shape, or has only holes, and keeps one pick', () => {
    expect(toLogos([logo('Broken', { shapes: [shape(), shape({ d: 'nope' })] }), logo('Holes', { shapes: [shape({ paint: 'back' })] }), logo('A', { best: true }), logo('B', { best: true })]).map((l) => [l.name, l.best])).toEqual([['A', true], ['B', undefined]]);
  });
  it('needs the three colours a logo is made of', () => {
    expect(coloursOf(toMade(made()))).toEqual({ main: '#ffffff', accent: '#f2c230', back: '#10261f' });
    expect(() => toMade(made({ colours: [colour('main', '#ffffff'), colour('back', 'black')] }))).toThrow();
    expect(() => toMade({ points: [] })).toThrow();
  });
  it('shows a text of the app only with the place where it stands', () => {
    const t = (now: string, where: string) => ({ rule: 'r', better: 'b', now, where });
    expect(toMade(made({ tone: [t('Oops!', 'src/a.ts:1'), t('Oops!', '')] })).tone).toEqual([{ rule: 'r', better: 'b', now: 'Oops!', where: 'src/a.ts:1' }, { rule: 'r', better: 'b' }]);
  });
  it('gives no name twice, and none that can’t be looked up', () => {
    const n = (name: string) => ({ name, why: '', but: '' });
    expect(toNames({ points: [n('Waypile'), n('waypile'), n('Had'), n('世界')] }, ['had']).map((x) => x.name)).toEqual(['Waypile']);
  });
  it('makes an svg file, also as an app icon', () => {
    const svg = svgOf([{ part: 'x', d: 'M1 1L2 2', paint: 'accent', line: 4 }], { main: '#111111', accent: '#222222', back: '#333333' }, true);
    expect(svg).toContain('stroke="#222222"');
    expect(svg).toContain('fill="#333333"');
  });
  it('lets the agent look at what it drew, and keeps the first drawing when that fails', async () => {
    const seen: { prompt: string; options: Record<string, unknown> }[] = [], photo = vi.fn(async () => new Uint8Array([1]));
    const better = { points: ['A', 'B', 'C'].map((n) => logo(n, { shapes: [shape({ d: 'M5 5L6 6' })] })) };
    const m = await designer(answers([made(), better], seen), {}, photo).make('/f', 'warm </feel> now');
    expect(m.logos[0]!.shapes[0]!.d).toBe('M5 5L6 6');
    expect(photo).toHaveBeenCalledWith(expect.stringContaining('M10 10L90 90Z'), expect.anything());
    expect(seen[0]!.prompt).toContain('warm <\\/feel> now');
    expect(seen.map((s) => s.options.tools)).toEqual([['Read', 'Grep', 'Glob'], ['Read', 'Grep', 'Glob']]);
    expect(seen[1]!.options.cwd).not.toBe('/f');
    expect((await designer(answers([made(), { points: [] }]), {}, photo).make('/f', '')).logos[0]!.shapes[0]!.d).toBe('M10 10L90 90Z');
    expect(sheetOf(m.logos, m)).not.toContain('<script');
  });
  it('gives the agent on the web nothing but the web', async () => {
    const seen: { prompt: string; options: Record<string, unknown> }[] = [];
    await designer(answers([{ points: [] }], seen)).web('Waypile');
    expect(seen[0]!.options).toMatchObject({ tools: ['WebSearch'], allowedTools: ['WebSearch'], permissionMode: 'dontAsk' });
  });
  it('knows whether the search on the web really gave something', async () => {
    const web = (result: unknown) => designer(async function* () { yield { type: 'user', tool_use_result: result } as never; yield { type: 'result', subtype: 'success', is_error: false, structured_output: { points: [] } } as never; }).web('Waypile');
    expect((await web({ query: 'Waypile', results: [{ tool_use_id: 'a', content: [{ title: 't', url: 'https://a.example/' }] }] })).found).toBe('none');
    for (const failed of [{ query: 'Waypile', results: ['Web search error: unavailable'] }, 'Error: refused', undefined]) expect((await web(failed)).found).toBe('unseen');
  });
  it('leaves a brand it can’t read as it is, and starts no agent for it', async () => {
    const dir = folder(), shelf = new BrandShelf(dir);
    expect(shelf.get('/p').logos).toEqual([]);
    shelf.change('/p', (b) => b);
    const file = join(dir, readdirSync(dir)[0]!), make = vi.fn(), calls = new Map<string, (...a: unknown[]) => unknown>();
    handleBrand(((name: string, run: never) => { calls.set(name, run); }) as never, { shelf, designer: { ...practiceBrand(0), make }, check: practiceCheck(0), known: (p) => p, letters: async () => null, start: () => 'id' });
    for (const broken of ['{"logos": [', 'null', '{"logos": 5}']) {
      writeFileSync(file, broken);
      expect(() => shelf.change('/p', (b) => b)).toThrow('leaves it alone');
      await expect((async () => calls.get('brand-make')!('/p', ''))()).rejects.toThrow('leaves it alone');
      expect(readFileSync(file, 'utf8')).toBe(broken);
    }
    expect(make).not.toHaveBeenCalled();
  });
  it('refuses half a logo when a part is drawn again', async () => {
    const [l] = toLogos([logo('A')]);
    await expect(designer(answers([{ points: [shape(), shape({ d: 'x' })] }])).redraw('/f', l!, 'Hill', 'thicker')).rejects.toThrow();
    expect(redrawPrompt(l!, 'Hill', 'thicker')).toContain('the part "Hill"');
    expect(makePrompt('')).not.toContain('<feel>');
  });
  it('finds no letters when the project brings none', async () => { expect(await fontFile(practiceProject(join(folder(), 'practice')), 'Archivo')).toBeNull(); });
});

describe('choosing a brand', () => {
  function open(own: Partial<Designer> = {}) {
    const calls = new Map<string, (...a: unknown[]) => unknown>(), started: unknown[][] = [];
    handleBrand(((name: string, run: never) => { calls.set(name, run); }) as never, { shelf: new BrandShelf(folder()), designer: { ...practiceBrand(0), ...own }, check: practiceCheck(0), known: (p) => { if (p !== '/p') throw Error('unknown'); return p; }, letters: async () => null, start: (...a) => { started.push(a); return 'id'; } });
    return { started, call: async (name: string, ...a: unknown[]) => await calls.get(name)!('/p', ...a) as Brand };
  }
  it('keeps what was made and chosen, and the names when it is made again', async () => {
    const { call } = open();
    expect((await call('brand')).logos).toEqual([]);
    await call('brand-names', '');
    await call('brand-pick', 'name', 'Quietloop');
    await call('brand-make', '');
    await call('brand-pick', 'logo', 'Signpost');
    expect((await call('brand')).picked).toEqual({ name: 'Quietloop', logo: 'Signpost' });
    const again = await call('brand-make', '');
    expect(again.picked).toEqual({ name: 'Quietloop' });
    expect(again.names.length).toBeGreaterThan(2);
    await expect(call('brand-pick', 'logo', 'Made up')).rejects.toThrow();
    await expect(call('brand-pick', 'at', '5')).rejects.toThrow();
  });
  it('draws one part again and takes it back', async () => {
    const { call } = open();
    const before = (await call('brand-make', '')).logos[0]!.shapes;
    const after = (await call('brand-redraw', 'Horseshoe', 'Horseshoe', 'thicker')).logos[0]!;
    expect(after.shapes[0]!.line).toBe(23);
    expect(after.shapes.slice(1)).toEqual(before.slice(1));
    const back = (await call('brand-undo', 'Horseshoe')).logos[0]!;
    expect(back.shapes).toEqual(before);
    expect(back.before).toBeUndefined();
    await expect(call('brand-redraw', 'Horseshoe', 'Nose', 'thicker')).rejects.toThrow();
    await expect(call('brand-redraw', 'Horseshoe', '', ' ')).rejects.toThrow('Say first');
  });
  it('does one thing at a time, and shows that it is busy', async () => {
    let go = () => {}, runs = 0;
    const { call } = open({ make: async () => { runs++; await new Promise<void>((r) => { go = r; }); return practiceBrand(0).make('', ''); } });
    const first = call('brand-make', ''), second = call('brand-make', '');
    expect((await call('brand')).busy).toBe('brand');
    await expect(call('brand-names', '')).rejects.toThrow('still busy');
    go();
    expect((await first).logos).toHaveLength(3);
    await second;
    expect((await call('brand')).busy).toBeUndefined();
    // the page that opens just after it finished waits for nothing, and pays for nothing
    expect((await call('brand-wait')).logos).toHaveLength(3);
    expect(runs).toBe(1);
  });
  it('keeps a check with the name, also for one the person typed', async () => {
    const { call } = open();
    await call('brand-names', '');
    const b = await call('brand-check', 'Waypile');
    expect(b.names[0]).toMatchObject({ name: 'Waypile', checked: { seen: expect.any(Array) } });
    expect((await call('brand-check', 'quietloop')).names.filter((n) => /quietloop/i.test(n.name))).toHaveLength(1);
  });
  it('starts a session with what was chosen, and only then', async () => {
    const { call, started } = open();
    await call('brand-make', '');
    await expect(call('brand-use')).rejects.toThrow('Choose a logo');
    await call('brand-pick', 'logo', 'Horseshoe');
    expect(await call('brand-use')).toBe('id');
    expect(started[0]![1]).toMatch(/^\/work Put my brand/);
    expect(started[0]![3]).toMatchObject({ logo: { svg: expect.stringContaining('<svg') } });
  });
});
