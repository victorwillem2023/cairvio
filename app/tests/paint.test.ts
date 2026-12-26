import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handlePaint } from '../src/main/paint';
import { Masks, pointsTo, RUN, surfaceOf } from '../src/shared/paint-mask';
import { aged, ageOf, amountOf, canMore, more, MOST_STROKES, NO_PAINT, paintedIn, shown, STEP, takenBack, withStroke, type Painted, type Stroke } from '../src/shared/paint';

const stroke = (id: string, more: Partial<Stroke> = {}): Stroke => ({ id, material: 'Rust', size: .1, power: 1, at: [0, 1, 2, 0, 0, 1, .8], ...more });
let kept = '';
beforeEach(() => { kept = mkdtempSync(join(tmpdir(), 'cairvio paint ')); });
afterEach(() => rmSync(kept, { recursive: true, force: true }));
function open() {
  const all = new Map<string, (...a: unknown[]) => unknown>(), back = handlePaint((name, run) => { all.set(name, run as (...a: unknown[]) => unknown); }, { file: join(kept, 'paint.json'), known: (p) => p });
  return { ...back, get: (model: string, project = 'p') => all.get('paint-get')!(project, model) as Painted, keep: (model: string, p: Painted, project = 'p') => all.get('paint-keep')!(project, model, p) };
}

describe('strokes of paint', () => {
  it('come one after the other, and the last one can be taken back and put again', () => {
    const two = withStroke(withStroke(NO_PAINT, stroke('a')), stroke('b')), back = takenBack(two)!;
    expect(back.painted.strokes.map((s) => s.id)).toEqual(['a']);
    expect(withStroke(back.painted, back.stroke)).toEqual(two);
    expect(takenBack(NO_PAINT)).toBeNull();
  });
  it('can be left out and shown again without losing their place', () => {
    const two = withStroke(withStroke(NO_PAINT, stroke('a')), stroke('b')), out = shown(two, 'a', false);
    expect(out.strokes).toMatchObject([{ id: 'a', hidden: true }, { id: 'b' }]);
    expect(shown(out, 'a', true)).toEqual(two);
  });
  it('stop at a limit, with a sentence that says so', () => {
    const full: Painted = { ...NO_PAINT, strokes: Array.from({ length: MOST_STROKES }, (_, i) => stroke(String(i))) };
    expect(() => withStroke(full, stroke('x'))).toThrow(/Take some away/);
  });
});

describe('a bit more, a bit less', () => {
  it('is a step each time, for one material only, and “too much” goes half a step back', () => {
    const once = more(NO_PAINT, 'Rust', 1), eased = more(once, 'Rust', -.5);
    expect(amountOf(once, 'Rust')).toBeCloseTo(STEP, 3);
    expect(amountOf(eased, 'Rust')).toBeCloseTo(Math.sqrt(STEP), 3);
    expect(amountOf(once, 'Moss')).toBe(1);
    expect(amountOf(more(once, 'Rust', -1), 'Rust')).toBeCloseTo(1, 2);
  });
  it('ends somewhere, and says when a step changes nothing anymore', () => {
    let p = NO_PAINT;
    for (let i = 0; i < 30; i++) p = more(p, 'Rust', 1);
    expect(amountOf(p, 'Rust')).toBe(3);
    expect([canMore(p, 'Rust', 1), canMore(p, 'Rust', -1)]).toEqual([false, true]);
  });
  it('keeps an age between new and old', () => { expect([ageOf(aged(NO_PAINT, 'Rust', 4), 'Rust'), ageOf(aged(NO_PAINT, 'Rust', -1), 'Rust'), ageOf(NO_PAINT, 'Rust')]).toEqual([1, 0, .35]); });
});

