import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codeOfParts } from '../src/engine/partcode';
import { readPieces } from '../src/engine/rounds';
import { handlePartMap } from '../src/main/partmap';
import { MANY_PARTS, sayMany, standing, toBegin, without, withPart } from '../src/shared/nextversion';
import { isMoved } from '../src/shared/partcode';
import { isOld } from '../src/shared/partmap';
import { adviceOf, usedBy, type Piece } from '../src/shared/rounds';

let dir = '';
const put = (path: string, text: string) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
const git = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' });
const part = (key: string, more = '', kind = 'mechanic') => put(`world/${key}.md`, `# ${key[0]!.toUpperCase()}${key.slice(1).replaceAll('_', ' ')}\n\n\`\`\`yaml\nkind: ${kind}\n${more}\`\`\`\n`);
const look = () => codeOfParts(readPieces(dir).pieces, [{ name: 'app', path: dir, root: true }]);
const piece = (key: string, step: string, more: Partial<Piece> = {}): Piece => ({ key, name: key, kind: 'mechanic', step, uses: [], own: {}, rounds: [], ...more });

describe('the code of a part', () => {
  beforeEach(() => { dir = realpathSync(mkdtempSync(join(tmpdir(), 'cairvio code '))); git('init', '-q', '-b', 'main'); git('config', 'user.name', 'T'); git('config', 'user.email', 't@example.invalid'); git('commit', '-q', '--allow-empty', '-m', 'Begin'); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); });
  it('is found by a script: a file or folder with its name, or what its page says', async () => {
    put('src/SwimController.ts', "import { tide } from './water/tide';\nexport const swim = () => tide;\n");
    put('src/water/tide.ts', 'export const tide = 1;\n');
    put('src/boats/hull.ts', "import { swim } from '../SwimController';\nexport const hull = swim;\n");
    part('swim'); part('tide', '', 'system'); part('sail', 'code: src/boats, src/gone.ts\n'); part('walk');
    const now = await look();
    expect(Object.keys(now).sort()).toEqual(['sail', 'swim', 'tide']);
    expect(now.swim).toMatchObject({ how: 'name', files: [{ folder: dir, path: 'src/SwimController.ts' }], uses: ['tide'], gone: [] });
    expect(now.sail).toMatchObject({ how: 'page', files: [{ path: 'src/boats/hull.ts' }], uses: ['swim'], gone: ['src/gone.ts'] });
    part('swim', 'code: none\n');
    expect((await look()).swim).toBeUndefined();
  });
  it('takes the whole name before a part of it', async () => {
    put('src/ProjectPage.ts', ''); put('src/project.ts', ''); put('src/tide.ts', '');
    put('world/x.md', '# Project page\n'); put('world/y.md', '# The tide\n');
    const now = await look();
    expect(now.x!.files.map((f) => f.path)).toEqual(['src/ProjectPage.ts']);
    expect(now.y!.files.map((f) => f.path)).toEqual(['src/tide.ts']);
  });
  it('reads a Godot game the same way', async () => {
    put('project.godot', '[application]\n');
    put('water/tide.gd', 'class_name Tide\nextends Node\n');
    put('player/swim.gd', 'extends Node\nvar t: Tide\n');
    part('swim'); part('tide', '', 'system');
    expect((await look()).swim).toMatchObject({ uses: ['tide'] });
  });
  it('says nothing about one using the other when they share a file, or when one stands in the other', async () => {
    put('src/swim.ts', "import './dive';\n"); put('src/dive.ts', 'export const d = 1;\n');
    part('swim'); part('dive', 'in: swim\n');
    expect((await look()).swim!.uses).toEqual([]);
    part('dive', 'code: src/dive.ts, src/swim.ts\n');
    expect((await look()).swim!.uses).toEqual([]);
  });
  it('calls nothing gone when a repo can’t be read', async () => {
    part('sail', 'code: boats/hull.ts\n');
    expect((await codeOfParts(readPieces(dir).pieces, [{ name: 'app', path: dir, root: true }, { name: 'boats', path: join(dir, 'nowhere') }])).sail!.gone).toEqual([]);
    expect((await look()).sail!.gone).toEqual(['boats/hull.ts']);
  });
  it('is an ordinary word when too many places have it', async () => {
    for (let i = 0; i < 8; i++) put(`src/a${i}/map.ts`, '');
    part('map', '', 'page');
    expect((await look()).map).toBeUndefined();
  });
  it('is older than the last look only when the files themselves hold something else', async () => {
    const run = new Map<string, (...a: unknown[]) => unknown>(), kept = mkdtempSync(join(tmpdir(), 'cairvio kept '));
    handlePartMap((name, f) => { run.set(name, f as never); }, { file: join(kept, 'map.json'), written: join(kept, 'written.json'), known: (p) => p, mayChange: (p) => p, plays: () => [], start: () => ({ words: 'A game' }), game: () => Promise.resolve(true), think: () => Promise.resolve([]), family: (path) => Promise.resolve([{ name: 'app', path, root: true }]) });
    const now = async () => { const by = await run.get('map-code')!(dir) as Awaited<ReturnType<typeof look>>, { pieces } = readPieces(dir), all = pieces.map((p) => ({ ...p, ...(by[p.key] ? { real: by[p.key]! } : {}) })); return { all, swim: all.find((p) => p.key === 'swim')! }; };
    put('src/swim.ts', 'export const speed = 1;\n'); part('swim', 'step: shape\n');
    await run.get('map-edit')!(dir, 'swim', { step: 'test', from: 'shape' });
    let { all, swim } = await now();
    expect(swim.seen).toMatch(/^[0-9a-f]{12}-[0-9a-f]{12}$/);
    expect(isOld(all, swim)).toBe(false);
    // committing what they looked at, or saving it again, is no change
    git('add', '-A'); git('commit', '-qm', 'Swim'); put('src/swim.ts', 'export const speed = 1;\n');
    ({ all, swim } = await now()); expect(isOld(all, swim)).toBe(false);
    put('src/swim.ts', 'export const speed = 2;\n');
    ({ all, swim } = await now()); expect(isOld(all, swim)).toBe(true);
    expect(adviceOf(all, true)[0]).toMatchObject({ part: 'swim', id: 'again', why: 'Its code changed after somebody last looked at it.' });
    await run.get('map-edit')!(dir, 'swim', { still: true });
    ({ all, swim } = await now()); expect(isOld(all, swim)).toBe(false);
    // other files were chosen: then nobody knows, and nothing is said
    writeFileSync(join(dir, 'world/swim.md'), readFileSync(join(dir, 'world/swim.md'), 'utf8').replace('kind:', 'code: src\nkind:'));
    ({ all, swim } = await now()); expect(isMoved(swim.seen, swim.real)).toBe(false);
    rmSync(kept, { recursive: true, force: true });
  });
  it('counts as leaning on it, like what the page says', () => {
    const real = { files: [{ folder: '/a', path: 'x' }], how: 'name' as const, gone: [], uses: ['tide'], print: 'a-b' };
    expect(usedBy([piece('swim', 'try', { real }), piece('tide', 'try')], 'tide').map((p) => p.key)).toEqual(['swim']);
  });
});