describe('what was kept', () => {
  it('lets only real strokes through', () => {
    const p = paintedIn({ strokes: [stroke('a'), { ...stroke('b'), at: [1, 2, 3] }, { ...stroke('c'), at: [0, 0, 0, 0, 0, 1, Infinity] }, { ...stroke('d'), material: '<x>' }, { ...stroke('e'), size: -1 }, 'x', null], amount: { Rust: 99, 'a/b': 1, Moss: 'a' }, age: { Rust: -3 } });
    expect(p).toEqual({ strokes: [stroke('a')], amount: { Rust: 3 }, age: { Rust: 0 } });
    expect([paintedIn(null), paintedIn([]), paintedIn('x')]).toEqual([NO_PAINT, NO_PAINT, NO_PAINT]);
  });
  it('is kept by project and by model, and an empty one leaves nothing behind', () => {
    const { get, keep } = open(), one = withStroke(NO_PAINT, stroke('a'));
    keep('models/car.glb', one); keep('models\\boat.glb', more(NO_PAINT, 'Moss', 1));
    expect(get('models/car.glb')).toEqual(one);
    expect(get('models/boat.glb').amount).toEqual({ Moss: 1.18 });
    expect(get('models/car.glb', 'other')).toEqual(NO_PAINT);
    keep('models/car.glb', NO_PAINT);
    expect(get('models/car.glb')).toEqual(NO_PAINT);
    expect(get('models/boat.glb').amount).toEqual({ Moss: 1.18 });
  });
  it('refuses a model outside the project, and survives a damaged file', () => {
    const { get, keep, forget } = open();
    for (const bad of ['../x.glb', '/etc/x.glb', 'C:/x.glb', 'a/../../x.glb', '']) expect(() => keep(bad, NO_PAINT)).toThrow(/isn’t in this project/);
    writeFileSync(join(kept, 'paint.json'), '{');
    expect(get('car.glb')).toEqual(NO_PAINT);
    expect(existsSync(join(kept, 'paint.json.broken'))).toBe(true);
    keep('car.glb', withStroke(NO_PAINT, stroke('a'))); forget('p');
    expect(get('car.glb')).toEqual(NO_PAINT);
  });
});

describe('paint on a model', () => {
  /** A wall of points that faces +z, one every 2 cm, a metre wide and high. */
  const wall = () => { const pos: number[] = [], nor: number[] = []; for (let y = 0; y <= 50; y++) for (let x = 0; x <= 50; x++) { pos.push(x * .02, y * .02, 0); nor.push(0, 0, 1); } return surfaceOf(new Float32Array(pos), new Float32Array(nor)); };
  const at = (x: number, y: number) => (y * 51 + x) * 4, touch = (x: number, y: number, facing = 1): number[] => [x, y, 0, 0, 0, facing, 1];
  it('lies under the brush, soft at its edge, and nowhere else', () => {
    const s = wall(), m = new Masks([s], .05);
    m.lay(stroke('a', { at: touch(.5, .5) }), 0, false);
    expect(s.a[at(25, 25)]).toBeGreaterThan(40);
    expect(s.a[at(28, 25)]).toBeLessThan(s.a[at(25, 25)]!);
    expect(s.a[at(25, 25)]).toBeGreaterThan(s.a[at(27, 25)]!);
    expect(s.a[at(32, 25)]).toBe(0);
    expect(s.dirty).toBe(true);
    expect([...s.b].some(Boolean)).toBe(false);
  });
  it('gets fuller when it is gone over again, and never more than full', () => {
    const s = wall(), m = new Masks([s], .05), one = stroke('a', { at: touch(.5, .5) });
    m.lay(one, 0, false); const once = s.a[at(25, 25)]!;
    m.lay(one, 0, false); expect(s.a[at(25, 25)]).toBeGreaterThan(once);
    for (let i = 0; i < 20; i++) m.lay(one, 0, false);
    expect(s.a[at(25, 25)]).toBe(255);
  });
  it('doesn’t go through to what faces the other way', () => { const s = wall(), m = new Masks([s], .05); m.lay(stroke('a', { at: touch(.5, .5, -1) }), 0, false); expect([...s.a].some(Boolean)).toBe(false); });
  it('runs down from a material that does, on its own place, and only downwards', () => {
    const s = wall(), m = new Masks([s], .05);
    m.lay(stroke('a', { at: touch(.5, .6) }), 5, true);
    expect(s.b[at(25, 30) + 1]).toBeGreaterThan(0);
    expect(s.b[at(25, 22) + RUN % 4]).toBeGreaterThan(0);
    expect(s.b[at(25, 40) + RUN % 4]).toBe(0);
  });
  it('is the same again when all strokes are done again without one', () => {
    const s = wall(), m = new Masks([s], .05), a = stroke('a', { at: touch(.3, .5) }), b = stroke('b', { at: touch(.7, .5) });
    m.lay(a, 0, false); const only = [...s.a];
    m.lay(b, 0, false); m.clear(); m.lay(a, 0, false);
    expect([...s.a]).toEqual(only);
  });
  it('has no holes when the hand moves fast, and no heap when it stands still', () => {
    const s = { at: touch(0, 0), size: .1 };
    expect(pointsTo(s, touch(.005, 0))).toEqual([]);
    const far = pointsTo(s, touch(.2, 0));
    expect(far.length / 7).toBe(9);
    expect(far.slice(-7)).toEqual(touch(.2, 0));
    expect(pointsTo({ at: [], size: .1 }, touch(1, 2))).toEqual(touch(1, 2));
    expect(pointsTo(s, touch(5, 0)).length / 7).toBe(1);
  });
});