describe('the next version', () => {
  const all = [piece('tide', 'try', { kind: 'system' }), piece('swim', 'test', { uses: ['tide'] }), piece('dive', 'dream', { uses: ['swim'] }), piece('own', 'waiting')];
  it('reads how far it is from the parts themselves', () => {
    const next = { name: '', why: '', parts: [{ key: 'swim', step: 'test' }, { key: 'dive', step: 'test' }, { key: 'own', step: 'test' }, { key: 'thrown', step: 'test' }] };
    const now = standing(all, next);
    expect(now.rows.map((r) => [r.p.key, r.ready])).toEqual([['swim', true], ['dive', false], ['own', false]]);
    expect(now.missing.map((p) => p.key)).toEqual(['tide']);
    expect(now.gone).toEqual(['thrown']);
    expect(sayMany(now)).toBe('');
    // what changed below is not ready, however far it was
    const later = all.map((p) => (p.key === 'swim' ? { ...p, tested: '2026-12-01' } : p.key === 'tide' ? { ...p, rounds: [{ at: '2026-12-02', step: 'try', why: '' }] } : p));
    expect(standing(later, next).rows[0]!.ready).toBe(false);
  });
  it('says what could wait when it gets too big', () => {
    const many = Array.from({ length: MANY_PARTS }, (_, i) => piece(`p${i}`, i ? 'good' : 'dream', i === 1 ? { uses: ['p2'] } : {}));
    const next = many.reduce<Parameters<typeof withPart>[0]>((n, p) => withPart(n, p.key), null)!, now = standing(many, next);
    expect(now.spare.map((p) => p.key)).toEqual(['p0']);
    expect(sayMany(now)).toContain('p0');
    expect(sayMany(standing(many, without(next, ['p0'])))).toBe('');
  });
  it('begins with what others lean on, and comes first in what could help', () => {
    expect(toBegin(all, 2).map((p) => p.key)).toEqual(['swim', 'dive']);
    expect(adviceOf(all, true).at(-1)!.part).toBe('dive');
    expect(adviceOf(all, true, withPart(null, 'dive'))[0]!.part).toBe('swim');
    expect(adviceOf(all, true, withPart(null, 'dive')).findIndex((a) => a.part === 'dive')).toBeLessThan(adviceOf(all, true, withPart(null, 'dive')).findIndex((a) => a.part === 'tide'));
  });
});
